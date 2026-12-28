'use strict';
/* Keeps every device's copy in step through one private GitHub repository.
   docs/<id>.json is a piece. history/<id>/<start>-<device>.json is one past version, written only by that device.
   Rules: nothing is sent until sync is turned on, nothing is ever force-written, and edits made in two places are combined. */
const Sync=(()=>{
const API='https://api.github.com',REPO='looseleaf-writing',IDLE=4000,GAP=25000,POLL=20000;
const KEY='https://github.com/settings/personal-access-tokens/new?name=Looseleaf&description=Lets+Looseleaf+sync+my+writing&contents=write&expires_in=365';
let app,cfg=null,state='off',msg='',etag='',pushed=0,wait=0,timer=0,mem=new Map(),running=null,again=false,want=false;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fail=(kind,text)=>Object.assign(Error(text),{kind});
const set=(s,m='')=>{state=s;msg=m;app.changed()};

async function call(path,{method='GET',body,tag,key=cfg.key}={}){
  let r;
  try{r=await fetch(API+path,{method,cache:'no-store',signal:AbortSignal.timeout(method==='GET'?10000:30000),headers:{Authorization:'Bearer '+key,Accept:'application/vnd.github+json',...(tag?{'If-None-Match':tag}:{})},body:body&&JSON.stringify(body)})}
  catch{throw fail('offline','No connection to GitHub')}
  if(r.status===304)return {same:true};
  const j=await r.json().catch(()=>({}));
  if(r.ok)return {j,tag:r.headers.get('etag')||''};
  if(r.status===401)throw fail('key','Your GitHub key has expired or was removed. Add a new one.');
  if((r.status===403||r.status===429)&&(r.status===429||r.headers.get('x-ratelimit-remaining')==='0'||/rate limit/i.test(j.message))){const t=+r.headers.get('x-ratelimit-reset')*1000-Date.now();wait=Date.now()+(r.headers.get('x-ratelimit-remaining')==='0'&&t>0?t:9e4);throw fail('slow','GitHub asked for a pause. Sync will pick up again by itself.')}
  if(r.status===403)throw fail('key','This key can’t save. On GitHub, give it Contents: Read and write.');
  if(r.status===404)throw fail('missing','This key can’t see looseleaf-writing. Pick that repository when you make the key.');
  if(r.status===409||r.status===422)throw fail('race',j.message||'');
  throw fail('offline','GitHub is having trouble. Sync will try again.');
}
const at=()=>`/repos/${cfg.owner}/${REPO}`;
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function sha(text){const b=new TextEncoder().encode(text),h=new TextEncoder().encode(`blob ${b.length}\0`),u=new Uint8Array(h.length+b.length);u.set(h);u.set(b,h.length);return hex(await crypto.subtle.digest('SHA-1',u))}
async function read(id){const {j}=await call(`${at()}/git/blobs/${id}`);return new TextDecoder().decode(Uint8Array.from(atob(j.content.replace(/\s/g,'')),c=>c.charCodeAt(0)))}
async function each(list,n,fn){let i=0;await Promise.all(Array.from({length:Math.min(n,list.length)},async()=>{while(i<list.length)await fn(list[i++])}))}
const treeOf=async commit=>(await call(`${at()}/git/commits/${commit}`)).j.tree.sha;
const json=t=>{try{return JSON.parse(t)}catch{return null}};
const isDoc=p=>p.startsWith('docs/');

/* bring in what other devices did */
async function pull(){
  const r=await call(`${at()}/git/ref/heads/${cfg.branch}`,{tag:etag}),base=new Map((await app.base()).map(b=>[b.path,b])),had=base.get('*head')?.sha,sent=new Map((base.get('*sent')?.files||[]).map(f=>[f.path,f]));
  /* the record of the last sync has vanished but we still remember it: fetch everything again, and compare against memory */
  if(!had&&mem.size){etag='';if(r.same)return pull();for(const [p,b] of mem)if(b.text)base.set(p,{path:p,text:b.text})}
  const head=r.same?had:r.j.object.sha;
  if(head===had){if(r.tag)etag=r.tag;mem=base;return {head,base}}
  const {j}=await call(`${at()}/git/trees/${await treeOf(head)}?recursive=1`),far=new Map(j.tree.filter(x=>x.type==='blob'&&/^(docs|history)\/.+\.json$/.test(x.path)).map(x=>[x.path,x.sha]));
  if(j.truncated)throw fail('offline','There is more here than GitHub can list at once.');
  /* the last send may have arrived without us hearing back */
  const landed=[...far].filter(([p,x])=>sent.get(p)?.sha===x&&base.get(p)?.sha!==x).map(([p])=>sent.get(p));
  if(landed.length){await app.mark(landed);for(const f of landed)base.set(f.path,f)}
  const news=[...far].filter(([p,s])=>base.get(p)?.sha!==s);
  /* pieces first, so there is something to read while the history arrives */
  for(const group of [news.filter(([p])=>isDoc(p)),news.filter(([p])=>!isDoc(p))])await each(group,6,async([path,s])=>{
    const text=await read(s),v=json(text),old=base.get(path);let b;
    if(isDoc(path)){b={path,sha:s,text};await app.calm();await app.takeDoc(v,old&&!old.kill?json(old.text):null,b)}
    else{b={path,sha:s,at:v?.at};await app.takeVersion(v,b)}
    base.set(path,b);
  });
  for(const [path,b] of base)if(path[0]!=='*'&&!far.has(path)){await app.calm();await app.dropPath(path,b);base.delete(path)}
  const h={path:'*head',sha:head};await app.mark([h]);base.set('*head',h);etag=r.tag||'';mem=base;
  return {head,base};
}
/* send what this device did, as one commit */
async function push({head,base}){
  const out=await app.outgoing(base);if(!out.length)return false;
  let under=await treeOf(head);
  for(let i=0;i<out.length;){
    const part=[];let size=0;while(i<out.length&&part.length<150&&(size<2e6||!part.length)){part.push(out[i]);size+=out[i].text?.length||0;i++}
    const tree=(await call(`${at()}/git/trees`,{method:'POST',body:{base_tree:under,tree:part.map(f=>({path:f.path,mode:'100644',type:'blob',...(f.kill?{sha:null}:{content:f.text})}))}})).j.sha;
    const next=(await call(`${at()}/git/commits`,{method:'POST',body:{message:`Writing from ${app.device}`,tree,parents:[head]}})).j.sha;
    const files=await Promise.all(part.map(async f=>f.kill?{path:f.path,gone:true}:{path:f.path,sha:await sha(f.text),...(isDoc(f.path)?{text:f.text}:{at:f.at})}));
    await app.mark([{path:'*sent',files:files.filter(f=>f.sha)}]);
    await call(`${at()}/git/refs/heads/${cfg.branch}`,{method:'PATCH',body:{sha:next,force:false}});
    head=next;under=tree;pushed=Date.now();etag='';
    await app.mark([{path:'*head',sha:head},{path:'*sent',gone:true},...files]);
    base.set('*head',{path:'*head',sha:head});for(const f of files)f.gone?base.delete(f.path):base.set(f.path,f);mem=base;
  }
  return true;
}
async function pass(send){
  await app.flush();
  /* everything saved up to here goes out in this pass, so only later saves count as waiting */
  if(send){want=false;clearTimeout(timer);timer=0}
  for(let n=0;;n++)try{const s=await pull();if(send)await push(s);return}catch(e){if(e.kind!=='race'||n>4)throw e;etag='';await sleep(400*(n+1)+Math.random()*400)}
}
/* one pass at a time, across every open tab */
function run(send=want){
  if(!cfg||Date.now()<wait)return Promise.resolve();
  if(running){again=again||send;return running}
  clearTimeout(timer);timer=0;const mine=send;want=want&&!mine;
  const go=async()=>{
    if(mine)set('busy');
    try{await pass(mine);if(state!=='ok')set('ok')}
    catch(e){want=want||mine;set(e.kind==='key'||e.kind==='missing'||e.kind==='public'?'stuck':'offline',e.kind?e.message:'Sync hit a problem. It will try again.');if(!e.kind)console.warn(e)}
  };
  running=(navigator.locks?navigator.locks.request('looseleaf-sync',{ifAvailable:true},l=>l?go():(want=want||mine,undefined)):go()).finally(()=>{running=null;if(again){again=false;poke()}else if(want&&state!=='stuck')later(state==='offline'?POLL:GAP)});
  return running;
}
const later=ms=>{if(!timer&&cfg)timer=setTimeout(()=>{timer=0;run(true)},ms)};
/* called after every save: waits for a pause in typing, and never sends more than about twice a minute */
function poke(){if(!cfg)return;want=true;clearTimeout(timer);timer=0;later(Math.max(IDLE,pushed+GAP-Date.now()));app.changed()}
const now=()=>run(true);

async function connect(key){
  key=key.trim();if(!key)throw fail('key','Paste the key first.');
  const me=(await call('/user',{key})).j,repo=(await call(`/repos/${me.login}/${REPO}`,{key})).j;
  if(repo.private!==true)throw fail('public','looseleaf-writing is public, so anyone could read it. Make it private first.');
  const next={key,owner:me.login,branch:repo.default_branch||'main'};
  if(cfg&&(cfg.owner!==next.owner))await app.forget();
  cfg=next;etag='';mem=new Map();wait=0;pushed=0;app.keep(cfg);want=true;set('busy');
  await run(true);if(state==='stuck'){const m=msg;throw fail('key',m)}
}
async function stop(){cfg=null;clearTimeout(timer);timer=0;want=false;app.keep(null);await running;mem=new Map();await app.forget();set('off')}
function start(a,saved){
  app=a;cfg=saved;if(cfg){state='ok';want=true;run(true)}
  setInterval(()=>{if(!document.hidden&&navigator.onLine&&cfg&&state!=='stuck')run()},POLL);
  addEventListener('online',()=>now());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)now();else if(want)app.flush().then(now)});
}
return {start,poke,now,connect,stop,KEY,get on(){return !!cfg},get state(){return state},get clear(){return state==='ok'&&!want},get message(){return msg},get owner(){return cfg?.owner}};
})();
