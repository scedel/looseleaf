'use strict';
/* Turns the editor's contents into clean HTML, and clean HTML into files (and back).
   Everything here is pure: no storage, no network. */
const Format=(()=>{
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const BLOCK=/^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|SECTION|ARTICLE|TABLE|TBODY|TR|TD|TH)$/;
const MARK={B:'b',STRONG:'b',I:'i',EM:'i',S:'s',STRIKE:'s',DEL:'s'};
const parse=h=>new DOMParser().parseFromString(h,'text/html').body;

/* clean HTML: only p, h2, h3, ul, ol, li, b, i, s, br survive */
function inline(n){
  if(n.nodeType===3)return esc(n.data.replace(/\u00a0/g,' '));
  if(n.nodeType!==1||/^(SCRIPT|STYLE|TEMPLATE)$/.test(n.tagName))return '';
  if(n.tagName==='BR')return '<br>';
  const s=[...n.childNodes].map(inline).join(''),m=MARK[n.tagName];
  return m&&s?`<${m}>${s}</${m}>`:s;
}
const trimBr=s=>s.replace(/(<br>)+$/,'');
function items(list){
  let o='';
  for(const n of list.childNodes){
    if(n.nodeType===3){if(n.data.trim())o+=`<li>${esc(n.data)}</li>`;continue}
    if(n.nodeType!==1)continue;
    if(/^(UL|OL)$/.test(n.tagName)){o+=items(n);continue}
    const sub=[...n.childNodes].filter(c=>/^(UL|OL)$/.test(c.tagName||''));
    const own=[...n.childNodes].filter(c=>!sub.includes(c)).map(inline).join('');
    o+=`<li${n.classList.contains('done')?' class="done"':''}>${trimBr(own)||'<br>'}</li>`+sub.map(items).join('');
  }
  return o;
}
function blocks(el){
  let out='',run='';
  const end=()=>{if(run.replace(/<br>/g,'').trim())out+=`<p>${trimBr(run)}</p>`;run=''};
  for(const n of el.childNodes){
    if(n.nodeType!==1||!BLOCK.test(n.tagName)){run+=inline(n);continue}
    end();
    const t=n.tagName;
    if(t==='UL'||t==='OL'){const i=items(n);if(i)out+=t==='OL'?`<ol>${i}</ol>`:`<ul${n.classList.contains('check')?' class="check"':''}>${i}</ul>`}
    else if([...n.children].some(c=>BLOCK.test(c.tagName)))out+=blocks(n);
    else{const s=trimBr([...n.childNodes].map(inline).join(''));const h=/^H[12]$/.test(t)?'h2':'h3';out+=/^H/.test(t)?(s?`<${h}>${s}</${h}>`:''):`<p>${s||'<br>'}</p>`}
  }
  end();return out;
}
const clean=x=>blocks(typeof x==='string'?parse(x):x);

/* model: [{t:'p'|'h'|'h3'|'li', list, n, done, runs:[{s,b,i,x}]}] */
function model(html){
  const M=[];
  const runs=(n,f,a)=>{for(const c of n.childNodes){if(c.nodeType===3)a.push({...f,s:c.data.replace(/\u00a0/g,' ')});else if(c.tagName==='BR')a.push({...f,s:'\n'});else runs(c,{...f,[{B:'b',I:'i',S:'x'}[c.tagName]]:true},a)}return a};
  for(const n of parse(clean(html)).children){
    if(/^[UO]L$/.test(n.tagName)){const list=n.tagName==='OL'?'ol':n.matches('.check')?'check':'ul';let k=0;for(const l of n.children)M.push({t:'li',list,n:++k,done:l.matches('.done'),runs:runs(l,{},[])})}
    else M.push({t:n.tagName==='H2'?'h':n.tagName==='H3'?'h3':'p',runs:runs(n,{},[])});
  }
  return M;
}
const plain=b=>b.runs.map(r=>r.s).join('');
const text=html=>model(html).map(plain).join(' ').replace(/\s+/g,' ').trim();

function join(M,line){ /* list items sit together; everything else gets a blank line */
  return M.map((b,i)=>(i?(b.t==='li'&&M[i-1].t==='li'&&b.list===M[i-1].list&&!(b.list==='ol'&&b.n===1)?'\n':'\n\n'):'')+line(b)).join('');
}
function toTxt(d){
  const body=join(model(d.html).filter(b=>plain(b).trim()),b=>b.t!=='li'?plain(b):(b.list==='ol'?b.n+'. ':b.list==='check'?(b.done?'[x] ':'[ ] '):'- ')+plain(b));
  return [d.title,body].filter(Boolean).join('\n\n')+'\n';
}
function toMd(d){
  const e=s=>s.replace(/([\\*]|~~)/g,'\\$1');
  const one=r=>{const [,a,m,z]=/^(\s*)([\s\S]*?)(\s*)$/.exec(r.s);if(!m)return r.s;let s=e(m);if(r.x)s=`~~${s}~~`;if(r.i)s=`*${s}*`;if(r.b)s=`**${s}**`;return a+s+z};
  const line=b=>b.runs.map(one).join('').replace(/\n/g,'  \n');
  const safe=s=>s.replace(/^(\s*)(#{1,6}\s|[-+]\s|>)/,'$1\\$2').replace(/^(\s*\d+)([.)]\s)/,'$1\\$2');
  const body=join(model(d.html).filter(b=>plain(b).trim()),b=>b.t==='h'?'## '+line(b):b.t==='h3'?'### '+line(b):b.t==='p'?safe(line(b)):(b.list==='ol'?b.n+'. ':b.list==='check'?(b.done?'- [x] ':'- [ ] '):'- ')+line(b).replace(/\n/g,'\n  '));
  return [d.title&&'# '+d.title,body].filter(Boolean).join('\n\n')+'\n';
}
function fromMd(src,name){
  const span=s=>{const keep=[];s=s.replace(/\\([\\*~#\-+>.)_`[\]])/g,(_,c)=>{keep.push(c);return `\ue000${keep.length-1}\ue001`});
    s=esc(s).replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*(?!\*)/g,'<b>$1</b>').replace(/\*(?=\S)(.+?)(?<=\S)\*/g,'<i>$1</i>').replace(/(^|[^\w])_(?=\S)(.+?)(?<=\S)_(?!\w)/g,'$1<i>$2</i>').replace(/~~(?=\S)(.+?)(?<=\S)~~/g,'<s>$1</s>').replace(/ {2,}\n/g,'<br>').replace(/\n/g,' ');
    return s.replace(/\ue000(\d+)\ue001/g,(_,k)=>esc(keep[k]))};
  let title='',o='',para=[],list=null,li=[];
  const endP=()=>{if(para.length)o+=`<p>${span(para.join('\n'))}</p>`;para=[]};
  const endL=()=>{if(list)o+=`<${list==='ol'?'ol':list==='check'?'ul class="check"':'ul'}>${li.map(x=>`<li${x.done?' class="done"':''}>${span(x.s)||'<br>'}</li>`).join('')}</${list==='ol'?'ol':'ul'}>`;list=null;li=[]};
  const L=src.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n').split('\n');
  if(L[0]==='---'){const z=L.indexOf('---',1);if(z>0)L.splice(0,z+1)}
  let blank=false;
  for(const l of L){
    let m;
    if(!l.trim()){endP();blank=true;continue}
    if(m=/^(#{1,6})\s+(.*?)\s*#*$/.exec(l)){endP();endL();if(m[1]==='#'&&!title&&!o)title=m[2].replace(/\\([\\*~#])/g,'$1');else{const h=m[1].length>2?'h3':'h2';o+=`<${h}>${span(m[2])}</${h}>`}}
    else if(m=/^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(l)){endP();const c=!m[2]&&/^\[([ xX])\]\s*(.*)$/.exec(m[3]),k=m[2]?'ol':c?'check':'ul';if(list!==k||(k==='ol'&&m[2]==='1'&&li.length))endL();list=k;li.push(c?{s:c[2],done:c[1]!==' '}:{s:m[3]})}
    else if(list&&!blank){li[li.length-1].s+='\n'+l.trim()}
    else{endL();para.push(l.replace(/^\s+/,''))}
    blank=false;
  }
  endP();endL();
  return {title:title||name||'',html:clean(o)};
}
/* formatted text copied from another app: keeps headings, lists, bold, italic and strikethrough, drops everything else */
function fromHtml(src){
  const root=parse(src),out=document.implementation.createHTMLDocument('').body;
  const go=(n,to)=>{for(const c of n.childNodes){
    if(c.nodeType===3){to.append(c.data.replace(/[\s\u00a0]+/g,' '));continue}
    if(c.nodeType!==1||/^(SCRIPT|STYLE|TEMPLATE|HEAD|META|TITLE|SVG)$/i.test(c.tagName))continue;
    const t=c.tagName,s=c.style||{},w=s.fontWeight,bold=/^(bold|bolder|[6-9]00)$/.test(w),plain=/^(normal|[1-5]00)$/.test(w);
    if(t==='BR'){to.append(out.ownerDocument.createElement('br'));continue}
    if(/^(B|STRONG)$/.test(t)&&plain){go(c,to);continue} /* Google Docs wraps everything in one of these */
    let e=to;const add=x=>{const k=out.ownerDocument.createElement(x);e.append(k);return e=k};
    if(BLOCK.test(t)||MARK[t])add(t);
    if(t==='UL'&&[...c.children].some(l=>l.querySelector(':scope>input[type=checkbox],:scope>label input[type=checkbox],:scope>p>input[type=checkbox]')||l.hasAttribute('data-checked')))e.className='check';
    if(t==='LI'&&(c.querySelector('input[type=checkbox]')?.hasAttribute('checked')||c.getAttribute('data-checked')==='true'))e.className='done';
    if(!/^H[1-6]$/.test(t)&&!BLOCK.test(t)){if(bold&&!MARK[t])add('b');if(s.fontStyle==='italic'&&!/^(I|EM)$/.test(t))add('i');if(/line-through/.test(s.textDecoration||s.textDecorationLine||''))add('s')}
    go(c,e)}};
  go(root,out);let title='';const f=[...out.querySelectorAll('h1,h2,h3,p,li')].find(x=>x.textContent.trim());
  if(f?.tagName==='H1'){title=f.textContent.replace(/\s+/g,' ').trim();f.remove()}
  /* a paragraph inside a list item is just the item */
  for(const p of out.querySelectorAll('li p,li div'))p.replaceWith(...p.childNodes);
  const html=clean(out).replace(/(<(?:p|h2|h3|li)(?: class="done")?>)(?: |<br>)+/g,'$1').replace(/ +(<\/(?:p|h2|h3|li)>)/g,'$1').replace(/<p><\/p>/g,'');
  return {title,html};
}
const fromTxt=(src,name)=>({title:name||'',html:clean(src.replace(/\r\n?/g,'\n').split(/\n+/).filter(l=>l.trim()).map(l=>`<p>${esc(l)}</p>`).join(''))});
function toHtml(d){
  const body=clean(d.html).replace(/<ul class="check">([\s\S]*?)<\/ul>/g,(_,i)=>`<ul class="check">${i.replace(/<li class="done">/g,'<li>☑ ').replace(/<li>(?!☑)/g,'<li>☐ ')}</ul>`);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.title||'Untitled')}</title><style>body{max-width:36rem;margin:3rem auto;padding:0 1.25rem;font:16px/1.5 -apple-system,system-ui,sans-serif;color:#1f1e1d}h1,h2,h3{font-family:ui-serif,Georgia,serif;font-weight:400;line-height:1.25}h1{font-size:28px}h2{font-size:22px;margin-top:2.25rem}h3{font-size:18px;margin-top:1.5rem}ul.check{list-style:none;padding:0}</style>${d.title?`<h1>${esc(d.title)}</h1>`:''}${body}</html>\n`;
}

/* zip: stored entries, UTF-8 names. Also reads zips that other apps have compressed. */
const T=new Uint32Array(256).map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n});
const crc=b=>{let c=~0;for(const x of b)c=T[(c^x)&255]^(c>>>8);return ~c>>>0};
const utf=s=>new TextEncoder().encode(s);
function zip(files,when=new Date()){
  const dt=[(when.getHours()<<11)|(when.getMinutes()<<5)|(when.getSeconds()>>1),((when.getFullYear()-1980)<<9)|((when.getMonth()+1)<<5)|when.getDate()];
  const out=[],dir=[];let at=0;
  const rec=(sig,f)=>{const v=new DataView(new ArrayBuffer(f.reduce((a,[s])=>a+s,4)));v.setUint32(0,sig,true);let p=4;for(const [s,x] of f){s===2?v.setUint16(p,x,true):v.setUint32(p,x,true);p+=s}return new Uint8Array(v.buffer)};
  for(const [name,data] of files){
    const n=utf(name),b=typeof data==='string'?utf(data):data,c=crc(b),same=[[2,20],[2,0x800],[2,0],[2,dt[0]],[2,dt[1]],[4,c],[4,b.length],[4,b.length],[2,n.length],[2,0]];
    const h=rec(0x04034b50,same);out.push(h,n,b);
    dir.push(rec(0x02014b50,[[2,20],...same,[2,0],[2,0],[2,0],[4,0],[4,at]]),n);at+=h.length+n.length+b.length;
  }
  const size=dir.reduce((a,x)=>a+x.length,0);
  return new Blob([...out,...dir,rec(0x06054b50,[[2,0],[2,0],[2,files.length],[2,files.length],[4,size],[4,at],[2,0]])],{type:'application/zip'});
}
async function unzip(buf){
  const v=new DataView(buf),u=new Uint8Array(buf);let e=buf.byteLength-22;
  while(e>=0&&v.getUint32(e,true)!==0x06054b50)e--;
  if(e<0)throw Error('not a zip');
  const out=[];let p=v.getUint32(e+16,true);
  for(let i=v.getUint16(e+10,true);i>0;i--){
    const way=v.getUint16(p+10,true),len=v.getUint32(p+20,true),n=v.getUint16(p+28,true),h=v.getUint32(p+42,true),name=new TextDecoder().decode(u.subarray(p+46,p+46+n));
    const s=h+30+v.getUint16(h+26,true)+v.getUint16(h+28,true);
    if(!name.endsWith('/')&&!/(^|\/)(__MACOSX|\.)/.test(name)&&(way===0||way===8)){
      let b=u.slice(s,s+len);
      if(way===8)b=new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      out.push([name,new TextDecoder().decode(b)]);
    }
    p+=46+n+v.getUint16(p+30,true)+v.getUint16(p+32,true);
  }
  return out;
}
function toDocx(d){
  const x=s=>esc(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
  const run=r=>`<w:r><w:rPr>${r.b?'<w:b/>':''}${r.i?'<w:i/>':''}${r.x?'<w:strike/>':''}</w:rPr>${r.s.split('\n').map(s=>`<w:t xml:space="preserve">${x(s)}</w:t>`).join('<w:br/>')}</w:r>`;
  const para=(style,extra,runs)=>`<w:p><w:pPr>${style?`<w:pStyle w:val="${style}"/>`:''}${extra}</w:pPr>${runs.map(run).join('')}</w:p>`;
  let nums=1;const body=model(d.html).map(b=>{
    if(b.t==='h')return para('Heading1','',b.runs);
    if(b.t==='h3')return para('Heading2','',b.runs);
    if(b.t==='p')return para('','',b.runs);
    if(b.list==='check')return para('','<w:ind w:left="360" w:hanging="360"/>',[{s:b.done?'☑ ':'☐ '},...b.runs]);
    if(b.list==='ol'&&b.n===1)nums++;
    return para('',`<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${b.list==='ol'?nums:1}"/></w:numPr><w:spacing w:after="60"/>`,b.runs)}).join('');
  const W='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',H='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',P='http://schemas.openxmlformats.org/',O='application/vnd.openxmlformats-officedocument.wordprocessingml.';
  const lvl=(id,f,t)=>`<w:abstractNum w:abstractNumId="${id}"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${f}"/><w:lvlText w:val="${t}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="480" w:hanging="300"/></w:pPr></w:lvl></w:abstractNum>`;
  const style=(id,name,sz,b,a)=>`<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="${b}" w:after="${a}"/>${id==='Heading1'?'<w:outlineLvl w:val="0"/>':id==='Heading2'?'<w:outlineLvl w:val="1"/>':''}</w:pPr><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="${sz}"/></w:rPr></w:style>`;
  return new Blob([zip([
    ['[Content_Types].xml',`${H}<Types xmlns="${P}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${O}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${O}styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${O}numbering+xml"/></Types>`],
    ['_rels/.rels',`${H}<Relationships xmlns="${P}package/2006/relationships"><Relationship Id="r1" Type="${P}officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels',`${H}<Relationships xmlns="${P}package/2006/relationships"><Relationship Id="r1" Type="${P}officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="r2" Type="${P}officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>`],
    ['word/styles.xml',`${H}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="23"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${style('Title','Title',48,0,200)}${style('Heading1','heading 1',34,400,120)}${style('Heading2','heading 2',28,300,100)}</w:styles>`],
    ['word/numbering.xml',`${H}<w:numbering ${W}>${lvl(0,'bullet','•')}${lvl(1,'decimal','%1.')}<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${Array.from({length:nums-1},(_,i)=>`<w:num w:numId="${i+2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`],
    ['word/document.xml',`${H}<w:document ${W}><w:body>${d.title?para('Title','',[{s:d.title}]):''}${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`]
  ])],{type:O+'document'});
}
/* ---------- comparing and combining ----------
   A piece becomes a flat run of lines, one per paragraph, heading or list item: "kind|inner html".
   Kinds: p, h, g (smaller heading), u (bullets), o (numbers), c (checklist). ^ starts a new list right after one of the same kind, * is ticked. */
function split(html){
  const out=[];let prev='';
  for(const n of parse(clean(html)).children){
    const k=n.tagName==='H2'?'h':n.tagName==='H3'?'g':n.tagName==='P'?'p':n.tagName==='OL'?'o':n.matches('.check')?'c':'u';
    if(/[uoc]/.test(k))[...n.children].forEach((l,i)=>out.push(`${k}${!i&&prev===k?'^':''}${l.matches('.done')?'*':''}|${l.innerHTML}`));
    else out.push(`${k}|${n.innerHTML}`);
    prev=k;
  }
  return out;
}
const pre=l=>l.slice(0,l.indexOf('|')),inner=l=>l.slice(l.indexOf('|')+1);
function glue(lines,cls=()=>''){
  let o='',end='',was='';
  for(const [i,l] of lines.entries()){
    const p=pre(l),k=p[0],c=[p.includes('*')&&'done',cls(i)].filter(Boolean).join(' '),a=c?` class="${c}"`:'';
    if(k!==was||p.includes('^')){o+=end;end='';if(/[uoc]/.test(k)){o+=k==='o'?'<ol>':k==='c'?'<ul class="check">':'<ul>';end=k==='o'?'</ol>':'</ul>'}}
    const t=k==='h'?'h2':k==='g'?'h3':k==='p'?'p':'li';o+=`<${t}${a}>${inner(l)}</${t}>`;was=k;
  }
  return o+end;
}
/* longest run of matching entries, as [index in a, index in b] */
function align(a,b){
  let s=0,x=a.length,y=b.length;const head=[],tail=[];
  while(s<x&&s<y&&a[s]===b[s])head.push([s,s++]);
  while(x>s&&y>s&&a[x-1]===b[y-1])tail.unshift([--x,--y]);
  const n=x-s,m=y-s;if(!n||!m||n*m>4e6)return [...head,...tail];
  const w=m+1,t=new Uint32Array((n+1)*w);
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)t[i*w+j]=a[s+i]===b[s+j]?t[(i+1)*w+j+1]+1:Math.max(t[(i+1)*w+j],t[i*w+j+1]);
  for(let i=0,j=0;i<n&&j<m;)a[s+i]===b[s+j]?head.push([s+i++,s+j++]):t[(i+1)*w+j]>=t[i*w+j+1]?i++:j++;
  return [...head,...tail];
}
/* words, each carrying its own bold/italic/strike as a leading digit */
const words=h=>{const out=[];const go=(n,f)=>{for(const c of n.childNodes)if(c.nodeType===3)for(const w of c.data.match(/\n|[^\S\n]+|[\p{L}\p{N}'’]+|[^\s\p{L}\p{N}]/gu)||[])out.push(f+w);else if(c.tagName==='BR')out.push('0\n');else go(c,f|({B:1,I:2,S:4}[c.tagName]||0))};go(parse(h),0);return out};
function unwords(ws){
  let o='';for(let i=0;i<ws.length;){const f=+ws[i][0];let s='';while(i<ws.length&&(+ws[i][0]===f)&&ws[i]!=='0\n')s+=ws[i++].slice(1);
    if(!s){o+='<br>';i++;continue}s=esc(s).replace(/\n/g,'<br>');if(f&4)s=`<s>${s}</s>`;if(f&2)s=`<i>${s}</i>`;if(f&1)s=`<b>${s}</b>`;o+=s}
  return o;
}
/* what one side made of each original entry, and what it added after it */
function edits(base,x){
  const out=[],ins=new Map();let i=0,j=0;
  for(const [p,q] of [...align(base,x),[base.length,x.length]]){
    const old=p-i,now=q-j,m=Math.min(old,now);
    for(let k=0;k<old;k++)out[i+k]=k<m?x[j+k]:null;
    if(now>old)ins.set(p-1,x.slice(j+m,q));
    if(p<base.length)out[p]=base[p];
    i=p+1;j=q+1;
  }
  return {out,ins};
}
function three(base,a,b,both){
  const A=edits(base,a),B=edits(base,b),o=[];
  for(let i=-1;i<base.length;i++){
    if(i>=0){const x=A.out[i],y=B.out[i],z=base[i];o.push(...(x===z?[y]:y===z||x===y?[x]:x===null?[y]:y===null?[x]:both(z,x,y)).filter(v=>v!==null))}
    const p=A.ins.get(i)||[],q=B.ins.get(i)||[];o.push(...p,...(p.join('\u0000')===q.join('\u0000')?[]:q));
  }
  return o;
}
/* the same line changed on both sides: combine word by word, and if the same words changed, keep both lines */
function mergeHtml(base,a,b){
  let clash=false;
  const o=three(split(base),split(a),split(b),(z,x,y)=>{
    let hit=false;const w=three(words(inner(z)),words(inner(x)),words(inner(y)),(_,m,n)=>{hit=true;return [m,n]});
    if(hit){clash=true;return [x,y]}
    return [`${pre(x)===pre(z)?pre(y):pre(x)}|${unwords(w)}`]});
  return {html:clean(glue(o)),clash};
}
function mergeDoc(l,r,b){
  const deleted=l.deleted&&r.deleted?Math.max(l.deleted,r.deleted):0,created=Math.min(l.created,r.created),changed=Math.max(l.changed,r.changed);
  const [n,old]=l.changed>=r.changed?[l,r]:[r,l],same=l.title===r.title&&l.html===r.html;
  if(!b||same)return {doc:{id:l.id,title:n.title,html:n.html,created,changed,deleted},lost:same?null:old,clash:false};
  const m=mergeHtml(b.html,r.html,l.html);
  return {doc:{id:l.id,title:l.title===b.title?r.title:r.title===b.title?l.title:n.title,html:m.html,created,changed,deleted},lost:null,clash:m.clash};
}
/* marks what changed from one version to the next */
function diff(from,to){
  const A=split(from),B=split(to),lines=[],cls=[];let added=0,removed=0,format=0;
  const isWord=w=>/[\p{L}\p{N}]/u.test(w.slice(1)),n=ws=>ws.filter(isWord).length,push=(l,c='')=>{lines.push(l);cls.push(c)};
  const wrap=(t,ws)=>ws.length?`<${t}>${unwords(ws)}</${t}>`:'';
  const gone=l=>{const w=words(inner(l));removed+=n(w);if(w.some(x=>x.slice(1).trim()))push(`${pre(l)}|${wrap('del',w)}`)};
  const made=l=>{const w=words(inner(l));added+=n(w);push(`${pre(l)}|${wrap('ins',w)||'<br>'}`)};
  const like=(x,y)=>{const p=words(inner(x)).filter(isWord),q=words(inner(y)).filter(isWord);return !p.length||!q.length?x===y:2*align(p,q).length/(p.length+q.length)};
  const change=(x,y)=>{const p=words(inner(x)),q=words(inner(y));let o='',i=0,j=0,run=[];const flush=()=>{o+=unwords(run);run=[]};
    /* a lone space between two changed words reads better as part of the change */
    const pairs=align(p,q).filter(([a,b],k,all)=>p[a].slice(1).trim()||(k&&all[k-1][0]===a-1&&all[k-1][1]===b-1)||(all[k+1]&&all[k+1][0]===a+1&&all[k+1][1]===b+1));
    for(const [a,b] of [...pairs,[p.length,q.length]]){if(a>i||b>j){flush();o+=wrap('del',p.slice(i,a))+wrap('ins',q.slice(j,b));removed+=n(p.slice(i,a));added+=n(q.slice(j,b))}if(a<p.length)run.push(p[a]);i=a+1;j=b+1}
    flush();const f=pre(x).replace('^','')!==pre(y).replace('^','');if(f)format++;push(`${pre(y)}|${o||'<br>'}`,f?'fmt':'')};
  let i=0,j=0;
  for(const [p,q] of [...align(A,B),[A.length,B.length]]){
    for(;j<q;j++){while(i<p&&!B.slice(j,q).some(y=>like(A[i],y)>=.4))gone(A[i++]);let k=i;while(k<p&&like(A[k],B[j])<.4)k++;if(k<p){while(i<k)gone(A[i++]);change(A[i++],B[j])}else made(B[j])}
    while(i<p)gone(A[i++]);
    if(p<A.length)push(B[q]);
    i=p+1;j=q+1;
  }
  return {html:glue(lines,i=>cls[i]),added,removed,format};
}
const fileName=d=>((d.title||text(d.html).split(' ').slice(0,6).join(' ')).replace(/[\u0000-\u001f\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').replace(/^[. ]+|[. ]+$/g,'').slice(0,60).trim())||'Untitled';
return {esc,clean,text,toTxt,toMd,fromMd,fromTxt,fromHtml,toHtml,toDocx,zip,unzip,fileName,split,glue,mergeHtml,mergeDoc,diff};
})();
