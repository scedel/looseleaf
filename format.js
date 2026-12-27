'use strict';
/* Turns the editor's contents into clean HTML, and clean HTML into files (and back).
   Everything here is pure: no storage, no network. */
const Format=(()=>{
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const BLOCK=/^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|SECTION|ARTICLE|TABLE|TBODY|TR|TD|TH)$/;
const MARK={B:'b',STRONG:'b',I:'i',EM:'i',S:'s',STRIKE:'s',DEL:'s'};
const parse=h=>new DOMParser().parseFromString(h,'text/html').body;

/* clean HTML: only p, h2, ul, ol, li, b, i, s, br survive */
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
    else{const s=trimBr([...n.childNodes].map(inline).join(''));out+=/^H/.test(t)?(s?`<h2>${s}</h2>`:''):`<p>${s||'<br>'}</p>`}
  }
  end();return out;
}
const clean=x=>blocks(typeof x==='string'?parse(x):x);

/* model: [{t:'p'|'h'|'li', list, n, done, runs:[{s,b,i,x}]}] */
function model(html){
  const M=[];
  const runs=(n,f,a)=>{for(const c of n.childNodes){if(c.nodeType===3)a.push({...f,s:c.data.replace(/\u00a0/g,' ')});else if(c.tagName==='BR')a.push({...f,s:'\n'});else runs(c,{...f,[{B:'b',I:'i',S:'x'}[c.tagName]]:true},a)}return a};
  for(const n of parse(clean(html)).children){
    if(/^[UO]L$/.test(n.tagName)){const list=n.tagName==='OL'?'ol':n.matches('.check')?'check':'ul';let k=0;for(const l of n.children)M.push({t:'li',list,n:++k,done:l.matches('.done'),runs:runs(l,{},[])})}
    else M.push({t:n.tagName==='H2'?'h':'p',runs:runs(n,{},[])});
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
  const body=join(model(d.html).filter(b=>plain(b).trim()),b=>b.t==='h'?'## '+line(b):b.t==='p'?safe(line(b)):(b.list==='ol'?b.n+'. ':b.list==='check'?(b.done?'- [x] ':'- [ ] '):'- ')+line(b).replace(/\n/g,'\n  '));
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
    if(m=/^(#{1,6})\s+(.*?)\s*#*$/.exec(l)){endP();endL();if(m[1]==='#'&&!title&&!o)title=m[2].replace(/\\([\\*~#])/g,'$1');else o+=`<h2>${span(m[2])}</h2>`}
    else if(m=/^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(l)){endP();const c=!m[2]&&/^\[([ xX])\]\s*(.*)$/.exec(m[3]),k=m[2]?'ol':c?'check':'ul';if(list!==k||(k==='ol'&&m[2]==='1'&&li.length))endL();list=k;li.push(c?{s:c[2],done:c[1]!==' '}:{s:m[3]})}
    else if(list&&!blank){li[li.length-1].s+='\n'+l.trim()}
    else{endL();para.push(l.replace(/^\s+/,''))}
    blank=false;
  }
  endP();endL();
  return {title:title||name||'',html:clean(o)};
}
const fromTxt=(src,name)=>({title:name||'',html:clean(src.replace(/\r\n?/g,'\n').split(/\n+/).filter(l=>l.trim()).map(l=>`<p>${esc(l)}</p>`).join(''))});
function toHtml(d){
  const body=clean(d.html).replace(/<ul class="check">([\s\S]*?)<\/ul>/g,(_,i)=>`<ul class="check">${i.replace(/<li class="done">/g,'<li>☑ ').replace(/<li>(?!☑)/g,'<li>☐ ')}</ul>`);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.title||'Untitled')}</title><style>body{max-width:36rem;margin:3rem auto;padding:0 1.25rem;font:16px/1.5 -apple-system,system-ui,sans-serif;color:#1f1e1d}h1,h2{font-family:ui-serif,Georgia,serif;font-weight:400;line-height:1.25}h1{font-size:28px}h2{font-size:22px;margin-top:2.25rem}ul.check{list-style:none;padding:0}</style>${d.title?`<h1>${esc(d.title)}</h1>`:''}${body}</html>\n`;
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
    if(b.t==='p')return para('','',b.runs);
    if(b.list==='check')return para('','<w:ind w:left="360" w:hanging="360"/>',[{s:b.done?'☑ ':'☐ '},...b.runs]);
    if(b.list==='ol'&&b.n===1)nums++;
    return para('',`<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${b.list==='ol'?nums:1}"/></w:numPr><w:spacing w:after="60"/>`,b.runs)}).join('');
  const W='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',H='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',P='http://schemas.openxmlformats.org/',O='application/vnd.openxmlformats-officedocument.wordprocessingml.';
  const lvl=(id,f,t)=>`<w:abstractNum w:abstractNumId="${id}"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${f}"/><w:lvlText w:val="${t}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="480" w:hanging="300"/></w:pPr></w:lvl></w:abstractNum>`;
  const style=(id,name,sz,b,a)=>`<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="${b}" w:after="${a}"/>${id==='Heading1'?'<w:outlineLvl w:val="0"/>':''}</w:pPr><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="${sz}"/></w:rPr></w:style>`;
  return new Blob([zip([
    ['[Content_Types].xml',`${H}<Types xmlns="${P}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${O}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${O}styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${O}numbering+xml"/></Types>`],
    ['_rels/.rels',`${H}<Relationships xmlns="${P}package/2006/relationships"><Relationship Id="r1" Type="${P}officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels',`${H}<Relationships xmlns="${P}package/2006/relationships"><Relationship Id="r1" Type="${P}officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="r2" Type="${P}officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>`],
    ['word/styles.xml',`${H}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="23"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${style('Title','Title',48,0,200)}${style('Heading1','heading 1',34,400,120)}</w:styles>`],
    ['word/numbering.xml',`${H}<w:numbering ${W}>${lvl(0,'bullet','•')}${lvl(1,'decimal','%1.')}<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${Array.from({length:nums-1},(_,i)=>`<w:num w:numId="${i+2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`],
    ['word/document.xml',`${H}<w:document ${W}><w:body>${d.title?para('Title','',[{s:d.title}]):''}${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`]
  ])],{type:O+'document'});
}
const fileName=d=>((d.title||text(d.html).split(' ').slice(0,6).join(' ')).replace(/[\u0000-\u001f\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').replace(/^[. ]+|[. ]+$/g,'').slice(0,60).trim())||'Untitled';
return {esc,clean,text,toTxt,toMd,fromMd,fromTxt,toHtml,toDocx,zip,unzip,fileName};
})();
