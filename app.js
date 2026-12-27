'use strict';
{
const F=Format,$=i=>document.getElementById(i),DAY=864e5,KEEP=30*DAY;
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const installed=navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
const device=/iPad/.test(navigator.userAgent)?'iPad':ios?'iPhone':'device';

/* ---------- small preferences and the crash journal (synchronous) ---------- */
const note={
  get(k){try{return JSON.parse(localStorage.getItem('looseleaf.'+k))}catch{return null}},
  set(k,v){try{v===null?localStorage.removeItem('looseleaf.'+k):localStorage.setItem('looseleaf.'+k,JSON.stringify(v));return true}catch{return false}}};

/* ---------- storage: every write waits for the database to confirm ---------- */
let dbp=null;
const open=()=>dbp||=new Promise((ok,no)=>{const r=indexedDB.open('looseleaf',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('docs',{keyPath:'id'});
  r.onsuccess=()=>{const db=r.result;db.onclose=()=>dbp=null;db.onversionchange=()=>{db.close();dbp=null};ok(db)};
  r.onerror=()=>{dbp=null;no(r.error)}});
async function once(mode,fn){const db=await open();return new Promise((ok,no)=>{const t=db.transaction('docs',mode),q=fn(t.objectStore('docs'));
  t.oncomplete=()=>ok(q&&q.result);t.onabort=()=>no(t.error||Error('aborted'))})}
/* iOS can drop the connection while the app is in the background, so try once more with a new one */
const tx=(mode,fn)=>once(mode,fn).catch(()=>{dbp=null;return once(mode,fn)});
const put=d=>tx('readwrite',s=>s.put(d)), wipe=id=>tx('readwrite',s=>s.delete(id));

let docs=[],cur=null,fresh=false,dirty=false,timer=0,q='',listAt=0,ready=false,saveFailed=false;
const live=()=>docs.filter(d=>!d.deleted).sort((a,b)=>b.changed-a.changed);
const body=()=>document.querySelector('.body');

/* ---------- saving ---------- */
const label=(t,bad)=>{$('saved').textContent=t;$('saved').classList.toggle('bad',!!bad)};
function touch(){
  if(!cur)return;
  cur.title=$('title').value;cur.html=body().innerHTML;cur.changed=Date.now();dirty=true;blank();
  const safe=note.set('draft',cur);
  if(!saveFailed)label('Saving…');
  clearTimeout(timer);timer=setTimeout(flush,safe?300:0);
}
async function flush(){
  clearTimeout(timer);if(!dirty||!cur)return;
  dirty=false;cur.html=F.clean(cur.html);cur.text=F.text(cur.html);const d={...cur};
  try{await put(d);const j=note.get('draft');if(j&&j.id===d.id&&j.changed<=d.changed)note.set('draft',null);
    saveFailed=false;if(!dirty&&cur&&cur.id===d.id)label('Saved');protect()}
  catch{dirty=true;saveFailed=true;label('Not saved. Copy your text.',true);clearTimeout(timer);timer=setTimeout(flush,4000)}
}
let asked=false;
async function protect(){if(asked||!navigator.storage?.persist)return;asked=true;try{if(!await navigator.storage.persisted())await navigator.storage.persist()}catch{}}

/* ---------- list ---------- */
const day0=x=>{const d=new Date(x);return new Date(d.getFullYear(),d.getMonth(),d.getDate())};
function when(t){const n=Math.round((day0(Date.now())-day0(t))/DAY),d=new Date(t),f=o=>d.toLocaleString([],o),clock=()=>f({hour:'numeric',minute:'2-digit'});
  return n<1?['Today',clock()]:n<2?['Yesterday',clock()]:n<7?['This week',f({weekday:'long'})]:d.getFullYear()===new Date().getFullYear()?['Earlier',f({month:'short',day:'numeric'})]:['Earlier',f({month:'short',day:'numeric',year:'numeric'})]}
const nameOf=d=>d.title.trim()||d.text.split(' ').slice(0,6).join(' ')||'Untitled';
const count=(n,w='piece')=>`${n} ${n===1?w:w+'s'}`;
function status(){$('status').textContent=!ready?'Not ready for offline yet. Keep this open a moment.':navigator.onLine?`Saved on this ${device}`:'No signal. Everything still saves here.'}
function list(){
  status();const all=live(),k=q.trim().toLowerCase(),last=note.get('backup')||0,since=last||note.get('first')||Date.now(),n=Math.floor((Date.now()-since)/DAY);
  $('due').hidden=!(!k&&all.length&&n>=7&&all.some(d=>d.changed>last));
  $('dueTitle').textContent=last?`Last backup: ${count(n,'day')} ago`:'Not backed up yet';
  $('q').hidden=!all.length;
  const hit=all.filter(d=>!k||(d.title+' '+d.text).toLowerCase().includes(k));let g='';
  $('rows').innerHTML=!all.length?'<div class="none"><b>Nothing written yet</b>Tap the pen. It saves as you type, with or without signal.</div>'
  :!hit.length?`<div class="none"><b>No match for “${F.esc(q.trim())}”</b>Search looks at titles and text.</div>`
  :hit.map(d=>{const [s,w]=when(d.changed),head=s!==g&&!k?`<h2 class="g">${s}</h2>`:'';g=s;
    const at=k?d.text.toLowerCase().indexOf(k):-1,bit=at>24?'…'+d.text.slice(at-16):d.text;
    return `${head}<button class="row" data-id="${F.esc(d.id)}"><b>${F.esc(nameOf(d))}</b><span>${F.esc(w)} · ${F.esc(bit.slice(0,100)||'No text yet')}</span></button>`}).join('');
}

/* ---------- moving between screens ---------- */
const grow=()=>{const t=$('title');t.style.height='auto';t.style.height=t.scrollHeight+'px'};
const blank=()=>{const b=body();b.classList.toggle('blank',!b.textContent.trim()&&!b.querySelector('li,h2'))};
function showEditor(d,isNew){
  if(!$('list').hidden)listAt=$('list').firstElementChild.scrollTop;
  cur=d;fresh=!!isNew;dirty=false;
  body()?.remove(); /* a new element each time, so Undo can't reach into another piece */
  const b=document.createElement('div');b.className='body';b.contentEditable='true';b.setAttribute('role','textbox');b.setAttribute('aria-multiline','true');b.setAttribute('aria-label','Text');
  b.innerHTML=F.clean(d.html)||'<p><br></p>';$('page').append(b);
  $('list').hidden=true;$('edit').hidden=false;$('title').value=d.title;$('page').scrollTop=0;label(isNew?'':'Saved');grow();blank();editing();
  note.set('open',{id:d.id,at:Date.now()});
}
async function showList(){
  const d=cur;if(d){await flush();if(dirty)return false}
  if(d&&fresh&&!d.title.trim()&&!F.text(d.html)){docs=docs.filter(x=>x!==d);wipe(d.id).catch(()=>{});note.set('draft',null)}
  cur=null;document.activeElement?.blur();$('edit').hidden=true;$('list').hidden=false;note.set('open',null);list();$('list').firstElementChild.scrollTop=listAt;return true;
}
function openDoc(d,isNew){history.pushState({edit:1},'');showEditor(d,isNew)}
const leave=()=>history.state?.edit?history.back():showList();
addEventListener('popstate',async()=>{for(const s of document.querySelectorAll('dialog[open]'))s.close();if(cur&&!await showList()){history.pushState({edit:1},'');toast("This isn't saved yet, so it's staying open.")}});
function create(){
  const d={id:crypto.randomUUID(),title:'',html:'',text:'',created:Date.now(),changed:Date.now(),deleted:0};
  if(!note.get('first'))note.set('first',Date.now());
  docs.push(d);q=$('q').value='';openDoc(d,true);$('title').focus();
}

/* ---------- editing ---------- */
const at=()=>{const n=getSelection().anchorNode,e=n&&(n.nodeType===1?n:n.parentElement);return e&&body()?.contains(e)?e:null};
const kind=l=>l&&(l.tagName==='OL'?'ol':l.matches('.check')?'check':'ul');
function marks(){const e=at();if(!e)return;const st=c=>{try{return document.queryCommandState(c)}catch{return false}},l=kind(e.closest('ul,ol')),on={head:!!e.closest('h2'),bold:st('bold'),italic:st('italic'),strikeThrough:st('strikeThrough'),ul:l==='ul',ol:l==='ol',check:l==='check'};
  for(const b of $('tools').children)if(b.dataset.c in on)b.setAttribute('aria-pressed',on[b.dataset.c])}
function unnest(){const l=at()?.closest('ul,ol'),p=l?.parentElement;if(p&&p!==body()&&/^(P|DIV|H2)$/.test(p.tagName)){const s=getSelection(),n=s.anchorNode,o=s.anchorOffset;p.replaceWith(...p.childNodes);s.collapse(n,o)}}
function run(c){
  const x=(a,v)=>document.execCommand(a,false,v);
  if(!at())caretEnd();
  if(c==='head'){const l=at()?.closest('ul,ol');if(l)x(l.tagName==='OL'?'insertOrderedList':'insertUnorderedList');x('formatBlock',at()?.closest('h2')?'<p>':'<h2>')}
  else if(c==='ul'||c==='ol'||c==='check'){
    const l=at()?.closest('ul,ol'),was=kind(l);
    if(l&&was!==c&&was!=='ol'&&c!=='ol')l.classList.toggle('check',c==='check');
    else{if(at()?.closest('h2'))x('formatBlock','<p>');x(c==='ol'||(was==='ol'&&c==='ol')?'insertOrderedList':'insertUnorderedList');unnest();const m=at()?.closest('ul,ol');if(m&&m.tagName==='UL')m.classList.toggle('check',c==='check')}
  }else x(c);
  touch();marks();
}
function caretEnd(){const b=body(),r=document.createRange(),s=getSelection();b.focus();r.selectNodeContents(b);r.collapse(false);s.removeAllRanges();s.addRange(r)}
/* formatting shows only while you type */
function editing(){const a=document.activeElement,t=a===$('title'),b=!!body()&&a===body();$('bar').hidden=!b;$('done').hidden=!(t||b);$('send').hidden=$('more').hidden=t||b}
let blurT;document.addEventListener('focusin',()=>{clearTimeout(blurT);editing()});document.addEventListener('focusout',()=>{clearTimeout(blurT);blurT=setTimeout(()=>{editing();flush()},60)});

/* keep the app exactly as tall as the space above the keyboard */
const vv=window.visualViewport;
function fit(){const kb=vv&&innerHeight-vv.height>120&&vv.scale<1.05;document.documentElement.classList.toggle('kb',!!kb);
  $('app').style.height=kb?vv.height+'px':'';$('app').style.top=kb?vv.offsetTop+'px':'';if(kb)reveal()}
vv?.addEventListener('resize',fit);vv?.addEventListener('scroll',fit);addEventListener('resize',()=>{fit();if(cur)grow()});
function reveal(){const s=getSelection();if(!s.rangeCount||!at())return;let r=s.getRangeAt(0).getClientRects()[0];if(!r){const n=s.anchorNode;r=(n.nodeType===1?n.childNodes[s.anchorOffset]?.getBoundingClientRect?.()||n.getBoundingClientRect():n.parentElement.getBoundingClientRect())}
  const p=$('page').getBoundingClientRect(),lo=p.bottom-28,hi=p.top+84;if(r.bottom>lo)$('page').scrollTop+=r.bottom-lo;else if(r.top<hi)$('page').scrollTop-=hi-r.top}

const page=$('page'),inBody=e=>e.target.closest?.('.body');
page.addEventListener('input',e=>{
  if(e.target===$('title')){if(/\n/.test($('title').value))$('title').value=$('title').value.replace(/\s*\n\s*/g,' ');grow();touch();return}
  if(e.inputType==='insertParagraph'){const l=at()?.closest('li.done');if(l&&!l.textContent.trim())l.classList.remove('done')}
  touch();reveal()});
$('title').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();const b=body();b.focus();const s=getSelection(),f=b.firstElementChild||b;s.collapse(f,0);editing()}});
page.addEventListener('paste',e=>{if(!inBody(e))return;e.preventDefault();const t=e.clipboardData.getData('text/plain').replace(/\r\n?/g,'\n');
  if(!/\n/.test(t))document.execCommand('insertText',false,t);
  else document.execCommand('insertHTML',false,/^(#{1,6} |\s*[-*+] |\s*\d+[.)] )|\*\*\S/m.test(t)?(({title,html})=>(title?`<h2>${F.esc(title)}</h2>`:'')+html)(F.fromMd(t)):F.fromTxt(t).html);
  touch()});
page.addEventListener('drop',e=>{if(inBody(e))e.preventDefault()});
const box=e=>{const l=e.target.closest?.('.check li');return l&&e.clientX-l.getBoundingClientRect().left<34?l:null};
page.addEventListener('mousedown',e=>{if(box(e))e.preventDefault()});
page.addEventListener('click',e=>{const l=box(e);if(l){e.preventDefault();l.classList.toggle('done');touch()}else if(e.target===page)caretEnd()});
$('bar').addEventListener('mousedown',e=>e.preventDefault());
$('tools').addEventListener('click',e=>{const b=e.target.closest('button');if(b)run(b.dataset.c)});
$('hide').onclick=$('done').onclick=()=>document.activeElement?.blur();
document.addEventListener('selectionchange',()=>{if(cur)marks()});
try{document.execCommand('defaultParagraphSeparator',false,'p');document.execCommand('styleWithCSS',false,false)}catch{}

/* ---------- files out and in ---------- */
let toastT;function toast(m,undo){clearTimeout(toastT);const [s,b]=$('toast').children;s.textContent=m;b.hidden=!undo;b.onclick=()=>{$('toast').hidden=true;undo()};$('toast').hidden=false;toastT=setTimeout(()=>$('toast').hidden=true,undo?8000:4000)}
async function send(name,data,type){
  const f=new File([data],name,{type});
  if(ios||/Android/.test(navigator.userAgent)){let can=false;try{can=navigator.canShare?.({files:[f]})}catch{}
    if(can)try{await navigator.share({files:[f]});return true}catch(e){if(e.name==='AbortError')return false}}
  const a=document.createElement('a'),u=URL.createObjectURL(f);a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),6e4);return true}
const kinds={md:[F.toMd,'text/markdown'],txt:[F.toTxt,'text/plain'],html:[F.toHtml,'text/html'],docx:[F.toDocx,'application/vnd.openxmlformats-officedocument.wordprocessingml.document']};
async function backup(){
  const all=live(),used=new Set(['looseleaf.json']),t=Date.now(),stamp=new Date(t-new Date(t).getTimezoneOffset()*6e4).toISOString().slice(0,10);
  const files=all.map(d=>{const b=F.fileName(d);let n=b+'.md';for(let i=2;used.has(n.toLowerCase());i++)n=`${b} ${i}.md`;used.add(n.toLowerCase());return [n,F.toMd(d)]});
  files.push(['looseleaf.json',JSON.stringify({app:'looseleaf',v:1,saved:t,docs})]);
  if(await send(`Looseleaf backup ${stamp}.zip`,F.zip(files),'application/zip')){note.set('backup',t);list();toast(`Backed up ${count(all.length)}`)}
}
const valid=d=>d&&typeof d.id==='string'&&typeof d.title==='string'&&typeof d.html==='string'&&Number.isFinite(d.changed);
async function merge(inc){ /* never throws anything away: an older version that gets replaced goes to Recently deleted */
  let n=0;const w=[];
  for(const x of inc.filter(valid)){
    const html=F.clean(x.html),d={id:x.id,title:x.title,html,text:F.text(html),created:+x.created||x.changed,changed:x.changed,deleted:+x.deleted||0},o=docs.find(y=>y.id===d.id);
    if(!o){docs.push(d);w.push(d);if(!d.deleted)n++;continue}
    const same=o.title===d.title&&o.html===d.html;
    if(o.deleted&&!d.deleted){if(!same&&d.changed>o.changed){const c={...o,id:crypto.randomUUID()};docs.push(c);w.push(c);Object.assign(o,d)}o.deleted=0;w.push(o);n++}
    else if(!same&&!d.deleted&&d.changed>o.changed){const c={...o,id:crypto.randomUUID(),deleted:Date.now()};docs.push(c);w.push(c);Object.assign(o,d);w.push(o);n++}
  }
  if(w.length)await tx('readwrite',s=>{for(const d of w)s.put(d)});return n}
async function take(files){
  let n=0,bad=0;
  for(const f of files)try{
    const name=f.name.replace(/\.[^.]+$/,''),ext=(/\.([^.]+)$/.exec(f.name)?.[1]||'').toLowerCase();
    const one=(file,src)=>{const k=/\.(md|markdown|txt)$/i.exec(file);if(!k)return null;const nm=file.split('/').pop().replace(/\.[^.]+$/,''),r=/txt/i.test(k[1])?F.fromTxt(src,nm):F.fromMd(src,nm),t=f.lastModified||Date.now();return {id:crypto.randomUUID(),title:r.title,html:r.html,created:t,changed:t}};
    if(ext==='zip'){const z=await F.unzip(await f.arrayBuffer()),j=z.find(([p])=>/(^|\/)looseleaf\.json$/.test(p));const got=j?JSON.parse(j[1]).docs:z.map(([p,s])=>one(p,s)).filter(Boolean);if(!got.length)throw 0;n+=await merge(got)}
    else if(ext==='json')n+=await merge(JSON.parse(await f.text()).docs);
    else{const d=one(f.name,await f.text());if(!d)throw 0;n+=await merge([d])}
  }catch{bad++}
  if(n&&!note.get('first'))note.set('first',Date.now());
  list();toast(bad?`${count(bad,'file')} couldn't be read. ${n?count(n)+' added.':'Nothing changed.'}`:n?`${count(n)} added`:'Already up to date')}

/* ---------- buttons ---------- */
const sheet=d=>{document.activeElement?.blur();$(d).showModal();$(d).focus()},shut=()=>{for(const d of document.querySelectorAll('dialog[open]'))d.close()};
for(const d of document.querySelectorAll('dialog'))d.addEventListener('click',e=>{const r=d.getBoundingClientRect();if(e.target.closest('.x')||(e.target===d&&(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)))d.close()});
$('rows').addEventListener('click',e=>{const r=e.target.closest('.row'),d=r&&docs.find(x=>x.id===r.dataset.id);if(d)openDoc(d)});
$('q').addEventListener('input',()=>{q=$('q').value;list()});$('q').addEventListener('keydown',e=>{if(e.key==='Enter')$('q').blur()});
$('new').onclick=create;$('back').onclick=leave;$('dueGo').onclick=backup;
$('more').onclick=()=>{const n=F.text(body().innerHTML).split(' ').filter(Boolean).length,[g,w]=when(cur.changed);$('info').textContent=`${count(n,'word')}. Last changed ${g==='Today'?'today at '+w:g==='Yesterday'?'yesterday at '+w:g==='This week'?'on '+w:w}.`;sheet('dPiece')};
$('aCopy').onclick=()=>{shut();let p;try{p=navigator.clipboard.writeText(F.toMd({...cur,html:body().innerHTML}))}catch(e){p=Promise.reject(e)}p.then(()=>toast('Copied'),()=>toast("Couldn't copy. Try Export instead."))};
$('send').onclick=$('aExport').onclick=()=>{shut();sheet('dExport')};
$('dExport').addEventListener('click',e=>{const k=e.target.closest('[data-f]')?.dataset.f;if(!k)return;shut();const d={title:$('title').value.trim(),html:body().innerHTML};send(`${F.fileName(d)}.${k}`,kinds[k][0](d),kinds[k][1])});
$('aDelete').onclick=async()=>{shut();await flush();const d=cur;d.deleted=Date.now();
  try{await put({...d})}catch{d.deleted=0;toast("Couldn't delete. Nothing changed.");return}
  fresh=false;leave();toast('Deleted',async()=>{d.deleted=0;await put({...d}).catch(()=>{});if(!cur)list()})};
$('menu').onclick=async()=>{let safe=false;try{safe=await navigator.storage.persisted()}catch{}
  const last=note.get('backup'),n=live().length;$('keep').textContent=`${count(n)} on this ${device}. ${last?`Last backup ${new Date(last).toLocaleDateString([],{month:'short',day:'numeric'})}.`:'No backup yet.'} ${safe?'Protected from automatic cleanup.':'Backups are your safety net.'}`;
  $('mBackup').disabled=!n;$('mBackup').hidden=!n;sheet('dMenu')};
$('mBackup').onclick=()=>{shut();backup()};$('mImport').onclick=()=>{shut();$('file').click()};
$('file').onchange=async()=>{const f=[...$('file').files];$('file').value='';if(f.length)await take(f)};
function trash(){const t=docs.filter(d=>d.deleted).sort((a,b)=>b.deleted-a.deleted);$('trash').innerHTML=t.length?t.map(d=>`<div class="gone"><span>${F.esc(nameOf(d))}</span><button data-id="${F.esc(d.id)}">Restore</button></div>`).join(''):'<div class="none">Nothing here</div>'}
$('mTrash').onclick=()=>{shut();trash();sheet('dTrash')};
$('trash').addEventListener('click',async e=>{const b=e.target.closest('[data-id]'),d=b&&docs.find(x=>x.id===b.dataset.id);if(!d)return;const was=d.deleted;d.deleted=0;try{await put({...d})}catch{d.deleted=was}trash();list()});

/* ---------- start ---------- */
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();else if(!cur)load().then(list,()=>{})});
addEventListener('pagehide',flush);addEventListener('online',status);addEventListener('offline',status);
async function load(){
  const all=await tx('readonly',s=>s.getAll()),old=all.filter(d=>d.deleted&&Date.now()-d.deleted>KEEP);
  for(const d of old)wipe(d.id).catch(()=>{});
  docs=all.filter(d=>!old.includes(d));
}
async function boot(){
  if('serviceWorker' in navigator){navigator.serviceWorker.register('sw.js').catch(()=>{});navigator.serviceWorker.ready.then(()=>{ready=true;status()});ready=!!navigator.serviceWorker.controller}
  if(ios&&!installed){$('install').hidden=false;return}
  try{await load()}catch{$('list').hidden=false;$('status').textContent='';$('q').hidden=$('new').hidden=$('menu').hidden=true;$('rows').innerHTML='<div class="none"><b>Your writing couldn’t be opened</b>Nothing has been deleted. Close Looseleaf completely, then open it again.</div>';return}
  const j=note.get('draft'),o=j&&docs.find(d=>d.id===j.id);
  if(valid(j)&&(!o||j.changed>o.changed)){const html=F.clean(j.html),d={...j,html,text:F.text(html)};if(d.title.trim()||d.text||o){if(o)Object.assign(o,d);else docs.push(d);try{await put({...d});note.set('draft',null)}catch{}}}
  history.replaceState(null,'');$('list').hidden=false;list();
  const p=note.get('open'),d=p&&Date.now()-p.at<18e5&&docs.find(x=>x.id===p.id&&!x.deleted);if(d)openDoc(d);
}
boot();
}
