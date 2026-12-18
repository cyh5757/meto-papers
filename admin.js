import {categories,topics,parseFile,serialize,fresh,github,authorizationURL,oauthProof,draftKey,passwordKey,seal,unseal,OWNER,REPO} from './studio.js?v=ebee1defe492';

const $=id=>document.getElementById(id), all=css=>[...document.querySelectorAll(css)];
const legacy='meto.editor.1.'+OWNER+'.'+REPO;
const previousVault='meto.editor.2.'+OWNER+'.'+REPO;
const vault='meto.editor.3.'+OWNER+'.'+REPO;
const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el};
const switchView=id=>{
 for(const page of ['login','library','editor','statistics'])$(page).hidden=page!==id;
 $('lock').hidden=id==='login';
 document.title=({login:'관리자 로그인',library:'글 관리',editor:'글 편집',statistics:'방문 통계'})[id]+' | METO Papers';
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
 try{localStorage.setItem(k,JSON.stringify(v))}catch{throw Error('기기에 보관할 수 없습니다. 브라우저 저장 공간을 확인하세요.')}
}
function loginMessage(msg,progress=false){
 $('loginMsg').textContent=msg;
 $('loginMsg').classList.toggle('busy',progress)
}
async function signIn(){
 if(busy)return;
 setBusy(true);
 try{
   const url=await authorizationURL(sessionStorage);
   if(dirty){
     // Save a stable encrypted copy before leaving for GitHub. Never discard a failed backup.
     epoch++;clearTimeout(cacheTimer);
     keepLocal(vault+'.draft',await seal(sessionKey,JSON.stringify(current()),'draft'))
   }
   const changed=dirty;
   dirty=false;
   try{location.assign(url)}catch(e){dirty=changed;throw e}
 }catch{
   setBusy(false);
   if(client)notify('기기 임시본을 보관하지 못했습니다. 작성한 내용을 복사한 뒤 다시 시도하세요.',true);
   else loginMessage('로그인을 시작할 수 없습니다. 브라우저의 사이트 데이터 저장 설정을 확인하세요.')
 }
}
$('signIn').onclick=signIn;
$('reauth').onclick=signIn;
function requestError(e){
 if(e.expired)$('reauth').hidden=false;
 notify(e.message,true)
}
function setBusy(v){
 busy=v;
 for(const el of all('#signIn,#showStats,#adSettings,#adSave,#adCancel,#adMode,#adConfirm,#publisher,#slot,#reauth,#lock,#new,#refresh,#back,#save,#publish,#body,#notes,#title,#topic,#toolbar button'))el.disabled=v;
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
 if(!sessionKey)return;
 if(!packet){
   if(readingLocal(previousVault+'.draft'))notify('이전 로그인 서버에서 만든 기기 임시본은 따로 보관했습니다. 이전 편집 탭이 열려 있다면 그 탭에서 비공개로 저장해 주세요.',true);
   return
 }
 let old;
 try{old=JSON.parse(await unseal(sessionKey,packet,'draft'))}catch{notify('이전 임시본의 잠금을 풀 수 없습니다.',true);return}
 if(!await ask('저장하지 않은 글이 있습니다', (old.title||'제목 없는 원고')+' — 이 브라우저의 임시본을 복원할까요? 취소하면 임시본만 지웁니다.','복원')){clearBackup();return}
 let conflict=false;
 if((rows.find(r=>r.path===old.path)?.sha||null)!==old.sha){
    conflict=true; old={...old,...{path:fresh(old.group).path,sha:null,status:'private',date:'auto',title:'[복원] '+old.title}}
 }
 edit(old);markChanged();
 if(conflict)notify('원격 버전이 달라 새 비공개 원고로 복원했습니다.')
}
// Read only the salt required to recover legacy drafts. Never open an old credential.
async function restorePreviousDraft(){
 const packet=readingLocal(legacy+'.draft');
 if(!packet){cleanupLocal(legacy);return}
 const salt=readingLocal(legacy)?.salt;
 if(!salt)return;
 keepLocal(legacy,{salt});
 if(readingLocal(vault+'.draft'))return;
 const dialog=$('restoreBox');
 dialog.returnValue='cancel';
 const ok=await new Promise(resolve=>{
   dialog.onclose=()=>resolve(dialog.returnValue==='restore');
   dialog.showModal()
 });
 const field=$('legacyPass');
 const password=field.value;field.value='';
 if(!ok)return;
 try{
   const text=await unseal(await passwordKey(password,salt),packet,'draft');
   JSON.parse(text);
   keepLocal(vault+'.draft',await seal(sessionKey,text,'draft'));
   cleanupLocal(legacy+'.draft');cleanupLocal(legacy)
 }catch{notify('이전 임시본은 보관했습니다. 다음 로그인에서 기기 비밀번호를 다시 확인하세요.',true)}
}
async function exchange(body){
 let res,ticket;
 try{
   res=await fetch('https://meto-papers-auth.cyh8781.workers.dev/exchange',{
     method:'POST',body,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
     signal:AbortSignal.timeout(45000)
   });
   ticket=await res.json()
 }catch{throw Error('로그인 서버에 연결하지 못했습니다. 잠시 뒤 다시 시도하세요.')}
 if(!res.ok||!ticket?.access||!ticket?.draftKey){
   const messages={
     owner_only:'블로그 소유자만 관리자로 로그인할 수 있습니다.',
     login_expired:'로그인 시간이 지났습니다. GitHub로 다시 로그인해 주세요.',
     install_needed:'GitHub 앱에서 비공개 원고 저장소를 선택했는지 확인하세요.',
     denied:'원고 저장소의 소유자, 공개 범위 또는 쓰기 권한을 확인하세요.'
   };
   throw Error(messages[ticket?.error]||'로그인을 완료할 수 없습니다. 잠시 뒤 다시 시도하세요.')
 }
 return ticket
}
async function startLogin(){
 const query=new URLSearchParams(location.search);
 if(location.search||location.hash)history.replaceState(null,'',location.pathname);
 switchView('login');
 if(!query.has('code')&&!query.has('error')&&!query.has('state'))return;
 setBusy(true);loginMessage('GitHub 계정을 확인하고 있습니다.',true);
 let api;
 try{
   const ticket=await exchange(oauthProof(sessionStorage,query));
   const key=await draftKey(ticket.draftKey);
   api=github(ticket.access);await api.login();
   loginMessage('비공개 원고 목록을 불러오고 있습니다.',true);
   const result=await api.snapshot();
   statsGrant=ticket.statsGrant||'';sessionKey=key;client=api;rows=result.rows;
   lastTouch=Date.now();showLibrary();
   setTimeout(()=>{if(client===api)$('reauth').hidden=false},Math.max(1,ticket.expires-90)*1000)
 }catch(e){
   api?.close();client=null;sessionKey=null;rows=[];
   loginMessage(e.message);return
 }finally{setBusy(false)}
 try{await restorePreviousDraft();await resume()}
 catch{notify('이 브라우저에서 임시본을 열지 못했습니다. 저장한 원고는 목록에서 확인할 수 있습니다.',true)}
}
async function discard(){
 if(!dirty)return true;
 if(!await ask('수정한 내용을 버릴까요?','마지막으로 저장한 원고는 그대로 남지만 지금 수정한 내용은 사라집니다.','수정 취소'))return false;
 dirty=false;clearBackup();return true
}
function lock(){
 statsGrant='';sequence++;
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
// Keep the signed read grant only in this tab. It cannot read or change manuscripts.
let statsGrant='',period=7,sequence=0,series=[];
const fmt=n=>Number(n).toLocaleString('ko-KR');
const shortDate=d=>d.slice(5).replace('-','.');
function trend(){
 const area=$('trendPlot');
 if(!$('statistics').offsetWidth||!area.clientWidth||!series.length)return;
 const w=area.clientWidth,h=201,margin=42,step=(w-margin-6)/series.length,top=14,bottom=h-28;
 const ceiling=Math.max(2,Math.ceil(Math.max(...series.map(d=>d.views))/2)*2);
 const ticks=ceiling>6?4:2;
 const unit=Math.ceil(ceiling/ticks),scale=ticks*unit;
 const y=n=>bottom-(bottom-top)*n/scale,x=i=>margin+step*(i+.5);
 const shape=(tag,attrs,text)=>{
   const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
   for(const [key,value] of Object.entries(attrs))n.setAttribute(key,value);
   if(text!==undefined)n.textContent=text;
   return n
 };
 const svg=shape('svg',{viewBox:'0 0 '+w+' '+h,width:w,height:h,role:'group','aria-label':'날짜별 방문자와 전체 조회수'});
 for(let i=0;i<=ticks;i++){
   const n=unit*i;
   svg.append(shape('line',{x1:margin,x2:w-6,y1:y(n),y2:y(n),stroke:i?'#dfe6e0':'#aabdb4','stroke-dasharray':i?'3 4':'none'}),
     shape('text',{x:margin-9,y:y(n)+4,'text-anchor':'end'},n<10000?fmt(n):fmt(n/10000)+'만'))
 }
 const dots=[],targets=[],bw=Math.min(48,step*.52),gap=Math.ceil(49/step);
 const line=series.map((r,i)=>x(i)+','+y(r.views)).join(' ');
 series.forEach((r,i)=>{
   const mid=x(i),bar=y(r.visitors),end=i===series.length-1;
   svg.append(shape('rect',{x:mid-bw/2,y:bar,width:bw,height:bottom-bar,fill:'#287563',rx:Math.min(3,bw/5)}));
   if(end||((series.length-1-i)%gap===0))svg.append(shape('text',{x:Math.min(w-22,mid),y:h-6,'text-anchor':'middle'},shortDate(r.day)));
   if(series.length<=30||r.views)dots.push(shape('circle',{cx:mid,cy:y(r.views),r:series.length>30?2.2:3.9,stroke:'#b86b17','stroke-width':2,fill:'#fffdf8'}));
   const info=r.day.replaceAll('-','.')+'　 방문자 '+fmt(r.visitors)+'명　 조회수 '+fmt(r.views)+'회';
   const hit=shape('rect',{x:mid-step/2,y:0,width:step,height:bottom+5,class:'hit',tabindex:end?'0':'-1',role:'button','aria-label':info});
   const choose=()=>{
     const old=svg.querySelector('.chosen');
     if(old){old.classList.remove('chosen');old.setAttribute('tabindex','-1')}
     hit.classList.add('chosen');hit.setAttribute('tabindex','0');$('trendPoint').textContent=info
   };
   hit.onpointerenter=hit.onclick=hit.onfocus=choose;
   hit.onkeydown=e=>{
     if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
       e.preventDefault();targets[i+(e.key==='ArrowRight'?1:-1)]?.focus()
     }
   };
   targets.push(hit)
 });
 svg.append(shape('polyline',{points:line,fill:'none',stroke:'#b86b17','stroke-width':2,'stroke-linejoin':'round'}),...dots,...targets);
 area.replaceChildren(svg);targets.at(-1).onfocus()
}
new ResizeObserver(trend).observe($('trendPlot'));
const sourceName=name=>({
 'naver.com':'네이버','naver.me':'네이버 공유','google.com':'Google','google.co.kr':'Google 한국',
 'daum.net':'다음','bing.com':'Bing','youtube.com':'YouTube','github.com':'GitHub','x.com':'X',
 'instagram.com':'Instagram','facebook.com':'Facebook','kakao.com':'카카오','chatgpt.com':'ChatGPT',
 't.co':'X 공유',direct:'직접 방문 · 출처 없음',other:'기타',remainder:'그 외 유입처'
})[name]||name;
function ranked(id,items,blank,total=0){
 const box=$(id);
 box.replaceChildren();
 if(!items.length){box.append(make('p',blank,'statEmpty'));return}
 const more=make('button','모두 보기 ('+items.length+')','statMore');
 const list=make('ol',undefined,'ranking');
 for(const [i,item] of items.entries()){
   const li=make('li'),title=make(item.link?'a':'span',item.name);
   if(item.link){title.href=item.link;title.target='_blank';title.rel='noreferrer'}
   const value=make('strong',fmt(item.count)+'회');
   if(total){
     value.append(make('small',(item.count*100/total).toFixed(1)+'%'));
     const bar=make('progress');bar.max=total;bar.value=item.count;bar.setAttribute('aria-hidden','true');
     title.append(bar)
   }
   li.append(make('small',String(i+1).padStart(2,'0')),title,value);list.append(li)
 }
 box.append(list);
 if(items.length>5){
   more.onclick=()=>{const open=list.classList.toggle('showAll');more.textContent=open?'접기':'모두 보기 ('+items.length+')';more.setAttribute('aria-expanded',open)};
   box.append(more)
 }
}
function showReport(data){
 const map=new Map(data.daily.map(d=>[d.day,d]));
 series=Array.from({length:data.days},(_,i)=>{
   const day=new Date(Date.parse(data.start)+86400000*i).toISOString().slice(0,10);
   return map.get(day)||{day,views:0,visitors:0,reads:0}
 });
 const stats=(id,value,unit)=>$(id).replaceChildren(document.createTextNode(fmt(value)),make('span',unit));
 stats('statToday',series.at(-1).visitors,'명');
 $('statYesterday').textContent='어제 '+fmt(map.get(data.yesterday)?.visitors||0)+'명';
 stats('statVisitors',data.unique,'명');
 stats('statViews',series.reduce((n,r)=>n+r.views,0),'회');
 stats('statReads',series.reduce((n,r)=>n+r.reads,0),'회');
 $('statPosts').textContent='조회된 글 '+data.articles.length+'편';
 const hits=new Map(data.articles.map(x=>[x.page,x.views]));
 const articles=rows.filter(r=>r.status==='public').map(r=>{
   const slug=r.path.slice('posts/'.length,-3).replace('/','-');
   return {name:r.title,count:hits.get(slug)||0,link:'https://meto-papers.pages.dev/read/'+slug+'/'}
 }).sort((a,b)=>b.count-a.count);
 $('statPublished').textContent='공개 글 '+articles.length+'편';
 ranked('topPosts',articles,'첫 글을 공개하면 여기에 글별 조회수가 표시됩니다.');
 ranked('topSources',data.sources.map(x=>({name:sourceName(x.source),count:x.hits})),'이 기간에 집계된 외부 유입이나 직접 방문이 없습니다.',data.sources.reduce((n,r)=>n+r.hits,0));
 $('statRange').textContent=(data.start===data.today?data.today:data.start+' – '+data.today).replaceAll('-','.')+' · 한국 시간';
 $('statMsg').textContent=new Date(data.asOf).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Seoul'})+' 기준';
 $('statBody').hidden=false;trend();$('plotWrap').scrollLeft=$('plotWrap').scrollWidth
}
async function loadReport(){
 const current=++sequence;
 $('statBody').hidden=true;$('statRange').textContent='';$('statMsg').textContent='방문 통계를 불러오는 중입니다.';
 for(const el of all('[data-period]'))el.setAttribute('aria-pressed',Number(el.dataset.period)===period);
 try{
   if(!statsGrant)throw Error('login');
   const res=await fetch('https://meto-papers-auth.cyh8781.workers.dev/stats',{
     method:'POST',body:new URLSearchParams({grant:statsGrant,days:period}),credentials:'omit',redirect:'error',
     referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(15000)
   });
   if(res.status===401||res.status===403)throw Error('login');
   if(!res.ok)throw Error('service');
   const data=await res.json();
   if(current===sequence)showReport(data)
 }catch(e){
   if(current!==sequence)return;
   if(e.message==='login'){
     $('reauth').hidden=false;$('statMsg').textContent='통계를 보려면 GitHub로 다시 로그인하세요.'
   }else $('statMsg').textContent='통계를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.'
 }
}
$('showStats').onclick=()=>{scrollPos=window.scrollY;switchView('statistics');loadReport()};
$('statsBack').onclick=()=>{sequence++;showLibrary()};
$('statsReload').onclick=loadReport;
for(const el of all('[data-period]'))el.onclick=()=>{period=Number(el.dataset.period);loadReport()};

function adControls(){
 const mode=$('adMode').value;
 $('pubGroup').hidden=mode==='off';$('slotGroup').hidden=mode!=='live';
 $('adHelp').textContent={
  off:'광고와 심사용 게시자 정보를 내립니다. 광고를 요청하거나 빈 광고 공간을 남기지 않습니다.',
  verify:'홈과 공개 글에 사이트 확인 메타 태그를 넣고 /ads.txt를 발행합니다. 이 단계에서는 광고를 요청하지 않습니다.',
  live:'공개 글의 개별 페이지 하단에 광고 한 개를 배치합니다. 글 목록과 편집실에는 표시하지 않습니다.'
 }[mode];$('adError').textContent='';$('adConfirm').checked=false
}
$('adMode').onchange=adControls;
$('publisher').oninput=$('slot').oninput=()=>{$('adConfirm').checked=false};
$('adSettings').onclick=async()=>{
 if(!client||busy)return;
 setBusy(true);
 try{
   const cfg=await client.readAds();
   $('adMode').value=cfg.mode;$('publisher').value=cfg.publisher||'';$('slot').value=cfg.slot||'';
   adControls();$('adBox').showModal()
 }catch(e){requestError(e)}finally{setBusy(false)}
};
$('adCancel').onclick=()=>{if(!busy)$('adBox').close()};
$('adBox').oncancel=e=>{if(busy)e.preventDefault()};
$('adSave').onclick=async()=>{
 if(!client||busy)return;
 const input={mode:$('adMode').value,publisher:$('publisher').value.trim(),slot:$('slot').value.trim(),confirmed:$('adConfirm').checked};
 setBusy(true);
 try{
  await client.writeAds(input);
  $('adBox').close();notify('광고 설정을 저장했습니다. 자동 배포가 끝나면 적용됩니다.')
 }catch(e){
  if(e.expired){$('adBox').close();requestError(e)}
  else $('adError').textContent=e.message
 }finally{setBusy(false)}
};

$('find').oninput=updateList;$('order').onchange=updateList;$('sub').onchange=updateList;
$('refresh').onclick=async()=>{
 if(busy)return;setBusy(true);
 try{rows=(await client.snapshot()).rows;showLibrary();notify('최신 목록을 불러왔습니다.')}
 catch(e){requestError(e)}finally{setBusy(false)}
};
async function openRow(row){
 if(busy)return;
 setBusy(true);notify('원고를 여는 중입니다.');
 try{edit(await client.read(row));notify()}catch(e){requestError(e)}finally{setBusy(false)}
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
 }catch(e){requestError(e)}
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
}else{startLogin()}

