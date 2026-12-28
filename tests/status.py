"""The words Synced and Saved. GitHub answers reads but refuses saves, and the app must say so."""
import os,sys,pathlib
ROOT=str(pathlib.Path(__file__).resolve().parents[1]);sys.path.insert(0,ROOT+'/tests');OUT=ROOT+'/tests/out';os.makedirs(OUT,exist_ok=True);os.chdir(OUT)
import subprocess,sys,time,json,random,shutil,os,re
from playwright.sync_api import sync_playwright
from fake_github import Hub
eng=sys.argv[1];PORT=8350 if eng=='webkit' else 8351;U=f'http://localhost:{PORT}/';W=f'/tmp/site-{eng}-{PORT}'
def deploy(new):
    shutil.rmtree(W,ignore_errors=True);os.makedirs(W)
    if new:
        for f in os.listdir(ROOT):
            if os.path.isfile(ROOT+'/'+f):shutil.copy(ROOT+'/'+f,W)
        shutil.copytree(ROOT+'/fonts',W+'/fonts',dirs_exist_ok=True)
        t=open(W+'/sync.js').read();t=t.replace('IDLE=4000,GAP=25000,POLL=20000','IDLE=250,GAP=500,POLL=500');t=t.replace('https://api.github.com',f'http://localhost:{PORT+50}');open(W+'/sync.js','w').write(t);h=open(W+'/index.html').read().replace('https://api.github.com',f'http://localhost:{PORT+50}');open(W+'/index.html','w').write(h)
    else:subprocess.run(f'git -C {ROOT} archive c50e608 | tar x -C {W}',shell=True,check=True)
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
        c=B.new_context(accept_downloads=True,viewport={'width':w,'height':780},service_workers=sw);g=c.new_page();g.set_default_timeout(5000)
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
    deploy(True);ph=device(402,'phone','allow');ph.goto(U);ph.wait_for_timeout(1500);connect(ph);ph.click('#dSync .x');until(lambda:'Synced' in ph.inner_text('#status'))
    def there(w):return any(w in t for t in hub.files().values())
    def watch(word,secs):
        """Every status shown while GitHub does not have the word."""
        seen=[];e=time.time()+secs
        while time.time()<e:
            has=there(word);t=(ph.inner_text('#saved') if ph.locator('#edit').is_visible() else ph.inner_text('#status'))
            if not has and not there(word) and (not seen or seen[-1]!=t):seen.append(t)
            ph.wait_for_timeout(25)
        return seen
    lie=lambda seen:[t for t in seen if t.startswith('Synced')]
    ph.click('#new');ph.keyboard.type('First');ph.keyboard.press('Enter');hub.refuse=True;ph.keyboard.type('alpha1')
    a=watch('alpha1',4);print('    editor, saves refused:',a);ok('editor never says Synced',not lie(a),a);ok('editor says it is not synced','Saved, not synced' in a,a)
    ph.click('#back');b=watch('alpha1',5);print('    list, saves refused:',b);ok('list never says Synced',not lie(b),b);ok('list says what is wrong',any('trouble' in t or 'not sent' in t.lower() or 'waiting' in t.lower() for t in b),b)
    ph.reload();c=watch('alpha1',5);print('    after reopening:',c);ok('reopened app never says Synced',not lie(c),c)
    hub.refuse=False;ok('recovers by itself',until(lambda:there('alpha1') and 'Synced' in ph.inner_text('#status'),15),ph.inner_text('#status'))
    ph.locator('#rows .row').first.click();ph.click('#page .body');ph.keyboard.press('End');ph.keyboard.type(' beta2');ph.click('#back');d=watch('beta2',3);print('    normal save, before GitHub has it:',d);ok('no early Synced on the list',not lie(d),d);ok('then Synced',until(lambda:there('beta2') and 'Synced' in ph.inner_text('#status')));n=hub.posts;ph.wait_for_timeout(2500);ok('stays Synced and quiet','Synced' in ph.inner_text('#status') and hub.posts==n,(ph.inner_text('#status'),hub.posts-n))
    ph.locator('#rows .row').first.click();ph.wait_for_timeout(300);ok('editor says Synced once it is',ph.inner_text('#saved')=='Synced',ph.inner_text('#saved'))
    ph.set_viewport_size({'width':1000,'height':780});hub.refuse=True;ph.click('#page .body');ph.keyboard.type('x');ok('fits beside the toolbar',until(lambda:ph.inner_text('#saved')=='Saved, not synced') and ph.evaluate("()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('#saved'));return r.getBoundingClientRect().right<=document.querySelector('#bar').getBoundingClientRect().left}"),ph.inner_text('#saved'))
    print('errors',errs[:6]);B.close()
srv.kill();print('FAILS',bad)
sys.exit(1 if bad else 0)
