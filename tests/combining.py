"""Combining edits, marking changes, Markdown and pasted text, including thousands of random cases."""
import os,sys,pathlib
ROOT=str(pathlib.Path(__file__).resolve().parents[1]);sys.path.insert(0,ROOT+'/tests');OUT=ROOT+'/tests/out';os.makedirs(OUT,exist_ok=True);os.chdir(OUT)
from playwright.sync_api import sync_playwright
J=r"""()=>{const F=Format,out=[];const t=(n,got,want)=>out.push([JSON.stringify(got)===JSON.stringify(want)?'PASS':'FAIL',n,got===want?'':JSON.stringify(got)+' WANT '+JSON.stringify(want)]);
const M=(b,x,y)=>{const m=F.mergeHtml(b,x,y);return m.html+(m.clash?' !':'')};
const P=(...a)=>a.map(x=>`<p>${x}</p>`).join('');
for(const h of ['<p>a</p><h2>b &amp; "c"</h2><ul><li>x</li></ul><ul class="check"><li class="done">y</li><li>z</li></ul>','<ol><li>a</li></ol><ol><li>b</li></ol><p><br></p><p>l1<br>l2 <b>k<i>j</i></b></p>'])t('split/glue',F.clean(F.glue(F.split(h))),F.clean(h));
t('add both ends',M(P('m'),P('a','m'),P('m','z')),P('a','m','z'));
t('two paras',M(P('one','two','three'),P('one!','two','three'),P('one','two','three?')),P('one!','two','three?'));
t('same para, different words',M(P('the cat sat on the mat'),P('the black cat sat on the mat'),P('the cat sat on the rug')),P('the black cat sat on the rug'));
t('same word clash keeps both',M(P('the cat sat'),P('the dog sat'),P('the fox sat')),P('the dog sat','the fox sat')+' !');
t('checklist ticks',M('<ul class="check"><li>milk</li><li>eggs</li></ul>','<ul class="check"><li class="done">milk</li><li>eggs</li><li>bread</li></ul>','<ul class="check"><li>milk</li><li class="done">eggs</li></ul>'),'<ul class="check"><li class="done">milk</li><li class="done">eggs</li><li>bread</li></ul>');
t('delete vs edit keeps edit',M(P('a b c','x'),P('x'),P('a b c d','x')),P('a b c d','x'));
t('delete vs untouched',M(P('a','b'),P('b'),P('a','b')),P('b'));
t('both append same',M(P('a'),P('a','n'),P('a','n')),P('a','n'));
t('bold survives',M(P('a <b>b</b> c'),P('a <b>b</b> c d'),P('z a <b>b</b> c')),P('z a <b>b</b> c d'));
t('para to heading + edit',M(P('plan now'),'<h2>plan now</h2>',P('plan it now')),'<h2>plan it now</h2>');
t('from blank both',M('',P('phone'),P('mac')),P('phone','mac'));
t('h3 survives',F.clean(F.glue(F.split('<h2>a</h2><h3>b</h3><p>c</p>'))),'<h2>a</h2><h3>b</h3><p>c</p>');
t('h3 markdown',F.fromMd(F.toMd({title:'T',html:'<h2>a</h2><h3>b</h3><p>c</p>'})).html,'<h2>a</h2><h3>b</h3><p>c</p>');
t('h3 merge',M('<h3>a b</h3>','<h3>a b c</h3>','<h3>z a b</h3>'),'<h3>z a b c</h3>');
const H=x=>{const r=F.fromHtml(x);return (r.title?r.title+' # ':'')+r.html};
t('google docs',H('<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal"><h1 dir="ltr"><span style="font-weight:400">My title</span></h1><p dir="ltr"><span style="font-weight:400">Plain </span><span style="font-weight:700">bold</span><span style="font-style:italic"> slant</span></p><br><ul><li><p><span>one</span></p></li><li><p><span>two</span></p></li></ul></b>'),'My title # <p>Plain <b>bold</b><i> slant</i></p><ul><li>one</li><li>two</li></ul>');
t('messy web page',H('<div>\n  <p>\n   Hello <a href="javascript:x">link</a>\n  </p>\n  <script>bad()</scr'+'ipt><img src=x onerror=alert(1)><h4>Small</h4></div>'),'<p>Hello link</p><h3>Small</h3>');
t('checkboxes',H('<ul><li><input type="checkbox" checked> a</li><li><input type="checkbox"> b</li></ul>'),'<ul class="check"><li class="done">a</li><li>b</li></ul>');
t('one bold word',H('<span>some <strong>bold</strong> words</span>'),'<p>some <b>bold</b> words</p>');
t('empty',M('','',''),'');
// random: nothing typed on either side is ever lost
let bad=0,seed=7;const R=n=>(seed=(seed*1103515245+12345)&0x7fffffff)%n;
for(let k=0;k<3000;k++){const base=Array.from({length:1+R(6)},(_,i)=>Array.from({length:1+R(6)},()=>'abcdefgh'[R(8)]).join(' '));let u=0;const side=s=>{const x=base.slice(),nw=[];for(let e=0;e<1+R(4);e++){const i=R(x.length+1),w=s+(u++);nw.push(w);if(R(2)||i===x.length)x.splice(i,0,w);else{const q=x[i].split(' ');q.splice(R(q.length+1),0,w);x[i]=q.join(' ')}}return [x,nw]};
 const [a,na]=side('A'),[b,nb]=side('B'),m=F.text(F.mergeHtml(P(...base),P(...a),P(...b)).html).split(/\s+/);if([...na,...nb].some(w=>!m.some(v=>v.includes(w)))){bad++;if(bad<3)out.push(['FAIL','lost',JSON.stringify([base,a,b,m])])}
 const s=F.mergeHtml(P(...base),P(...a),P(...base)).html;if(s!==F.clean(P(...a)))bad++}
t('3000 random merges lose nothing',bad,0);
const D=(a,b)=>{const d=F.diff(a,b);return [d.html,d.added,d.removed,d.format].join(' ')};
out.push(['SHOW','',D(P('the cat sat on the mat','gone line here'),P('the black cat sat on a mat','brand new words'))]);
out.push(['SHOW','',D('<ul class="check"><li>milk</li><li>eggs</li></ul>','<ul class="check"><li class="done">milk</li><li>eggs</li><li>tea</li></ul>')]);
out.push(['SHOW','',D(P('a &lt;b&gt; c'),'<h2>a &lt;b&gt; <b>c</b></h2>')]);
// diff is faithful: dropping ins gives the old words, dropping del gives the new
let bd=0;const strip=(h,t)=>{const b=new DOMParser().parseFromString(h,'text/html').body;b.querySelectorAll(t).forEach(x=>x.remove());return [...b.querySelectorAll('p')].map(p=>p.textContent).filter(Boolean).join('|')};
for(let k=0;k<2000;k++){const g=()=>Array.from({length:1+R(6)},()=>Array.from({length:1+R(6)},()=>'abcdefghijkl'[R(12)]).join(' ')),a=g(),b=R(3)?a.slice():g();if(R(2))b.splice(R(b.length+1),0,'new line x');if(b.length&&R(2))b[R(b.length)]+=' tail';const h=F.diff(P(...a),P(...b)).html;if(strip(h,'del')!==b.join('|')||strip(h,'ins')!==a.join('|'))bd++}
t('2000 random diffs faithful',bd,0);
const big=Array.from({length:1500},(_,i)=>'para '+i+' lorem ipsum dolor sit amet');const big2=big.slice();big2[700]+=' x';big2.splice(20,3);const t0=performance.now();F.diff(P(...big),P(...big2));F.mergeHtml(P(...big),P(...big2),P(...big,'z'));out.push(['SHOW','1500 paras ms',Math.round(performance.now()-t0)]);
return out}"""
bad=0
with sync_playwright() as p:
  for e in('webkit','chromium'):
    b=getattr(p,e).launch();g=b.new_page();g.set_content('<p>');g.add_script_tag(content=open(ROOT+'/format.js').read().replace("const Format=","window.Format=",1));print(e)
    for r in g.evaluate(J):print(' ',*r);bad+=r[0]=='FAIL'
    b.close()
sys.exit(1 if bad else 0)
