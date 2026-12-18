import {categories,topics,parseFile,serialize,fresh,github,passwordKey,randomSalt,seal,unseal,OWNER,REPO} from './studio.js?v=28e80b4b4dd3';

const $=id=>document.getElementById(id), all=css=>[...document.querySelectorAll(css)];
const vault='meto.editor.1.'+OWNER+'.'+REPO;
const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el};
const switchView=id=>{
 for(const page of ['login','library','editor'])$(page).hidden=page!==id;
 $('lock').hidden=id==='login';
 document.title=({login:'관리자 로그인',library:'글 관리',editor:'글 편집'})[id]+' | METO Papers';
 window.scrollTo(0,0)
};
let client=null,rows=[],doc=null,busy=false,dirty=false,activeCat='all',filter='all',mode='write',lastTimer,posting=false,sessionKey=null,epoch=0,cacheTimer,lastTouch=Date.now(),scrollPos=0;
const md=window.markdownit('commonmark',{html:false,linkify:false}).enable(['table','strikethrough']);
md.renderer.rules.image=(tokens,i)=>md.utils.escapeHtml('[이미지] '+(tokens[i].attrGet('src')||''));
function render(el,source){
 el.innerHTML=md.render(source);
 for(const a of el.querySelectorAll('a')){
  const raw=a.getAttribute('href')||'';
  if(/^https?:\/\//i.test(raw)){a.target='_blank';a.rel='noopener noreferrer';continue}
  const local=raw.match(/^\.\.\/(review|scratch|labs)\/([a-z0-9-]+)\.md$/);
  const match=local&&rows.find(r=>r.path==='posts/'+local[1]+'/'+local[2]+'.md');
  if(match&&el===$('notePreview')){
   const b=make('button',a.textContent);b.type='button';
   b.onclick=async()=>{if(!busy&&await discard())openRow(match)};a.replaceWith(b)
  }else a.replaceWith(document.createTextNode(a.textContent))
 }
}
function notify(msg='',error=false){
 clearTimeout(lastTimer);
 const el=$('status');el.hidden=!msg;el.textContent=msg;el.classList.toggle('error',error);
 if(msg)lastTimer=setTimeout(()=>{el.hidden=true},error?11000:5000)
}
function ask(title,text,yes){
 const dlg=$('confirmBox');
 $('askTitle').textContent=title;$('askText').textContent=text;$('yes').textContent=yes;
 dlg.returnValue='cancel';
 return new Promise(resolve=>{dlg.onclose=()=>resolve(dlg.returnValue==='yes');dlg.showModal()})
}
function readingLocal(k){
 try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}
}
function cleanupLocal(k){try{localStorage.removeItem(k)}catch{}}
function keepLocal(k,v){
 try{localStorage.setItem(k,JSON.stringify(v))}catch{throw Error('기기에 보관할 수 없습니다. 브라우저 저장 공간을 확인하거나 기기 보관을 꺼 주세요.')}
}
function checkDevice(){
 const persistent=$('remember').checked;
 $('passFields').hidden=!persistent;
 for(const name of ['pass1','pass2'])$(name).required=persistent;
 $('deviceNote').textContent=persistent?'내 기기에서만 사용하세요. 다음부터 이 브라우저에서는 비밀번호로 로그인합니다.':'창을 닫거나 로그아웃하면 다시 토큰이 필요합니다. 작성 중인 내용은 기기에 임시 보관하지 않습니다.'
}
function showLogin(connecting=false){
 const old=readingLocal(vault);
 $('connect').reset();$('unlock').reset();
 $('unlock').hidden=!old||connecting;$('connect').hidden=!$('unlock').hidden;
 $('cancelConnect').hidden=!old;
 $('explain').textContent=$('unlock').hidden?'이 블로그 소유자의 비공개 편집실에 연결합니다.':'등록한 이 기기에서 비공개 원고를 열어 보세요.';
 $('loginMsg').textContent='';checkDevice();switchView('login')
}
$('remember').onchange=checkDevice;
$('getToken').href='https://github.com/settings/personal-access-tokens/new?'+new URLSearchParams({name:'METO Papers '+new Date().toISOString().slice(0,10),target_name:OWNER,description:'Private paper editor only',expires_in:'90',contents:'write'});
$('replace').onclick=()=>showLogin(true);
$('cancelConnect').onclick=()=>showLogin(false);
$('forget').onclick=async()=>{
 if(!await ask('이 기기 등록을 해제할까요?','이 브라우저의 암호화된 연결 정보와 기기 임시본을 지웁니다. 저장소의 원고는 유지됩니다. GitHub 토큰은 별도로 폐기할 수 있습니다.','등록 해제'))return;
 cleanupLocal(vault);cleanupLocal(vault+'.draft');showLogin()
};
function setBusy(v){
 busy=v;
 for(const el of all('#connect button,#unlock button,#lock,#new,#refresh,#back,#save,#publish,#body,#notes,#title,#topic,#toolbar button'))el.disabled=v;
 $('group').disabled=v||!!doc?.sha
}
function queueBackup(){
 if(!sessionKey||!dirty||!doc)return;
 const tick=++epoch;clearTimeout(cacheTimer);
 cacheTimer=setTimeout(async()=>{
   try{
     const packet=await seal(sessionKey,JSON.stringify(current()),'draft');
     if(dirty&&tick===epoch){keepLocal(vault+'.draft',packet);$('savedState').textContent='이 기기에 임시 보관 중'}
   }catch{if(dirty&&tick===epoch)$('savedState').textContent='임시 보관 불가 · 직접 저장하세요'}
 },700)
}
function clearBackup(){
 epoch++;clearTimeout(cacheTimer);
 if(sessionKey)cleanupLocal(vault+'.draft')
}
async function resume(){
 const packet=readingLocal(vault+'.draft');
 if(!sessionKey||!packet)return;
 let old;
 try{old=JSON.parse(await unseal(sessionKey,packet,'draft'))}catch{return}
 if(!await ask('저장하지 않은 글이 있습니다', (old.title||'제목 없는 원고')+' — 이 브라우저의 임시본을 복원할까요? 취소하면 임시본만 지웁니다.','복원')){clearBackup();return}
 let conflict=false;
 if((rows.find(r=>r.path===old.path)?.sha||null)!==old.sha){
    conflict=true; old={...old,...{path:fresh(old.group).path,sha:null,status:'private',date:'auto',title:'[복원] '+old.title}}
 }
 edit(old);markChanged();
 if(conflict)notify('원격 버전이 달라 새 비공개 원고로 복원했습니다.')
}
async function enter(ev){
 ev.preventDefault();if(busy)return;
 const initial=ev.target.id==='connect';
 let api=null;
 setBusy(true);$('loginMsg').textContent='편집실 연결을 확인하고 있습니다.';
 try{
   let token,key=null,packet=null;
   if(initial){
    token=$('token').value.trim();
    if(!/^github_pat_[A-Za-z0-9_]{20,}$/.test(token))throw Error('GitHub에서 만든 전용 세분화 토큰을 입력하세요.');
    if($('remember').checked){
     const pw=$('pass1').value;
     if(pw.length<12||pw.trim().length<12||pw!==$('pass2').value)throw Error('12자 이상의 비밀번호를 두 번 똑같이 입력해 주세요.');
     if(pw===token)throw Error('비밀번호는 토큰과 달라야 합니다.');
     const salt=randomSalt();key=await passwordKey(pw,salt);
     packet={salt,...await seal(key,token,'token')}
    }
   }else{
    packet=readingLocal(vault);if(!packet)throw Error('이 기기를 다시 연결하세요.');
    key=await passwordKey($('password').value,packet.salt);
    token=await unseal(key,packet,'token')
   }
   api=github(token);token='';await api.login();
   $('loginMsg').textContent='비공개 원고 목록을 불러오는 중입니다.';
   const result=await api.snapshot();
   if(initial&&packet){
     const old=readingLocal(vault);
     if(old&&readingLocal(vault+'.draft')&&!await ask('기기를 다시 연결할까요?','이전 비밀번호로 잠긴 기기 임시본을 지웁니다. 이미 저장한 원고는 유지됩니다.','다시 연결')){api.close();showLogin();return}
     keepLocal(vault,packet);cleanupLocal(vault+'.draft')
   }
   sessionKey=key;client=api;rows=result.rows;
   $('connect').reset();$('unlock').reset();$('loginMsg').textContent='';
   lastTouch=Date.now();showLibrary();await resume()
 }catch(e){api?.close();$('loginMsg').textContent=e.message;$('password').value=''}
 finally{setBusy(false)}
}
$('connect').onsubmit=enter;$('unlock').onsubmit=enter;
async function discard(){
 if(!dirty)return true;
 if(!await ask('수정한 내용을 버릴까요?','마지막으로 저장한 원고는 그대로 남지만 지금 수정한 내용은 사라집니다.','수정 취소'))return false;
 dirty=false;clearBackup();return true
}
function lock(){
 client?.close();client=null;sessionKey=null;doc=null;rows=[];dirty=false;
 epoch++;clearTimeout(cacheTimer);notify();
 // Reload to clear editor history, detached DOM nodes and unlocked in-memory keys.
 location.replace(location.pathname)
}
$('lock').onclick=async()=>{if(!busy&&await discard())lock()};
for(const event of ['keydown','input','pointerdown','scroll'])addEventListener(event,()=>{lastTouch=Date.now()},{passive:true});
setInterval(()=>{if(client&&!busy&&!dirty&&!$('confirmBox').open&&Date.now()-lastTouch>30*60*1000)lock()},30000);
addEventListener('beforeunload',e=>{if(dirty||posting){e.preventDefault();e.returnValue=''}});
addEventListener('pageshow',e=>{if(e.persisted)lock()});

function rebuildTopics(){
 $('sub').replaceChildren(new Option('모든 주제',''));
 for(const topic of new Set(rows.filter(r=>activeCat==='all'||activeCat===r.group).map(r=>r.topic)))$('sub').append(new Option(topic,topic))
}
function updateList(){
 const words=$('find').value.toLowerCase().trim().split(/\s+/);
 const nPublic=rows.filter(r=>r.status==='public').length;
 $('totals').textContent='총 '+rows.length+'편　 비공개 '+(rows.length-nPublic)+'편　 공개 '+nPublic+'편';
 $('groups').replaceChildren();
 for(const [cat,title] of Object.entries({all:'모든 분류',...categories})){
  const b=make('button',title,'group');
  b.append(make('span',String(rows.filter(r=>cat==='all'||r.group===cat).length)));
  b.setAttribute('aria-pressed',cat===activeCat);b.onclick=()=>{activeCat=cat;rebuildTopics();updateList()};
  $('groups').append(b)
 }
 const hits=rows.filter(r=>(activeCat==='all'||activeCat===r.group)&&(!$('sub').value||r.topic===$('sub').value)&&words.every(w=>[r.title,r.topic,r.hint,categories[r.group]].join(' ').toLowerCase().includes(w)));
 for(const b of all('[data-state]')){
  const state=b.dataset.state;
  b.textContent=({all:'전체',private:'비공개',public:'공개'})[state]+' '+hits.filter(r=>state==='all'||state===r.status).length;
  b.setAttribute('aria-pressed',state===filter);b.onclick=()=>{filter=state;updateList()}
 }
 const list=hits.filter(r=>filter==='all'||filter===r.status);
 const rank=Object.keys(categories);
 const byName=(a,b)=>rank.indexOf(a.group)-rank.indexOf(b.group)||a.path.localeCompare(b.path);
 if($('order').value==='index')list.sort(byName);
 if($('order').value==='body')list.sort((a,b)=>Number(b.hasBody)-Number(a.hasBody)||byName(a,b));
 const output=document.createDocumentFragment();
 if(!list.length)output.append(make('p','표시할 글이 없습니다. 다른 분류나 검색어를 선택해 보세요.','empty'));
 for(const row of list){
  const item=make('button',undefined,'doc'),left=make('span');
  const subtext=categories[row.group]+'　/　'+row.topic+(row.group==='labs'?'　 '+row.hint.replace(row.topic+' · ',''):'')+(!row.hasBody?'　 ·　작성 전':'');
  left.append(make('small',subtext),make('span',row.title));
  item.append(left,make('span',row.status==='public'?'공개':'비공개','badge'+(row.status==='public'?' live':'')));
  item.onclick=()=>{scrollPos=window.scrollY;openRow(row)};output.append(item)
 }
 $('rows').replaceChildren(output)
}
function showLibrary(){
 doc=null;dirty=false;
 const sel=$('sub').value;rebuildTopics();$('sub').value=sel;
 updateList();switchView('library');window.scrollTo(0,scrollPos)
}
$('find').oninput=updateList;$('order').onchange=updateList;$('sub').onchange=updateList;
$('refresh').onclick=async()=>{
 if(busy)return;setBusy(true);
 try{rows=(await client.snapshot()).rows;showLibrary();notify('최신 목록을 불러왔습니다.')}
 catch(e){notify(e.message,true)}finally{setBusy(false)}
};
async function openRow(row){
 if(busy)return;
 setBusy(true);notify('원고를 여는 중입니다.');
 try{edit(await client.read(row));notify()}catch(e){notify(e.message,true)}finally{setBusy(false)}
}
$('new').onclick=()=>{
 scrollPos=window.scrollY;
 const x=fresh(activeCat==='all'?'review':activeCat);
 if($('sub').value&&activeCat!=='all')x.topic=$('sub').value;
 edit(x);$('title').focus()
};
$('back').onclick=async()=>{if(!busy&&await discard())showLibrary()};

const current=()=>({...doc,title:$('title').value,topic:$('topic').value,body:$('body').value,notes:$('notes').value});
function fitTitle(){
 $('title').style.height='0';$('title').style.height=$('title').scrollHeight+4+'px'
}
function markChanged(){
 dirty=true;$('savedState').textContent='저장되지 않음';
 $('length').textContent=$('body').value.length.toLocaleString('ko-KR')+'자';
 queueBackup()
}
for(const id of ['topic','title','body','notes'])$(id).oninput=()=>{
 if(id==='title')fitTitle();
 if(id==='notes')render($('notePreview'),$('notes').value);
 markChanged()
};
$('title').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('body').focus()}};
addEventListener('resize',()=>{if(doc)fitTitle()});
function editMode(value){
 mode=value;
 for(const b of all('[data-mode]'))b.setAttribute('aria-pressed',value===b.dataset.mode);
 $('writing').hidden=value!=='write';$('memo').hidden=value!=='notes';$('preview').hidden=value!=='preview';
 if(value==='preview'){
  const post=make('div');
  render(post,$('body').value||'작성한 본문이 없습니다.');
  $('rendered').replaceChildren(make('small',$('group').selectedOptions[0].text+'　/　'+$('topic').value),make('h2',$('title').value||'제목 없는 원고'),post)
 }
 if(value==='notes'){
  render($('notePreview'),$('notes').value);
  $('source').open=!!$('notes').value;
  $('source').hidden=!$('notes').value
 }
}
for(const b of all('[data-mode]'))b.onclick=()=>editMode(b.dataset.mode);
function groupOptions(){$('topicList').replaceChildren(...topics[doc.group].map(v=>new Option(v,v)))}
for(const [k,v] of Object.entries(categories))$('group').append(new Option(v,k));
$('group').onchange=()=>{
 if(doc.sha)return;
 const group=$('group').value;
 doc={...doc,group,path:fresh(group).path};$('topic').value=topics[group][0];groupOptions();markChanged()
};
function edit(x){
 doc=x;dirty=false;switchView('editor');
 $('title').value=x.title;$('group').value=x.group;$('group').disabled=!!x.sha;
 groupOptions();$('topic').value=x.topic;$('body').value=x.body;$('notes').value=x.notes;
 const published=x.status==='public';
 $('visibility').textContent=published?'공개':'비공개';$('visibility').classList.toggle('live',published);
 $('save').textContent=published?'비공개로 전환':'비공개 저장';
 $('publish').textContent=published?'수정 발행':'공개하기';
 $('length').textContent=x.body.length.toLocaleString('ko-KR')+'자';
 $('savedState').textContent=x.sha?'저장됨':'새 글';fitTitle();editMode('write')
}
async function save(status){
 if(!doc||busy||$('confirmBox').open)return;
 try{
  const next={...current(),status};
  serialize(next);
  const isLive=doc.status==='public';
  if(status==='public'){
   editMode('preview');
   if(!await ask(isLive?'공개 글을 수정할까요?':'이 글을 공개할까요?', '「'+next.title+'」의 제목, 분류, 날짜와 본문이 공개됩니다. 메모는 비공개입니다. 나중에 글을 내려도 공개 저장소 이력과 캐시에 남을 수 있습니다.',isLive?'수정 발행':'공개 발행'))return
  }else if(isLive&&!await ask('비공개로 바꿀까요?','수정한 내용을 저장하고 다음 배포 때 공개 목록에서 내립니다. 이전에 공개한 글은 Git 기록에 남을 수 있습니다.','비공개 전환'))return;
  const publishChange=isLive||status==='public';
  setBusy(true);posting=true;notify('원고와 저장 버전을 확인하고 있습니다.');
  const before=mode,position=window.scrollY;
  const saved=await client.save(next);
  clearBackup();rows=saved.rows;
  edit(saved.updated);editMode(before);window.scrollTo(0,position);
  $('savedState').textContent='저장됨 · '+new Date().toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'});
  notify(publishChange?'저장했습니다. 자동 배포가 끝나면 블로그에 반영됩니다.':'비공개 원고를 저장했습니다.')
 }catch(e){notify(e.message,true)}
 finally{posting=false;setBusy(false)}
}
$('save').onclick=()=>save('private');$('publish').onclick=()=>save('public');
addEventListener('keydown',e=>{
 if(doc&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();save(doc.status)}
});
for(const b of all('[data-format]'))b.onclick=()=>{
 const input=$('body'),from=input.selectionStart,to=input.selectionEnd;
 const sample=input.value.slice(from,to);
 const triple=String.fromCharCode(96).repeat(3);
 const [prefix,label,tail]={
   b:['**','강조할 문장','**'],h:['\n## ','소제목','\n'],quote:['\n> ','인용문','\n'],
   list:['\n- ','항목','\n'],link:['[','링크 제목','](https://)'],img:['![','대체 텍스트','](https://)'],
   code:['\n'+triple+'\n','코드','\n'+triple+'\n'],table:['\n| ','조건',' | 결과 |\n| --- | --- |\n| 기준 |  |\n| 변경 |  |\n']
 }[b.dataset.format];
 const text=sample||label;
 input.setRangeText(prefix+text+tail,from,to,'end');input.focus();input.setSelectionRange(from+prefix.length,from+prefix.length+text.length);markChanged()
};
if(window.top!==window.self||!window.isSecureContext){
 document.body.replaceChildren(make('p','보안 연결을 사용해 새 창에서 관리자 페이지를 열어 주세요.'))
}else{showLogin()}

