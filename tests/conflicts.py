"""60 conflicting edits on two devices, wiping one device now and then. Prints a trace if a word goes missing."""
import os,sys,pathlib
ROOT=str(pathlib.Path(__file__).resolve().parents[1]);sys.path.insert(0,ROOT+'/tests');OUT=ROOT+'/tests/out';os.makedirs(OUT,exist_ok=True);os.chdir(OUT)
import subprocess,sys,time,json,random,shutil,os,re
from playwright.sync_api import sync_playwright
from fake_github import Hub
eng=sys.argv[1];PORT=8280 if eng=='webkit' else 8251;U=f'http://localhost:{PORT}/';W=f'/tmp/site-{eng}-{PORT}'
def deploy(new):
    shutil.rmtree(W,ignore_errors=True);os.makedirs(W)
    if new:
        for f in os.listdir(ROOT):
            if os.path.isfile(ROOT+'/'+f):shutil.copy(ROOT+'/'+f,W)
        shutil.copytree(ROOT+'/fonts',W+'/fonts',dirs_exist_ok=True)
        t=open(W+'/sync.js').read();t=t.replace('IDLE=4000,GAP=25000,POLL=20000','IDLE=250,GAP=500,POLL=500');t=t.replace('https://api.github.com',f'http://localhost:{PORT+50}');t=t.replace("await app.mark([{path:'*head',sha:head},{path:'*sent',gone:true},...files]);","await app.mark([{path:'*head',sha:head},{path:'*sent',gone:true},...files]);TR('pushed '+part.map(f=>f.path[0]+tail(f.text)));").replace("if(landed.length){","if(landed.length){TR('landed');").replace("const news=","TR('pull '+head.slice(0,5)+' had '+(had||'').slice(0,5));const news=");t=t.replace("  let r;\n","  let r;TR('call '+method+' '+path.slice(35,60));\n",1).replace("catch{throw fail('offline','No connection to GitHub')}","catch(e){TR('neterr '+e.name);throw fail('offline','No connection to GitHub')}").replace("const mine=send;","const mine=send;TR('run '+mine);").replace("catch(e){want=want||mine;","catch(e){TR('ERR '+e.kind+' '+e.message);want=want||mine;").replace("l=>l?go()","l=>l?go():TR('NOLOCK')&&0?0");open(W+'/sync.js','w').write("const TRACE=[],TR=s=>TRACE.push((performance.now()|0)+' '+s),tail=x=>(x||'').match(/(\\w+\\d+x)<\\/p>(?![\\s\\S]*<\\/p>)/)?.[1];\n"+t);a=open(W+'/app.js').read();a=a.replace("if(a===z||z===o)out=null;","TR('take L='+tail(a)+' R='+tail(z)+' B='+tail(o)+' dirty='+dirty+' open='+(cur?.id===r.id));if(a===z||z===o)out=null;").replace("  dirty=false;const c=cur;","  dirty=false;const c=cur;TR('write '+tail(c.html));").replace("  place(d)}).catch","  TR('tabs '+tail(d.html)+' cur='+tail(cur?.html));place(d)}).catch");a=a.replace('r.onupgradeneeded=()=>{','r.onupgradeneeded=()=>{TR("DATABASE CREATED EMPTY");').replace('db.onclose=()=>dbp=null','db.onclose=()=>{TR("DB CLOSED");dbp=null}');open(W+'/app.js','w').write(a);h=open(W+'/index.html').read().replace('https://api.github.com',f'http://localhost:{PORT+50}');open(W+'/index.html','w').write(h)
    else:subprocess.run(f'git -C {ROOT} archive origin/main | tar x -C {W}',shell=True,check=True)
bad=0
def ok(n,c,x=''):
    global bad
    if not c:bad+=1
    print('PASS' if c else 'FAIL',n,'' if c else str(x)[:900],flush=True)
deploy(False);srv=subprocess.Popen(['python3','-I','-c',f"import http.server,functools as f;H=type('H',(http.server.SimpleHTTPRequestHandler,),{{'end_headers':lambda s:(s.send_header('Cache-Control','no-store'),http.server.SimpleHTTPRequestHandler.end_headers(s))[1],'log_message':lambda *a:None}});http.server.ThreadingHTTPServer(('',{PORT}),f.partial(H,directory='{W}')).serve_forever()"]);time.sleep(1)
errs=[]
with sync_playwright() as p:
    B=getattr(p,eng).launch();hub=Hub();hub.serve(PORT+50)
    def device(w,name,sw='block'):
        ua={'iPhone':None}.get(name)
        c=getattr(p,eng).launch_persistent_context(f'/tmp/pp{time.time()}',accept_downloads=True,viewport={'width':w,'height':780},service_workers=sw);g=c.new_page();g.set_default_timeout(5000)
        g.on('pageerror',lambda e:errs.append(name+': '+str(e)));g.on('console',lambda m:errs.append(name+': '+m.text) if m.type in('error','warning') and 'Failed to load' not in m.text and 'ERR_' not in m.text and 'inline style' not in m.text and 'due to access control' not in m.text else None);return g
    body=lambda g:g.evaluate("Format.clean(document.querySelector('#page .body').innerHTML)")
    txt=lambda g:g.evaluate("Format.text(document.querySelector('#page .body').innerHTML)")
    def until(f,t=8):
        e=time.time()+t
        while time.time()<e:
            try:
                if f():return True
            except Exception:pass
            ph.wait_for_timeout(60)
        return False
    def connect(g,key='good'):
        g.click('#menu');g.click('#mSync');g.fill('#sKey',key);g.click('#sGo');g.wait_for_timeout(900)
    deploy(True)
    ph=device(402,'phone');ph.goto(U);ph.wait_for_timeout(300);connect(ph);ph.click('#dSync .x');mac=device(1280,'mac');mac.goto(U);mac.wait_for_timeout(300);connect(mac);mac.click('#dSync .x')
    ph.click('#new');ph.keyboard.type('T');ph.keyboard.press('Enter');ph.keyboard.type('one two three');until(lambda:mac.locator('#rows .row').count()==1);mac.locator('#rows .row').first.click();until(lambda:'three' in txt(mac))
    seen={}
    for k in range(60):
        ph.wait_for_timeout(1000);ph0=txt(ph)
        if k%8==7:
            random.choice((ph,mac)).evaluate("()=>new Promise(ok=>{const r=indexedDB.deleteDatabase('looseleaf');r.onsuccess=r.onerror=()=>ok()})");print('wiped',k,flush=True)
        hub.down=True
        for g,w in((ph,f'red{k}x'),(mac,f'blue{k}x')):
            g.click('#page .body p:last-child');g.keyboard.press('End');[g.keyboard.press('Backspace') for _ in range(7)];g.evaluate("w=>TR('typing '+w)",w);g.keyboard.type(w);g.wait_for_timeout(random.choice((50,250,320,500)))
        for g,nm in((ph,'ph'),(mac,'mac')):
            c=g.evaluate("TRACE.filter(x=>/EMPTY|CLOSED/.test(x)).join(' ; ')")
            if c!=seen.get(nm):print(k,nm,c,flush=True);seen[nm]=c
        b1,b2=body(ph),body(mac);hub.down=False
        if not until(lambda:txt(ph)==txt(mac) and f'red{k}x' in txt(ph) and f'blue{k}x' in txt(ph),8):
            print('LATER',k,until(lambda:txt(ph)==txt(mac) and f'red{k}x' in txt(ph) and f'blue{k}x' in txt(ph),40),flush=True);print('LOST',k,'\n PH',*ph.evaluate('TRACE.slice(-40)'),'\n MAC',*mac.evaluate('TRACE.slice(-40)'),sep='\n   ');print('\n start',ph0,'\n ph',b1,'\n mac',b2,'\n end',body(ph),'\n',body(mac));print(ph.evaluate("()=>new Promise(ok=>{const r=indexedDB.open('looseleaf',2);r.onsuccess=()=>r.result.transaction('vers').objectStore('vers').getAll().onsuccess=e=>ok(e.target.result.sort((a,b)=>a.at-b.at).slice(-5).map(v=>[v.kind,v.dev,v.html.slice(-90)].join(' ')).join('\\n'))})"));bad+=1
            if bad>1:break
    print('errors',errs[:6]);B.close()
srv.kill();print('FAILS',bad)
sys.exit(1 if bad else 0)
