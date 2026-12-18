// Manuscript reads and writes go directly to the GitHub API.
export const OWNER='cyh5757', REPO='meto-papers-studio';
const repo='/repos/'+OWNER+'/'+REPO;
export const categories={review:'AI 논문 리뷰',scratch:'From Scratch',labs:'연구실 논문 노트'};
export const topics={
 review:['CNN과 시각 표현','어텐션과 언어모델','CLIP과 멀티모달','추론과 강화학습'],
 scratch:['비전과 어텐션','CLIP과 생성형 VLM','추론과 학습 실험'],
 labs:['KAIST','서울대학교','성균관대학교']
};
const marker='<!-- ARTICLE -->', divider='\n---\n\n## 공개할 본문\n';
const pathRE=/^posts\/(review|scratch|labs)\/([a-z0-9][a-z0-9-]{0,70})\.md$/;
const shaRE=/^[a-f0-9]{40}$/;
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
const fail=message=>{throw new Error(message)};
const toBytes=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
function to64(bytes){
 let s='';
 for(let at=0;at<bytes.length;at+=16384)s+=String.fromCharCode(...bytes.subarray(at,at+16384));
 return btoa(s)
}
export function parseFile(path,source,sha){
 const found=path.match(pathRE);
 const text=source.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
 const end=text.indexOf('\n---\n',4);
 if(!found||!text.startsWith('---\n')||end===-1||text.split(marker).length!==2)fail('원고의 구분선을 확인해 주세요. 원본을 보호하기 위해 열기를 중단했습니다.');
 const meta=Object.create(null);
 for(const row of text.slice(4,end).split('\n')){
   const at=row.indexOf(':'), key=row.slice(0,at);
   if(at<1||key in meta)fail('원고의 항목이 중복되거나 형식이 잘못됐습니다.');
   meta[key]=row.slice(at+1).trim()
 }
 if(Object.keys(meta).sort().join()!=='category,date,status,title,topic'||meta.category!==categories[found[1]]||!['public','private'].includes(meta.status))fail('분류 또는 공개 상태를 확인해 주세요.');
 const [before,body]=text.slice(end+5).split(marker);
 const cut=before.lastIndexOf(divider);
 return {...meta,group:found[1],path,sha,notes:(cut<0?before:before.slice(0,cut)).trim(),body:body.trim()}
}
export function serialize(doc){
 const {path,group,status}=doc,title=doc.title.trim(),topic=doc.topic.trim(),body=doc.body.trim(),notes=doc.notes.trim();
 if(!pathRE.test(path)||path.split('/')[1]!==group||!['public','private'].includes(status))fail('올바른 저장 경로와 공개 상태를 선택하세요.');
 if(!title||!topic||/[\r\n]/.test(title+topic))fail('제목과 주제를 각각 한 줄로 입력하세요.');
 if((body+notes+title+topic).includes(marker)||notes.includes(divider))fail('편집기 전용 구분선은 글에 넣을 수 없습니다.');
 if(status==='public'&&!body)fail('공개할 본문을 작성해 주세요.');
 if(!/^(auto|\d{4}-\d{2}-\d{2})$/.test(doc.date))fail('날짜 형식을 확인하세요.');
 if(status==='public'&&/meto-papers-studio|chatgpt\.com\/(?:c\/|g\/)|file:\/{2}|[a-z]:[\\/](?:users|git_repo)[\\/]/i.test([body,title,topic].join('\n')))fail('공개 내용에서 개인 작업 공간 링크를 제거해 주세요.');
 if(/github_pat_[a-z0-9_]{18,}|gh[pousr]_[a-z0-9]{20,}/i.test([body,notes,title,topic].join('\n')))fail('원고에 인증 정보가 포함된 것 같습니다. 지우고 다시 시도하세요.');
 const content=['---','status: '+status,'title: '+title,'category: '+categories[group],'topic: '+topic,'date: '+doc.date,'---','',notes,'','---','','## 공개할 본문','','아래 표시 다음 줄부터 독자에게 보일 본문을 작성하세요.','','<!-- ARTICLE -->','',body,''].join('\n');
 if(enc.encode(content).length>900000)fail('한 편의 텍스트는 900KB 이하로 줄여 주세요.');
 return content
}
export function summary(doc){
 const {path,sha,title,topic,status,date,group}=doc;
 return {path,sha,title,topic,status,date,group,hasBody:Boolean(doc.body.trim()),hint:doc.notes.split('\n').find(t=>t.startsWith('**'))?.replaceAll('*','').slice(0,180)||''}
}
export function fresh(group='review'){
 return {group,path:'posts/'+group+'/'+crypto.randomUUID()+'.md',sha:null,title:'',topic:topics[group][0],status:'private',date:'auto',notes:'',body:''}
}
export async function passwordKey(password,salt){
 const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:toBytes(salt),iterations:600000},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export const randomSalt=()=>to64(crypto.getRandomValues(new Uint8Array(16)));
const params=(iv,context)=>({name:'AES-GCM',iv,additionalData:enc.encode('meto-v1:'+OWNER+'/'+REPO+':'+context)});
export async function seal(key,text,context){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 return {iv:to64(iv),data:to64(new Uint8Array(await crypto.subtle.encrypt(params(iv,context),key,enc.encode(text))))}
}
export async function unseal(key,packet,context){
 try{return dec.decode(await crypto.subtle.decrypt(params(toBytes(packet.iv),context),key,toBytes(packet.data)))}
 catch{fail('임시본의 잠금을 풀 수 없습니다.')}
}
const url64=b=>to64(b).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const loginKey='meto.oauth.'+OWNER+'.'+REPO;
const callback='https://cyh5757.github.io/meto-papers/admin.html';
export async function authorizationURL(storage){
 const state=url64(crypto.getRandomValues(new Uint8Array(32)));
 const verifier=url64(crypto.getRandomValues(new Uint8Array(48)));
 const digest=await crypto.subtle.digest('SHA-256',enc.encode(verifier));
 const params=new URLSearchParams({
   client_id:'Iv23li2fV9PJSl4Y36fq', redirect_uri:callback, state,
   code_challenge:url64(new Uint8Array(digest)),code_challenge_method:'S256'
 });
 storage.setItem(loginKey,JSON.stringify({state,verifier,started:Date.now()}));
 return 'https://github.com/login/oauth/authorize?'+params
}
export function oauthProof(storage,query){
 const raw=storage.getItem(loginKey);
 storage.removeItem(loginKey);
 const proof=JSON.parse(raw||'null');
 if(!proof||query.getAll('state').length!==1||query.get('state')!==proof.state||
    !Number.isFinite(proof.started)||Date.now()<proof.started||Date.now()-proof.started>600000||
    !/^[A-Za-z0-9_-]{64}$/.test(proof.verifier))fail('로그인 요청을 확인하지 못했습니다. 이 창에서 다시 시작해 주세요.');
 if(query.has('error'))fail('GitHub 로그인이 취소되었습니다.');
 const code=query.get('code');
 if(query.getAll('code').length!==1||!/^[A-Za-z0-9_-]{10,128}$/.test(code))fail('GitHub 응답을 확인하지 못했습니다. 다시 로그인해 주세요.');
 return new URLSearchParams({code,verifier:proof.verifier})
}
export function draftKey(value){
 return crypto.subtle.importKey('raw',toBytes(value),'AES-GCM',false,['encrypt','decrypt'])
}
export function adConfig({mode,publisher,slot,confirmed}){
 if(mode==='off')return {mode:'off'};
 if(!['verify','live'].includes(mode))fail('광고 단계를 확인하세요.');
 if(typeof publisher!=='string'||!/^(?:ca-)?pub-\d{16}$/.test(publisher))fail('게시자 ID는 pub- 뒤에 숫자 16자리가 있어야 합니다.');
 if(publisher.startsWith('pub-'))publisher='ca-'+publisher;
 if(mode==='verify')return {mode,publisher};
 if(typeof slot!=='string'||!/^\d{10}$/.test(slot))fail('광고 단위 ID는 숫자 10자리입니다.');
 if(confirmed!==true)fail('사이트 승인과 개인정보 설정 확인이 필요합니다.');
 return {mode,publisher,slot,confirmed:true}
}
export function github(token){
 const ctrl=new AbortController();
 async function request(path,method='GET',body){
  let res;
  try{
   res=await fetch('https://api.github.com'+path,{
    method,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
    signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(30000)]),
    headers:{'Authorization':'Bearer '+token,Accept:'application/vnd.github+json',...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined
   })
  }catch{fail('GitHub에 연결할 수 없습니다. 저장 중이었다면 목록을 새로 고쳐 반영 여부를 확인하세요.')}
  if(res.status===401)throw Object.assign(Error('GitHub 로그인이 만료되었습니다. 다시 로그인해 주세요.'),{expired:true});
  if(res.status===403||res.status===404)fail('원고 저장소에 접근할 수 없습니다. 대상 저장소와 Contents 읽기·쓰기 권한을 확인하세요.');
  if(res.status===409||res.status===422)fail('저장할 수 없습니다. 다른 기기에서 수정됐을 수 있습니다. 내 원고를 복사한 뒤 새로 열어 주세요.');
  if(!res.ok)fail('저장소 요청에 실패했습니다. 잠시 후 다시 시도하세요. ('+res.status+')');
  return res.json()
 }
 const git=(url,data,method)=>request(repo+'/git/'+url,method||(data?'POST':'GET'),data);
 const shaOf=s=>shaRE.test(s)?s:fail('원고 버전을 확인할 수 없습니다.');
 const getBlob=async sha=>{
   const r=await git('blobs/'+shaOf(sha));
   if(r.encoding!=='base64'||r.sha!==sha)fail('파일을 확인할 수 없습니다.');
   return dec.decode(toBytes(r.content))
 };
 async function login(){
   const who=await request('/user');
   if(who.id!==66769377||who.type!=='User'||who.login.toLowerCase()!==OWNER)fail('이 블로그 관리자의 계정만 연결할 수 있습니다.');
   const info=await request(repo);
   if(info.id!==1501651889||info.owner?.id!==66769377||info.private!==true||info.full_name!==OWNER+'/'+REPO||info.permissions?.push===false)fail('원고 저장소가 비공개 상태이고 쓰기 권한이 있는지 확인하세요.')
 }
 async function snapshot(){
   const ref=await git('ref/heads/main'),head=shaOf(ref.object.sha);
   const tree=shaOf((await git('commits/'+head)).tree.sha);
   const data=await git('trees/'+tree+'?recursive=1');
   if(data.truncated||data.sha!==tree)fail('전체 원고 목록을 확인하지 못했습니다. 저장하지 않았습니다.');
   const files=data.tree.filter(x=>x.type==='blob'&&x.mode==='100644');
   const index=files.find(x=>x.path==='studio-index.json');
   const cache=new Map((index?JSON.parse(await getBlob(index.sha)):[]).map(x=>[x.path,x]));
   const docs=files.filter(x=>pathRE.test(x.path));
   const rows=[];
   for(const file of docs){
    const old=cache.get(file.path);
    if(old?.sha===file.sha)rows.push(old);
    else rows.push(summary(parseFile(file.path,await getBlob(file.sha),file.sha)))
   }
   return {rows,tree,head}
 }
 async function read(row){
   return parseFile(row.path,await getBlob(row.sha),row.sha)
 }
 async function save(doc){
   const content=serialize(doc);
   const latest=await snapshot();
   const existing=latest.rows.find(r=>r.path===doc.path);
   if((existing?.sha||null)!==doc.sha)fail('다른 곳에서 이미 수정한 원고입니다. 현재 내용을 복사하고 목록을 새로 고친 뒤 다시 열어 주세요.');
   const sha=shaOf((await git('blobs',{encoding:'utf-8',content})).sha);
   const updated=parseFile(doc.path,content,sha);
   if(sha===doc.sha)return {updated,rows:latest.rows};
   const rows=[summary(updated),...latest.rows.filter(r=>r.path!==doc.path)];
   const tree=await git('trees',{base_tree:latest.tree,tree:[
    {type:'blob',mode:'100644',path:doc.path,sha},
    {type:'blob',mode:'100644',path:'studio-index.json',content:JSON.stringify(rows,null,2)+'\n'}
   ]});
   const commit=await git('commits',{tree:shaOf(tree.sha),parents:[latest.head],message:'Save '+doc.path+' ('+doc.status+')'});
   const ref=await git('refs/heads/main',{sha:shaOf(commit.sha),force:false},'PATCH');
   if(ref.object.sha!==commit.sha)fail('저장 결과를 확인하려면 새로 고침이 필요합니다.');
   return {updated,rows}
 }
 let advertising;
 async function readAds(){
   const item=await request(repo+'/contents/reader/ads.json?ref=main');
   advertising=shaOf(item.sha);
   return adConfig(JSON.parse(dec.decode(toBytes(item.content))))
 }
 async function writeAds(input){
   const cfg=adConfig(input);
   const sha=shaOf(advertising);
   await login();
   const result=await request(repo+'/contents/reader/ads.json','PUT',{
     message:'Update public AdSense settings ('+cfg.mode+')',branch:'main',sha,
     content:to64(enc.encode(JSON.stringify(cfg,null,2)+'\n'))
   });
   advertising=shaOf(result.content.sha);
   return cfg
 }
 return {login,snapshot,read,save,readAds,writeAds,close(){ctrl.abort();token=''}}
}

