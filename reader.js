'use strict';
const $=key=>document.getElementById(key);
const nav=[...document.querySelectorAll('[data-cat]')];
const labels={all:'전체 글',review:'논문 리뷰',scratch:'From Scratch',labs:'연구실 노트'};
const guides=[
 {section:'review',title:'논문 리뷰',intro:'무엇을 바꾸자, 무엇이 달라졌을까?',copy:'논문 한 편의 출발점이 된 질문을 먼저 짚습니다. 저자가 비교한 두 조건을 표와 그림에서 찾아보고, 그 근거로 어디까지 말할 수 있는지 정리합니다.',topics:'CNN과 시각 표현　 /　 어텐션과 언어모델　 /　 CLIP과 멀티모달　 /　 추론과 강화학습'},
 {section:'scratch',title:'From Scratch',intro:'논문의 핵심 아이디어를 가장 작게 구현한다면?',copy:'작은 입력으로 계산을 확인하고, 한 번에 한 조건만 바꿉니다. 원 논문과 다르게 설정한 부분, 실행 환경, 성능 변화와 실패 사례를 함께 기록합니다.',topics:'비전과 어텐션　 /　 CLIP과 생성형 VLM　 /　 추론과 학습 실험'},
 {section:'labs',title:'연구실 노트',intro:'한 연구 질문은 다음 논문에서 어떻게 달라졌을까?',copy:'같은 연구실의 최근 발표와 학위논문을 연결해 읽습니다. 이어지는 문제의식과 서로 다른 실험 설계를 따라가며 다음 연구에서 확인할 질문을 남깁니다.',topics:'KAIST　 /　 서울대학교　 /　 성균관대학교'}
].map(g=>({...g,id:'about-'+g.section}));
for(const g of guides)g.text=[g.title,g.intro,g.copy,g.topics].join(' ').toLowerCase();
const dayKST=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
const pad=x=>String(x).padStart(2,'0');
let posts=[],category='all',topic='',month=dayKST.slice(0,7),period='',selected='',showCalendar=false;
const small=matchMedia('(max-width:720px)');
const create=(tag,cls='',text='')=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el};
const button=(text,fn,cls='')=>{const el=create('button',cls,text);el.type='button';el.onclick=fn;return el};
function setHash(key){history.replaceState(null,'',location.pathname+location.search+(key?'#'+key:''))}
function reset(filters=true){
 selected='';period='';topic='';if(filters)$('query').value='';setHash('');
}
function inCategory(x){return category==='all'||x.section===category}
function terms(){return $('query').value.toLowerCase().trim().split(/\s+/)}
function matches(x){return inCategory(x)&&(!topic||topic===x.topic)&&terms().every(t=>x.text.includes(t))}
function offset(m,move){let [y,n]=m.split('-').map(Number);const d=new Date(Date.UTC(y,n-1+move,1));return d.toISOString().slice(0,7)}
function drawCalendar(){
 const [y,m]=month.split('-').map(Number);
 $('month').textContent=y+'년 '+m+'월';
 $('next').disabled=month>=[dayKST.slice(0,7),posts[0]?.date.slice(0,7)||''].sort().pop();
 const allowed=posts.filter(matches);
 $('prev').disabled=month<=(posts.at(-1)?.date.slice(0,7)||dayKST.slice(0,7));
 $('days').replaceChildren(...[...'일월화수목금토'].map(ch=>create('span','',ch)));
 const first=new Date(Date.UTC(y,m-1,1)).getUTCDay();
 for(let i=0;i<first;i++)$('days').append(create('i'));
 for(let i=1;i<=new Date(Date.UTC(y,m,0)).getUTCDate();i++){
   const d=month+'-'+pad(i),count=allowed.filter(x=>x.date===d).length;
   let b=button(String(i),()=>{period=period===d?'':d;selected='';setHash('');draw()});
   b.disabled=!count;b.setAttribute('aria-pressed',period===d);b.setAttribute('aria-label',d+' 글 '+count+'편');
   if(d===dayKST){b.className='today';b.setAttribute('aria-current','date')}
   $('days').append(b)
 }
 $('monthly').disabled=!allowed.some(x=>x.date.startsWith(month));
 $('monthly').textContent=period===month?'전체 날짜':'이달의 글';
 $('recent').disabled=!posts.filter(inCategory).length;
 $('calendar').hidden=small.matches&&!showCalendar;
 $('calToggle').setAttribute('aria-expanded',!$('calendar').hidden);
 $('calToggle').textContent=showCalendar?'닫기':'달력';
}
function drawTopics(){
 const set=new Set(posts.filter(inCategory).map(x=>x.topic));
 $('topics').replaceChildren();$('topics').hidden=!set.size;
 if(set.size)$('topics').append(create('h3','','주제별로 읽기'));
 for(const v of set){
  const b=button(v,()=>{topic=topic===v?'':v;period='';selected='';setHash('');draw()},'topic');
  b.setAttribute('aria-pressed',topic===v);b.append(create('span','',String(posts.filter(x=>inCategory(x)&&x.topic===v).length)));$('topics').append(b)
 }
}
function expand(key,focus=false){
 selected=key;
 for(const el of $('list').children){
  if(!el.classList.contains('entry'))continue;
  const on=el.id===key;
  el.querySelector('button').setAttribute('aria-expanded',on);
  el.querySelector('.mark').textContent=on?'−':'+';
  el.querySelector('.article').hidden=!on
 }
 const row=$(key);
 if(row&&focus)row.scrollIntoView({block:'start'});
 const x=[...posts,...guides].find(item=>item.id===key);
 document.title=x?x.title+' | METO Papers':'METO Papers'
}
function entry(x){
 const guide=!x.date, el=create('article','entry'),h=create('h3'),label=create('span');
 el.id=x.id;
 const toggle=button('',()=>{const key=selected===x.id?'':x.id;expand(key);setHash(key);
 if(key&&toggle.getBoundingClientRect().top<0)el.scrollIntoView({block:'start'})},'entry-toggle');
 toggle.setAttribute('aria-controls','text-'+x.id);
 if(!guide)label.append(create('span','meta',x.date.replaceAll('-','.')+'　 '+labels[x.section]+'　 /　 '+x.topic));
 const mark=create('span','mark','+');mark.setAttribute('aria-hidden','true');
 label.append(create('span','name',x.title));toggle.append(label,mark);h.append(toggle);
 const body=create('div',guide?'article guidance':'article');body.id='text-'+x.id;body.hidden=true;
 if(guide){body.append(create('strong','',x.intro),create('p','',x.copy),create('div','label',x.topics))}
 else{
   body.innerHTML=x.html;
   for(const a of body.querySelectorAll('a')){a.setAttribute('rel','noreferrer noopener');a.target='_blank'}
 }
 const controls=create('div','entry-nav'),copy=button('링크 복사',async()=>{
   const url=location.origin+location.pathname+'#'+x.id;
   try{await navigator.clipboard.writeText(url);copy.textContent='복사했습니다'}
   catch{const field=create('input');field.readOnly=true;field.value=url;field.setAttribute('aria-label','이 글의 주소');copy.replaceWith(field);field.select()}
 });
 const close=button('접기 ↑',()=>{expand('');setHash('');toggle.focus();el.scrollIntoView({block:'nearest'})});
 controls.append(copy,close);body.append(controls);el.append(h,body);return el
}
function draw(){
 for(const n of nav)n.setAttribute('aria-pressed',category===n.dataset.cat);
 const guide=!posts.some(inCategory)||selected.startsWith('about-');
 const list=guide?guides.filter(matches):posts.filter(x=>matches(x)&&x.date.startsWith(period));
 $('heading').textContent=guide?'연재 안내':period?period.replaceAll('-','.')+' 기록':topic||($('query').value?'검색 결과':category==='all'?'최근 글':labels[category]);
 $('count').textContent=guide?(posts.some(inCategory)?'': '공개 글 0편'):list.length+'편';
 $('list').replaceChildren(...list.map(entry));
 if(!list.length){const blank=create('div','empty','조건에 맞는 기록이 없습니다. ');blank.append(button('조건 지우기',()=>{reset();draw()}));$('list').append(blank)}
 if(guide&&list.length&&!selected)selected=list[0].id;
 $('notice').textContent='';
 expand(selected);drawCalendar();drawTopics();
}
function route(){
 const id=location.hash.slice(1);
 const x=[...posts,...guides].find(p=>p.id===id);
 if(id==='top'){window.scrollTo(0,0);return}
 if(!x){draw();if(id&&id!=='list')$('notice').textContent='이 주소에서 볼 수 있는 공개 글이 없습니다.';return}
 category=x.section;selected=x.id;topic='';period='';$('query').value='';
 if(x.date)month=x.date.slice(0,7);
 draw();expand(id,true);
}
const ct=button('달력',()=>{showCalendar=!showCalendar;drawCalendar()});ct.id='calToggle';ct.setAttribute('aria-controls','calendar');$('calendar').before(ct);
small.addEventListener('change',drawCalendar);
for(const n of nav)n.onclick=()=>{category=n.dataset.cat;reset();month=posts.find(inCategory)?.date.slice(0,7)||dayKST.slice(0,7);draw()};
$('prev').onclick=()=>{month=offset(month,-1);drawCalendar()};
$('next').onclick=()=>{month=offset(month,1);drawCalendar()};
$('recent').onclick=()=>{reset();const p=posts.find(inCategory);if(p){month=p.date.slice(0,7);selected=p.id;setHash(selected)}draw()};
$('monthly').onclick=()=>{period=period===month?'':month;selected='';setHash('');draw()};
$('query').oninput=()=>{reset(false);draw()};
window.addEventListener('hashchange',route);
fetch('articles.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(rows=>{
 posts=rows;
 for(const p of posts){const element=document.createElement('template');element.innerHTML=p.html;p.text=[p.title,p.topic,labels[p.section],p.date,element.content.textContent].join(' ').toLowerCase()}
 month=posts[0]?.date.slice(0,7)||month;
 route()
}).catch(()=>{$('list').replaceChildren(create('p','empty','목록을 읽지 못했습니다. '),button('다시 불러오기',()=>location.reload()))});

