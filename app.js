'use strict';
{
const F=Format,$=i=>document.getElementById(i),DAY=864e5,KEEP=30*DAY;
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const installed=navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
const ua=navigator.userAgent,device=ios?(/iPhone|iPod/.test(ua)?'iPhone':'iPad'):/Macintosh/.test(ua)?'Mac':/Windows/.test(ua)?'Windows PC':/Android/.test(ua)?'Android device':/CrOS/.test(ua)?'Chromebook':'computer';
const wide=matchMedia('(min-width:1000px)');

/* ---------- small preferences and the crash journal (synchronous) ---------- */
const note={
  get(k){try{return JSON.parse(localStorage.getItem('looseleaf.'+k))}catch{return null}},
  set(k,v){try{v===null?localStorage.removeItem('looseleaf.'+k):localStorage.setItem('looseleaf.'+k,JSON.stringify(v));return true}catch{return false}}};

/* ---------- storage: every write waits for the database to confirm ---------- */
let docs=[],dbp=null;
const open=()=>dbp||=new Promise((ok,no)=>{const r=indexedDB.open('looseleaf',2);
  r.onupgradeneeded=()=>{const db=r.result,has=n=>db.objectStoreNames.contains(n);
    if(!has('docs'))db.createObjectStore('docs',{keyPath:'id'});
    if(!has('vers'))db.createObjectStore('vers',{keyPath:'key'}).createIndex('doc',['doc','at']);
    if(!has('base'))db.createObjectStore('base',{keyPath:'path'});
    /* storage was wiped while the app was open: put back what is still in memory */
    for(const d of docs)if(d.text||d.title)r.transaction.objectStore('docs').put({...d})}; /* what GitHub had at the last sync */
  r.onsuccess=()=>{const db=r.result;db.onclose=()=>dbp=null;db.onversionchange=()=>{db.close();dbp=null};ok(db)};
  r.onerror=()=>{dbp=null;no(r.error)}});
async function once(mode,fn){const db=await open();return new Promise((ok,no)=>{const t=db.transaction(['docs','vers','base'],mode),q=fn(n=>t.objectStore(n));
  t.oncomplete=()=>ok(q&&q.result);t.onabort=()=>no(t.error||Error('aborted'))})}
/* iOS can drop the connection while the app is in the background, so try once more with a new one */
const tx=(mode,fn)=>once(mode,fn).catch(()=>{dbp=null;return once(mode,fn)});
const RW='readwrite',RO='readonly';
/* changes to a piece happen strictly one after another, whether they come from typing, another tab or another device */
let line=Promise.resolve();const turn=fn=>{const p=line.then(fn);line=p.catch(()=>{});return p};
const store=(ds,vs=[],bs=[])=>tx(RW,s=>{for(const d of ds)s('docs').put(d);for(const v of vs)s('vers').put(v);for(const b of bs)s('base').put(b)});
const put=d=>store([{...d}]).then(()=>{tell([d.id]);Sync.poke()});
const range=id=>IDBKeyRange.bound([id],[id,[]]);
const versions=id=>tx(RO,s=>s('vers').index('doc').getAll(range(id)));
const docPath=id=>`docs/${id}.json`,verPath=key=>`history/${key}.json`;
/* removes a piece and its history for good, and leaves a note so the other copies go too */
const purge=id=>tx(RW,s=>{const kill=p=>{const q=s('base').get(p);q.onsuccess=()=>{if(q.result)s('base').put({path:p,sha:q.result.sha,kill:true})}};
  s('docs').delete(id);kill(docPath(id));const q=s('vers').index('doc').openKeyCursor(range(id));
  q.onsuccess=()=>{const c=q.result;if(!c)return;s('vers').delete(c.primaryKey);kill(verPath(c.primaryKey));c.continue()}});
/* other tabs of this browser */
const tabs='BroadcastChannel' in window?new BroadcastChannel('looseleaf'):null,tell=ids=>tabs?.postMessage(ids);

const me=note.get('me')||{id:Math.random().toString(36).slice(2,8).padEnd(6,'0')};note.set('me',me);
const file=d=>JSON.stringify({id:d.id,title:d.title,html:d.html,created:d.created,changed:d.changed,deleted:d.deleted||0},null,1)+'\n';
const full=d=>({...d,text:F.text(d.html)});

let cur=null,fresh=false,dirty=false,timer=0,q='',listAt=0,ready=false,saveFailed=false,ses=null,orig=null,composing=false,typed=0;
const live=()=>docs.filter(d=>!d.deleted).sort((a,b)=>b.changed-a.changed);
const body=()=>document.querySelector('#page .body');

/* ---------- saving ---------- */
const label=(t,bad)=>{$('saved').textContent=t;$('saved').classList.toggle('bad',!!bad)};
const resting=()=>label(!Sync.on?'Saved':Sync.clear?'Synced':Sync.state==='stuck'?'Saved. Sync is paused.':Sync.state==='offline'?'Saved, not synced':'Saved');
/* one version per sitting: a 10-minute break, 30 minutes of writing or a change of device starts a new one */
const REST=6e5,SIT=18e5;
const version=(d,x={})=>({key:`${d.id}/${x.start||x.at||d.changed}-${me.id}`,doc:d.id,start:x.at||d.changed,at:d.changed,dev:me.id,by:device,kind:'edit',title:d.title,html:d.html,...x});
async function sitting(d){
  const out=[],t=d.changed;
  if(!ses||ses.doc!==d.id||t-ses.at>REST||t-ses.start>SIT){
    const last=await tx(RO,s=>{const q=s('vers').index('doc').openCursor(range(d.id),'prev'),r={};q.onsuccess=()=>{r.result=q.result?.value};return r});
    if(last&&last.dev===me.id&&last.kind==='edit'&&t-last.at<REST&&t-last.start<SIT)ses=last;
    else{if(!last&&!orig?.remote&&orig&&(orig.title.trim()||F.text(orig.html))&&orig.changed<t)out.push(version({...orig,id:d.id},{by:''}));ses=version(d,{at:t})}
  }
  ses={...ses,at:t,title:d.title,html:d.html};out.push(ses);return out;
}
function touch(){
  if(!cur)return;
  cur.title=$('title').value;cur.html=body().innerHTML;cur.changed=typed=Date.now();dirty=true;blank();
  const safe=note.set('draft',cur);
  if(!saveFailed)label('Saving…');
  clearTimeout(timer);timer=setTimeout(flush,safe?300:0);
}
const flush=()=>{clearTimeout(timer);return turn(write)};
async function write(){
  if(!dirty||!cur)return;
  dirty=false;const c=cur;c.html=F.clean(c.html);c.text=F.text(c.html);const d={...c};
  try{const v=orig&&orig.title===d.title&&orig.html===d.html&&!ses?[]:await sitting(d);await store([d],v);
    const j=note.get('draft');if(j&&j.id===d.id&&j.changed<=d.changed)note.set('draft',null);
    orig={...d,remote:true};saveFailed=false;tell([d.id]);Sync.poke();if(!dirty&&cur===c)resting();if(wide.matches)list();protect()}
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
function status(){const p=$('status'),t=!ready?'Not ready for offline yet. Keep this open a moment.':!navigator.onLine?(Sync.on?'No signal. Saved here, and will sync later.':'No signal. Everything still saves here.')
  :!Sync.on?`Saved on this ${device}`:Sync.state==='busy'?'Syncing…':Sync.clear?'Synced across your devices':Sync.state==='ok'?'Saved. Syncing soon.':Sync.message;if(p.textContent!==t)p.textContent=t;p.classList.toggle('bad',Sync.state==='stuck')}
function list(){
  status();const all=live(),k=q.trim().toLowerCase(),last=note.get('backup')||0,since=last||note.get('first')||Date.now(),n=Math.floor((Date.now()-since)/DAY);
  $('due').hidden=!(!Sync.on&&!k&&all.length&&n>=7&&all.some(d=>d.changed>last));
  $('dueTitle').textContent=last?`Last backup: ${count(n,'day')} ago`:'Not backed up yet';
  $('q').hidden=!all.length;
  const hit=all.filter(d=>!k||(d.title+' '+d.text).toLowerCase().includes(k));let g='';
  $('rows').innerHTML=!all.length?'<div class="none"><b>Nothing written yet</b>Tap the pen. It saves as you type, with or without signal.</div>'
  :!hit.length?`<div class="none"><b>No match for “${F.esc(q.trim())}”</b>Search looks at titles and text.</div>`
  :hit.map(d=>{const [s,w]=when(d.changed),head=s!==g&&!k?`<h2 class="g">${s}</h2>`:'';g=s;
    const at=k?d.text.toLowerCase().indexOf(k):-1,bit=at>24?'…'+d.text.slice(at-16):d.text;
    return `${head}<button class="row" data-id="${F.esc(d.id)}"${cur?.id===d.id?' aria-current="true"':''}><b>${F.esc(nameOf(d))}</b><span>${F.esc(w)} · ${F.esc(bit.slice(0,100)||'No text yet')}</span></button>`}).join('');
}

/* ---------- moving between screens ---------- */
const grow=()=>{const t=$('title');t.style.height='auto';t.style.height=t.scrollHeight+'px'};
const blank=()=>{const b=body();b.classList.toggle('blank',!b.textContent.trim()&&!b.querySelector('li,h2,h3'))};
function show(v){if($('app').dataset.v==='list')listAt=$('list').firstElementChild.scrollTop;$('app').dataset.v=v;for(const x of ['list','edit','hist','ver'])$(x).hidden=x!==v;if(v==='list'||wide.matches)list();if(v==='list')$('list').firstElementChild.scrollTop=listAt;editing()}
function showEditor(d,isNew){
  cur=d;fresh=!!isNew;dirty=false;ses=null;orig={...d,html:F.clean(d.html)};
  body()?.remove(); /* a new element each time, so Undo can't reach into another piece */
  const b=document.createElement('div');b.className='body';b.contentEditable='true';b.setAttribute('role','textbox');b.setAttribute('aria-multiline','true');b.setAttribute('aria-label','Text');
  b.innerHTML=orig.html||'<p><br></p>';$('page').append(b);show('edit');
  $('title').value=d.title;$('page').scrollTop=0;isNew?label(''):resting();grow();blank();
  note.set('open',{id:d.id,at:Date.now()});
}
/* finish with the open piece. False means it could not be saved, so it must stay open */
async function settle(){
  const d=cur;if(!d)return true;await flush();if(dirty)return false;
  if(fresh&&!d.title.trim()&&!F.text(d.html)){docs=docs.filter(x=>x!==d);purge(d.id).catch(()=>{});note.set('draft',null)}
  cur=ses=orig=null;return true;
}
async function showList(){if(!await settle())return false;document.activeElement?.blur();note.set('open',null);show('list');return true}
function openDoc(d,isNew){const s={v:'edit',id:d.id};history.state?.v?history.replaceState(s,''):history.pushState(s,'');showEditor(d,isNew)}
const leave=()=>history.state?.v?history.back():showList();
const unsaved=()=>toast("This isn't saved yet, so it's staying open.");
addEventListener('popstate',async e=>{
  for(const s of document.querySelectorAll('dialog[open]'))s.close();const v=e.state?.v;
  if((v==='hist'||v==='ver')&&cur&&hv.length)return show(v);
  if(v==='edit'){if(cur?.id===e.state.id){show('edit');grow();return}const d=docs.find(x=>x.id===e.state.id&&!x.deleted);if(d&&await settle())return showEditor(d)}
  if(!await showList()){history.pushState({v:'edit',id:cur.id},'');show('edit');unsaved()}});
async function create(){
  if(cur&&!await settle())return unsaved();
  const d={id:crypto.randomUUID(),title:'',html:'',text:'',created:Date.now(),changed:Date.now(),deleted:0};
  if(!note.get('first'))note.set('first',Date.now());
  docs.push(d);q=$('q').value='';openDoc(d,true);$('title').focus();
}

/* ---------- changes that arrive from elsewhere ---------- */
const lines=()=>[...body().querySelectorAll(':scope>p,:scope>h2,:scope>h3,:scope>div,li')];
function caret(){const s=getSelection(),b=body();if(!s.rangeCount||!b?.contains(s.anchorNode)||document.activeElement!==b)return null;
  const l=lines(),i=l.findIndex(x=>x.contains(s.anchorNode));if(i<0)return null;const r=document.createRange();r.setStart(l[i],0);r.setEnd(s.anchorNode,s.anchorOffset);return {i,text:l[i].textContent,at:r.toString().length}}
function setCaret(c){if(!c)return;const l=lines();if(!l.length)return;let best=Math.min(c.i,l.length-1),d=1e9;l.forEach((x,i)=>{if(x.textContent===c.text&&Math.abs(i-c.i)<d){d=Math.abs(i-c.i);best=i}});
  const w=document.createTreeWalker(l[best],4);let n,left=c.at,s=getSelection();while(n=w.nextNode()){if(left<=n.length){s.collapse(n,left);return}left-=n.length}s.selectAllChildren(l[best]);s.collapseToEnd()}
function repaint(){const t=$('title'),b=body(),top=$('page').scrollTop;if(t.value!==cur.title)t.value=cur.title;if(F.clean(b)!==cur.html){const c=caret();b.innerHTML=cur.html||'<p><br></p>';setCaret(c);$('page').scrollTop=top}grow();blank()}
function latestOpen(){if(dirty){cur.title=$('title').value;cur.html=F.clean(body().innerHTML)}return cur}
function place(d,saved=d){ /* put a piece that changed elsewhere into memory and on screen */
  const o=docs.find(x=>x.id===d.id);if(o)Object.assign(o,d);else docs.push({...d});
  if(cur&&cur.id===d.id){orig={...saved,remote:true};ses=null;fresh=false;if(d.deleted){dirty=false;leave();toast('Deleted on another device')}else repaint()}
  if(!cur||wide.matches)list();
}
function forget(id){docs=docs.filter(d=>d.id!==id);if(cur?.id===id){dirty=fresh=false;leave()}else if(!cur||wide.matches)list()}
tabs&&(tabs.onmessage=e=>{for(const id of e.data)turn(async()=>{
  const d=await tx(RO,s=>s('docs').get(id));if(!d)return docs.some(x=>x.id===id&&x!==cur)&&forget(id);
  if(cur?.id===id&&dirty){const l=latestOpen(),m=F.mergeDoc(l,d,orig).doc;return place(full({...m,changed:l.changed}),d)}
  place(d)}).catch(()=>{});Sync.poke()}); /* that tab may close before it can send */

const sync={
  device,flush,changed(){status();if(cur&&!dirty&&!saveFailed&&!(fresh&&!cur.text))resting();$('syncLine').textContent=syncLine();if($('dSync').open)syncSheet()},
  keep:c=>note.set('sync',c),
  base:()=>tx(RO,s=>s('base').getAll()),
  mark:bs=>tx(RW,s=>{for(const b of bs)b.gone?s('base').delete(b.path):s('base').put(b)}),
  forget:()=>tx(RW,s=>s('base').clear()),
  async calm(){for(let i=0;i<40&&cur&&(composing||Date.now()-typed<700);i++)await new Promise(r=>setTimeout(r,250))},
  takeDoc:(v,b,rec)=>turn(async()=>{
    if(!valid(v))return store([],[],[rec]);
    const r={id:v.id,title:v.title,html:F.clean(v.html),created:+v.created||v.changed,changed:v.changed,deleted:+v.deleted||0},l=await tx(RO,s=>s('docs').get(r.id));
    const L=cur?.id===r.id?{...latestOpen()}:l,extra=[];let out=r;
    if(L){const a=file(L),z=file(r),o=b&&file(b);
      if(a===z||z===o)out=null;
      else if(a!==o){const m=F.mergeDoc(L,r,b),is=x=>x.title===m.doc.title&&x.html===m.doc.html;out=m.doc;
        if(m.lost)extra.push(version({...m.lost,id:r.id}));
        if(!is(r)&&!is(L)){out.changed=Date.now();extra.push(version(out,{kind:'merge'}))}
        if(m.clash)toast('You changed the same words in two places. Both are kept.');if(m.lost&&F.text(m.lost.html))toast('Two different copies found. The older one is in version history.')}}
    if(!out)return store([],[],[rec]);
    const d=full(out);await store([d],extra,[rec]);tell([d.id]);
    if(cur?.id===d.id&&dirty&&file(latestOpen())!==file(L)&&file(cur)!==file(d)){const m=F.mergeDoc({...cur},d,L).doc;return place(full(m),d)} /* typed while that was being stored */
    place(d)}),
  takeVersion:async(v,rec)=>{const good=v&&/^[\w-]{1,64}\/\d+-\w+$/.test(v.key)&&verPath(v.key)===rec.path&&typeof v.html==='string'&&typeof v.title==='string'&&Number.isFinite(v.at);
    const o=good&&await tx(RO,s=>s('vers').get(v.key));return store([],good&&!(o&&o.at>=v.at)?[{...v,html:F.clean(v.html)}]:[],[rec])},
  dropPath:(path,b)=>turn(async()=>{
    const id=path.split('/')[1].replace(/\.json$/,'');
    if(!path.startsWith('docs/'))return tx(RW,s=>{s('vers').delete(path.slice(8,-5));s('base').delete(path)});
    const d=await tx(RO,s=>s('docs').get(id)),same=d&&file(d)===b.text&&!(cur?.id===id&&dirty);
    await tx(RW,s=>{if(same)s('docs').delete(id);s('base').delete(path)});if(same){tell([id]);forget(id)}}),
  async outgoing(base){
    const out=[],ds=await tx(RO,s=>s('docs').getAll());
    for(const d of ds){const text=file(d);if(base.get(docPath(d.id))?.text!==text)out.push({path:docPath(d.id),text})}
    const keys=[];await tx(RO,s=>{const c=s('vers').index('doc').openKeyCursor();c.onsuccess=()=>{const k=c.result;if(k){if(base.get(verPath(k.primaryKey))?.at!==k.key[1])keys.push(k.primaryKey);k.continue()}}});
    for(const k of keys){const v=await tx(RO,s=>s('vers').get(k));if(v)out.push({path:verPath(k),text:JSON.stringify(v,null,1)+'\n',at:v.at})}
    for(const [path,b] of base)if(b.kill)out.push({path,kill:true});
    return out}
};
const syncLine=()=>!Sync.on?`Off. Your writing is only on this ${device}.`:Sync.state==='ok'?(Sync.clear?'On. Everything is up to date.':'On. Sending your latest changes soon.'):Sync.state==='busy'?'Syncing…':Sync.message;
function syncSheet(again){const on=Sync.on&&!again;if(again!==undefined||Sync.on)$('sOff').hidden=on;$('sOn').hidden=!on;$('sMsg').textContent=on?syncLine():'';$('sMsg').classList.toggle('bad',Sync.state==='stuck')}

/* ---------- version history ---------- */
let hv=[],hi=0,marksOn=true;
const stamp=t=>{const [g]=when(t),d=new Date(t),c=d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});return g==='Today'||g==='Yesterday'?`${g}, ${c}`:`${d.toLocaleDateString([],{month:'short',day:'numeric',...(d.getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{})})}, ${c}`};
function summary(i){
  const v=hv[i],o=hv[i-1];if(!o)return 'First version';if(v.kind==='merge')return 'Combined from two devices';if(v.kind==='restore')return 'Restored an earlier version';
  const d=F.diff(o.html,v.html),x=[d.added&&`${count(d.added,'word')} added`,d.removed&&`${d.added?d.removed:count(d.removed,'word')} removed`,o.title!==v.title&&'title changed'].filter(Boolean);
  const t=x.join(', ')||'Formatting changed';return t[0].toUpperCase()+t.slice(1)}
async function openHistory(){
  shut();await flush();const id=cur.id;let all=[];try{all=await versions(id)}catch{}
  hv=all.filter((v,i)=>!i||v.html!==all[i-1].html||v.title!==all[i-1].title);const l=hv[hv.length-1];
  if(!l||l.html!==cur.html||l.title!==cur.title)hv.push({at:cur.changed,by:'',title:cur.title,html:cur.html});
  $('hTitle').textContent=cur.title.trim()||'Untitled';
  $('versions').innerHTML=hv.map((v,i)=>`<button class="row" data-i="${i}"><b>${F.esc(stamp(v.at))}</b><span>${F.esc([i===hv.length-1&&'Current',v.by,summary(i)].filter(Boolean).join(' · '))}</span></button>`).reverse().join('')+(hv.length<2?'<p class="small">New versions appear here as you write.</p>':'');
  history.pushState({v:'hist'},'');show('hist');$('hist').querySelector('.scroll').scrollTop=0;
}
function showVersion(i){
  hi=i;const v=hv[i],o=hv[i-1],last=i===hv.length-1,m=marksOn&&o;
  $('vWhen').textContent=[last?'Current':stamp(v.at),v.by].filter(Boolean).join(' · ');
  const t=F.esc(v.title.trim()||'Untitled');$('vTitle').innerHTML=m&&o.title!==v.title?`${o.title.trim()?`<del>${F.esc(o.title)}</del> `:''}<ins>${t}</ins>`:t;
  $('vBody').innerHTML=m?F.diff(o.html,v.html).html:v.html;
  $('vRestore').hidden=last;$('vOlder').disabled=!i;$('vNewer').disabled=last;$('vMarks').setAttribute('aria-pressed',marksOn);$('ver').querySelector('.scroll').scrollTop=0;
}
/* bringing back a version adds a new one, so this can always be undone */
const bringBack=v=>turn(async()=>{const d=full({...cur,title:v.title,html:v.html,changed:Date.now()});await store([d],[version(d,{kind:'restore'})]);Object.assign(cur,d);orig={...d,remote:true};ses=null;tell([d.id]);Sync.poke();repaint();resting();if(wide.matches)list()});

/* ---------- editing ---------- */
const at=()=>{const n=getSelection().anchorNode,e=n&&(n.nodeType===1?n:n.parentElement);return e&&body()?.contains(e)?e:null};
const kind=l=>l&&(l.tagName==='OL'?'ol':l.matches('.check')?'check':'ul');
function marks(){const e=at();if(!e)return;const st=c=>{try{return document.queryCommandState(c)}catch{return false}},l=kind(e.closest('ul,ol')),on={head:!!e.closest('h2,h3'),bold:st('bold'),italic:st('italic'),strikeThrough:st('strikeThrough'),ul:l==='ul',ol:l==='ol',check:l==='check'};
  for(const b of $('tools').children)if(b.dataset.c in on)b.setAttribute('aria-pressed',on[b.dataset.c])}
function unnest(){const l=at()?.closest('ul,ol'),p=l?.parentElement;if(p&&p!==body()&&/^(P|DIV|H2|H3)$/.test(p.tagName)){const s=getSelection(),n=s.anchorNode,o=s.anchorOffset;p.replaceWith(...p.childNodes);s.collapse(n,o)}}
function run(c){
  const x=(a,v)=>document.execCommand(a,false,v);
  if(!at())caretEnd();
  if(c==='head'){const l=at()?.closest('ul,ol');if(l)x(l.tagName==='OL'?'insertOrderedList':'insertUnorderedList');const h=at()?.closest('h2,h3');x('formatBlock',!h?'<h2>':h.tagName==='H2'?'<h3>':'<p>')}
  else if(c==='ul'||c==='ol'||c==='check'){
    const l=at()?.closest('ul,ol'),was=kind(l);
    if(l&&was!==c&&was!=='ol'&&c!=='ol')l.classList.toggle('check',c==='check');
    else{if(at()?.closest('h2,h3'))x('formatBlock','<p>');x(c==='ol'||(was==='ol'&&c==='ol')?'insertOrderedList':'insertUnorderedList');unnest();const m=at()?.closest('ul,ol');if(m&&m.tagName==='UL')m.classList.toggle('check',c==='check')}
  }else x(c);
  touch();marks();
}
function caretEnd(){const b=body(),r=document.createRange(),s=getSelection();b.focus();r.selectNodeContents(b);r.collapse(false);s.removeAllRanges();s.addRange(r)}
/* formatting shows only while you type */
function editing(){const a=document.activeElement,t=a===$('title'),b=!!body()&&a===body(),w=wide.matches;$('bar').hidden=!(b||w);$('done').hidden=w||!(t||b);$('send').hidden=$('more').hidden=!w&&(t||b)}
let blurT;document.addEventListener('focusin',()=>{clearTimeout(blurT);editing()});document.addEventListener('focusout',()=>{clearTimeout(blurT);blurT=setTimeout(()=>{editing();flush()},60)});

/* keep the app exactly as tall as the space above the keyboard */
const vv=window.visualViewport;
function fit(){const kb=vv&&innerHeight-vv.height>120&&vv.scale<1.05;document.documentElement.classList.toggle('kb',!!kb);
  $('app').style.height=kb?vv.height+'px':'';$('app').style.top=kb?vv.offsetTop+'px':'';if(kb)reveal()}
vv?.addEventListener('resize',fit);vv?.addEventListener('scroll',fit);addEventListener('resize',()=>{fit();if(cur)grow()});
function reveal(){const s=getSelection();if(!s.rangeCount||!at())return;let r=s.getRangeAt(0).getClientRects()[0];if(!r){const n=s.anchorNode;r=(n.nodeType===1?n.childNodes[s.anchorOffset]?.getBoundingClientRect?.()||n.getBoundingClientRect():n.parentElement.getBoundingClientRect())}
  const p=$('page').getBoundingClientRect(),top=Math.max(p.top,$('edit').querySelector('nav').getBoundingClientRect().bottom),margin=Math.min(28,Math.max(0,(p.bottom-top-r.height)/2)),lo=p.bottom-margin,hi=top+Math.min(12,margin);if(r.bottom>lo)$('page').scrollTop+=r.bottom-lo;else if(r.top<hi)$('page').scrollTop-=hi-r.top}

const page=$('page'),inBody=e=>e.target.closest?.('.body');
page.addEventListener('input',e=>{
  if(e.target===$('title')){if(/\n/.test($('title').value))$('title').value=$('title').value.replace(/\s*\n\s*/g,' ');grow();touch();return}
  if(e.inputType==='insertParagraph'){const l=at()?.closest('li.done');if(l&&!l.textContent.trim())l.classList.remove('done')}
  touch();reveal()});
$('title').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();const b=body();b.focus();const s=getSelection(),f=b.firstElementChild||b;s.collapse(f,0);editing()}});
page.addEventListener('compositionstart',()=>composing=true);page.addEventListener('compositionend',()=>composing=false);
page.addEventListener('paste',e=>{if(!inBody(e))return;e.preventDefault();const t=e.clipboardData.getData('text/plain').replace(/\r\n?/g,'\n');
  const rich=e.clipboardData.getData('text/html'),r=rich&&F.fromHtml(rich);
  const md=/^(#{1,6} |\s*[-*+] |\s*\d+[.)] )|\*\*\S/m.test(t);
  if(r&&(r.title||/<(h2|h3|ul|ol)\b/.test(r.html)||(!md&&/<(b|i|s)>|<p>[\s\S]*<p>/.test(r.html)))){
    let h=r.html;if(r.title){if(!$('title').value.trim()&&!F.text(body().innerHTML)){$('title').value=r.title;grow()}else h=`<h2>${F.esc(r.title)}</h2>`+h}
    const one=/^<p>((?:(?!<p>|<h|<[uo]l)[\s\S])*)<\/p>$/.exec(h);
    if(h)document.execCommand('insertHTML',false,one?one[1]:h);
  }else if(!/\n/.test(t))document.execCommand('insertText',false,t);
  else document.execCommand('insertHTML',false,md?(({title,html})=>(title?`<h2>${F.esc(title)}</h2>`:'')+html)(F.fromMd(t)):F.fromTxt(t).html);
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
  await flush();const past=await tx(RO,s=>s('vers').getAll());
  const all=live(),used=new Set(['looseleaf.json']),t=Date.now(),stamp=new Date(t-new Date(t).getTimezoneOffset()*6e4).toISOString().slice(0,10);
  const files=all.map(d=>{const b=F.fileName(d);let n=b+'.md';for(let i=2;used.has(n.toLowerCase());i++)n=`${b} ${i}.md`;used.add(n.toLowerCase());return [n,F.toMd(d)]});
  files.push(['looseleaf.json',JSON.stringify({app:'looseleaf',v:2,saved:t,docs,versions:past})]);
  if(await send(`Looseleaf backup ${stamp}.zip`,F.zip(files),'application/zip')){note.set('backup',t);list();toast(`Backed up ${count(all.length)}`)}
}
const valid=d=>d&&typeof d.id==='string'&&/^[\w-]{1,64}$/.test(d.id)&&typeof d.title==='string'&&typeof d.html==='string'&&Number.isFinite(d.changed);
async function merge(inc,past=[]){ /* never throws anything away: text that gets replaced stays in version history */
  let n=0;const w=[],vs=[],ok=v=>v&&/^[\w-]{1,64}\/\d+-\w+$/.test(v.key)&&v.key.startsWith(v.doc+'/')&&typeof v.html==='string'&&typeof v.title==='string'&&Number.isFinite(v.at);
  const have=new Set(await tx(RO,s=>s('vers').getAllKeys()));for(const v of past.filter(ok))if(!have.has(v.key))vs.push({...v,html:F.clean(v.html)});
  for(const x of inc.filter(valid)){
    const d=full({id:x.id,title:x.title,html:F.clean(x.html),created:+x.created||x.changed,changed:x.changed,deleted:+x.deleted||0}),o=docs.find(y=>y.id===d.id);
    if(!o){docs.push(d);w.push(d);if(!d.deleted)n++;continue}
    if(d.deleted)continue;
    const newer=(o.title!==d.title||o.html!==d.html)&&d.changed>o.changed;
    if(newer){vs.push(version(o));Object.assign(o,d);vs.push(version(o,{kind:'restore'}))}
    if(newer||o.deleted){o.deleted=0;w.push(o);n++}
  }
  if(w.length||vs.length){await store(w.map(d=>({...d})),vs);tell(w.map(d=>d.id));Sync.poke()}
  if(cur&&w.includes(cur)){orig={...cur,remote:true};ses=null;repaint()}
  return n}
async function take(files){
  await flush();let n=0,bad=0;
  for(const f of files)try{
    const name=f.name.replace(/\.[^.]+$/,''),ext=(/\.([^.]+)$/.exec(f.name)?.[1]||'').toLowerCase();
    const one=(file,src)=>{const k=/\.(md|markdown|txt)$/i.exec(file);if(!k)return null;const nm=file.split('/').pop().replace(/\.[^.]+$/,''),r=/txt/i.test(k[1])?F.fromTxt(src,nm):F.fromMd(src,nm),t=f.lastModified||Date.now();return {id:crypto.randomUUID(),title:r.title,html:r.html,created:t,changed:t}};
    if(ext==='zip'){const z=await F.unzip(await f.arrayBuffer()),j=z.find(([p])=>/(^|\/)looseleaf\.json$/.test(p));const all=j&&JSON.parse(j[1]),got=j?all.docs:z.map(([p,s])=>one(p,s)).filter(Boolean);if(!got.length)throw 0;n+=await merge(got,all?.versions)}
    else if(ext==='json'){const all=JSON.parse(await f.text());n+=await merge(all.docs,all.versions)}
    else{const d=one(f.name,await f.text());if(!d)throw 0;n+=await merge([d])}
  }catch{bad++}
  if(n&&!note.get('first'))note.set('first',Date.now());
  list();toast(bad?`${count(bad,'file')} couldn't be read. ${n?count(n)+' added.':'Nothing changed.'}`:n?`${count(n)} added`:'Already up to date')}

/* ---------- buttons ---------- */
const sheet=d=>{document.activeElement?.blur();$(d).showModal();$(d).focus()},shut=()=>{for(const d of document.querySelectorAll('dialog[open]'))d.close()};
for(const d of document.querySelectorAll('dialog'))d.addEventListener('click',e=>{const r=d.getBoundingClientRect();if(e.target.closest('.x')||(e.target===d&&(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)))d.close()});
$('rows').addEventListener('click',async e=>{const r=e.target.closest('.row'),d=r&&docs.find(x=>x.id===r.dataset.id);if(!d||d===cur&&$('app').dataset.v==='edit')return;if(cur&&!await settle())return unsaved();openDoc(d)});
$('q').addEventListener('input',()=>{q=$('q').value;list()});$('q').addEventListener('keydown',e=>{if(e.key==='Enter')$('q').blur()});
$('new').onclick=create;$('back').onclick=leave;$('dueGo').onclick=backup;
$('more').onclick=()=>{const n=F.text(body().innerHTML).split(' ').filter(Boolean).length,[g,w]=when(cur.changed);$('info').textContent=`${count(n,'word')}. Last changed ${g==='Today'?'today at '+w:g==='Yesterday'?'yesterday at '+w:g==='This week'?'on '+w:w}.`;sheet('dPiece')};
$('aHistory').onclick=openHistory;$('hBack').onclick=$('vBack').onclick=()=>history.back();
$('versions').addEventListener('click',e=>{const r=e.target.closest('.row');if(!r)return;showVersion(+r.dataset.i);history.pushState({v:'ver'},'');show('ver')});
$('vOlder').onclick=()=>showVersion(hi-1);$('vNewer').onclick=()=>showVersion(hi+1);$('vMarks').onclick=()=>{marksOn=!marksOn;showVersion(hi)};
$('vRestore').onclick=async()=>{const was={title:cur.title,html:cur.html};try{await bringBack(hv[hi])}catch{return toast("Couldn't restore. Nothing changed.")}history.go(-2);toast('Restored',()=>{if(cur)bringBack(was)})};
$('mSync').onclick=()=>{shut();syncSheet(false);sheet('dSync')};$('sNow').onclick=()=>Sync.now();$('sNew').onclick=()=>syncSheet(true);$('sLink').href=Sync.KEY;
$('sStop').onclick=async()=>{await Sync.stop();syncSheet(false);$('dSync').close();toast('Sync is off here. Your writing is still on this '+device+'.')};
$('sGo').onclick=async()=>{const b=$('sGo');if(b.disabled)return;b.disabled=true;$('sMsg').classList.remove('bad');$('sMsg').textContent='Checking…';
  try{await flush();await Sync.connect($('sKey').value);$('sKey').value='';syncSheet(false)}catch(e){syncSheet(true);$('sMsg').textContent=e.message;$('sMsg').classList.add('bad')}b.disabled=false};
$('sKey').addEventListener('keydown',e=>{if(e.key==='Enter')$('sGo').click()});
$('aCopy').onclick=()=>{shut();let p;try{p=navigator.clipboard.writeText(F.toMd({...cur,html:body().innerHTML}))}catch(e){p=Promise.reject(e)}p.then(()=>toast('Copied'),()=>toast("Couldn't copy. Try Export instead."))};
$('send').onclick=$('aExport').onclick=()=>{shut();sheet('dExport')};
$('dExport').addEventListener('click',e=>{const k=e.target.closest('[data-f]')?.dataset.f;if(!k)return;shut();const d={title:$('title').value.trim(),html:body().innerHTML};send(`${F.fileName(d)}.${k}`,kinds[k][0](d),kinds[k][1])});
$('aDelete').onclick=async()=>{shut();await flush();const d=cur;d.deleted=Date.now();
  try{await put({...d})}catch{d.deleted=0;toast("Couldn't delete. Nothing changed.");return}
  fresh=false;leave();toast('Deleted',async()=>{d.deleted=0;await put({...d}).catch(()=>{});if(!cur||wide.matches)list()})};
$('menu').onclick=async()=>{let safe=false;try{safe=await navigator.storage.persisted()}catch{}
  const last=note.get('backup'),n=live().length;$('keep').textContent=`${count(n)} on this ${device}. ${last?`Last backup ${new Date(last).toLocaleDateString([],{month:'short',day:'numeric'})}.`:'No backup yet.'} ${Sync.on?'':safe?'Protected from automatic cleanup.':'Backups are your safety net.'}`;$('syncLine').textContent=syncLine();
  $('mBackup').disabled=!n;$('mBackup').hidden=!n;sheet('dMenu')};
$('mBackup').onclick=()=>{shut();backup()};$('mImport').onclick=()=>{shut();$('file').click()};
$('file').onchange=async()=>{const f=[...$('file').files];$('file').value='';if(f.length)await take(f)};
function trash(){const t=docs.filter(d=>d.deleted).sort((a,b)=>b.deleted-a.deleted);$('trash').innerHTML=t.length?t.map(d=>`<div class="gone"><span>${F.esc(nameOf(d))}</span><button data-id="${F.esc(d.id)}">Restore</button></div>`).join(''):'<div class="none">Nothing here</div>'}
$('mTrash').onclick=()=>{shut();trash();sheet('dTrash')};
$('trash').addEventListener('click',async e=>{const b=e.target.closest('[data-id]'),d=b&&docs.find(x=>x.id===b.dataset.id);if(!d)return;const was=d.deleted;d.deleted=0;try{await put({...d})}catch{d.deleted=was}trash();list()});

/* ---------- start ---------- */
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();else if(!cur)load().then(list,()=>{})});
addEventListener('pagehide',flush);addEventListener('online',status);addEventListener('offline',status);wide.addEventListener('change',()=>{list();editing()});
async function load(){
  const all=await tx(RO,s=>s('docs').getAll()),old=all.filter(d=>d.deleted&&Date.now()-d.deleted>KEEP);
  for(const d of old)purge(d.id).catch(()=>{});
  docs=all.filter(d=>!old.includes(d));
}
async function boot(){
  if('serviceWorker' in navigator){navigator.serviceWorker.register('sw.js').catch(()=>{});navigator.serviceWorker.ready.then(()=>{ready=true;status()});ready=!!navigator.serviceWorker.controller;
    /* a new release takes over at once, unless something is open */
    if(ready)navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!cur&&!document.querySelector('dialog[open]'))location.reload()})}
  if(ios&&!installed){$('app').dataset.v='install';$('install').hidden=false;return}
  try{await load()}catch{$('list').hidden=false;$('status').textContent='';$('q').hidden=$('new').hidden=$('menu').hidden=true;$('rows').innerHTML='<div class="none"><b>Your writing couldn’t be opened</b>Nothing has been deleted. Close Looseleaf completely, then open it again.</div>';return}
  const j=note.get('draft'),o=j&&docs.find(d=>d.id===j.id);
  if(valid(j)&&(!o||j.changed>o.changed)){const html=F.clean(j.html),d={...j,html,text:F.text(html)};if(d.title.trim()||d.text||o){if(o)Object.assign(o,d);else docs.push(d);try{await store([{...d}],[version(d)]);note.set('draft',null)}catch{}}}
  history.replaceState(null,'');show('list');
  const p=note.get('open'),d=p&&Date.now()-p.at<18e5&&docs.find(x=>x.id===p.id&&!x.deleted);if(d)openDoc(d);
  Sync.start(sync,note.get('sync'));
}
boot();
}
