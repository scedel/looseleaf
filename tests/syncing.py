"""A phone and a Mac syncing: live edits, offline, conflicts, lost replies, history, purge, random soak, upgrade from the first version."""
import os,sys,pathlib
ROOT=str(pathlib.Path(__file__).resolve().parents[1]);sys.path.insert(0,ROOT+'/tests');OUT=ROOT+'/tests/out';os.makedirs(OUT,exist_ok=True);os.chdir(OUT)
import subprocess,sys,time,json,random,shutil,os,re
from playwright.sync_api import sync_playwright
from fake_github import Hub
eng=sys.argv[1];PORT=8150 if eng=='webkit' else 8151;U=f'http://localhost:{PORT}/';W=f'/tmp/site-{eng}-{PORT}'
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
    # 1. upgrade from the version that is live now
    ph=device(402,'phone');ph.goto(U);ph.wait_for_timeout(400);ph.click('#new');ph.keyboard.type('Old piece');ph.keyboard.press('Enter');ph.keyboard.type('written before sync');ph.wait_for_timeout(600);ph.click('#back');ph.wait_for_timeout(300)
    deploy(True);ph.reload();ph.wait_for_timeout(600);ok('upgrade keeps writing',ph.locator('.row',has_text='Old piece').count()==1,ph.inner_text('#rows'))
    ph.locator('#rows .row').first.click();ok('upgrade keeps text',txt(ph)=='written before sync');ph.click('#page .body');ph.keyboard.press('End');ph.keyboard.type(' and after');ph.wait_for_timeout(500);ph.click('#done');ph.click('#more');ph.click('#aHistory');ph.wait_for_timeout(300)
    ok('history has old and new',ph.locator('#versions .row').count()==2,ph.inner_text('#versions'));print(ph.inner_text('#versions'));ph.click('#hBack');ph.wait_for_timeout(200);ph.click('#back');ph.wait_for_timeout(300)
    # 2. key problems
    hub.keys['none']='none'
    for k,w in (('wrong','expired'),('none','can’t see'),('read','can’t save')):
        connect(ph,k);ok('key: '+k,w in ph.inner_text('#sMsg'),ph.inner_text('#sMsg'));ph.click('#dSync .x');
        if k=='read':ph.evaluate("Sync.stop()");ph.wait_for_timeout(200)
    hub.private=False;connect(ph);ok('refuses a public repo','public' in ph.inner_text('#sMsg') and not any('docs/' in f for f in hub.files()),ph.inner_text('#sMsg'));hub.private=True;ph.click('#dSync .x')
    # 3. connect both
    connect(ph);ok('phone connected',ph.locator('#sOn').is_visible(),ph.inner_text('#dSync'));ph.screenshot(path=f's-{eng}-1.png');ph.click('#dSync .x')
    ok('on github',until(lambda:any('before sync' in t for t in hub.files().values())),hub.files().keys())
    mac=device(1280,'mac');mac.goto(U);mac.wait_for_timeout(400);connect(mac);mac.click('#dSync .x');ok('mac receives',until(lambda:mac.locator('#rows .row',has_text='Old piece').count()==1))
    mac.locator('#rows .row').first.click();ok('mac text',txt(mac)=='written before sync and after',txt(mac))
    mac.click('#more');mac.click('#aHistory');ok('mac has history',until(lambda:mac.locator('#versions .row').count()==2),mac.inner_text('#versions'));mac.click('#hBack');mac.wait_for_timeout(200)
    # 4. both open, type on mac, phone sees it live
    ph.locator('#rows .row').first.click();mac.click('#page .body');mac.keyboard.press('End');mac.keyboard.press('Enter');mac.keyboard.type('from the mac');ok('live update on open phone',until(lambda:'from the mac' in txt(ph)),txt(ph))
    # caret stays while remote text lands above
    ph.click('#page .body p:last-child');ph.keyboard.press('End');mac.click('#page .body p:first-child');mac.keyboard.press('Home');mac.keyboard.press('Enter');mac.keyboard.press('ArrowUp');mac.keyboard.type('TOP')
    ok('top arrives',until(lambda:'TOP' in txt(ph)));ph.keyboard.type(' XY');ph.wait_for_timeout(200);ok('caret kept',txt(ph).endswith('from the mac XY'),body(ph));ok('mac gets reply',until(lambda:'mac XY' in txt(mac)),txt(mac))
    # 5. offline edits both sides
    ph.context.set_offline(True);mac.context.set_offline(True);hub.down=True
    ph.click('#page .body p:first-child');ph.keyboard.press('Home');ph.keyboard.type('phone-off ');mac.click('#page .body p:last-child');mac.keyboard.press('End');mac.keyboard.type(' mac-off');mac.wait_for_timeout(900)
    ok('offline label',ph.inner_text('#saved') in ('Saved','Saved, not synced'),ph.inner_text('#saved'));ph.screenshot(path=f's-{eng}-0.png')
    hub.down=False;ph.context.set_offline(False);mac.context.set_offline(False)
    ok('offline edits combine',until(lambda:txt(ph)==txt(mac) and 'phone-off' in txt(ph) and 'mac-off' in txt(ph),12),(txt(ph),txt(mac)));print('   ',body(ph))
    # 6. same words
    ph.wait_for_timeout(1200);hub.down=True
    for g,w in((ph,'red'),(mac,'blue')):
        g.click('#page .body p:last-child');g.keyboard.press('End');[g.keyboard.press('Backspace') for _ in range(7)];g.keyboard.type(w);g.wait_for_timeout(500)
    hub.down=False;ok('same words: both kept',until(lambda:txt(ph)==txt(mac) and 'red' in txt(ph) and 'blue' in txt(ph),12),(txt(ph),txt(mac)))
    if bad:print('HISTORY',ph.evaluate("()=>new Promise(ok=>{const r=indexedDB.open('looseleaf',2);r.onsuccess=()=>r.result.transaction('vers').objectStore('vers').getAll().onsuccess=e=>ok(e.target.result.sort((a,b)=>a.at-b.at).map(v=>[v.at,v.kind,v.dev,v.html].join(' ')).join('\\n'))})"),'\n',[ (m,p) for m,p in hub.log if m!='GET'][-12:])
    # 7. answer lost mid-send
    ph.wait_for_timeout(1200);hub.lose=1;ph.click('#page .body p:last-child');ph.keyboard.press('End');ph.keyboard.press('Enter');ph.keyboard.type('hel');until(lambda:hub.lose==0);ph.keyboard.type('lo world');ok('lost answer makes no duplicate',until(lambda:'hello world' in txt(mac),12) and txt(mac).count('hel')==1,txt(mac))
    # 8. history UI + restore on mac
    mac.wait_for_timeout(1200);mac.click('#more');mac.click('#aHistory');mac.wait_for_timeout(300);print(mac.inner_text('#versions'));n=mac.locator('#versions .row').count();mac.screenshot(path=f's-{eng}-2.png')
    mac.locator('#versions .row').nth(1).click();mac.wait_for_timeout(200);mac.screenshot(path=f's-{eng}-3.png');ok('marks shown',mac.locator('#vBody ins,#vBody del').count()>0)
    mac.locator('#vOlder').click();[mac.click('#vOlder') for _ in range(20) if mac.locator('#vOlder').is_enabled()];ok('oldest','written before sync'==mac.inner_text('#vBody').strip(),mac.inner_text('#vBody'));before=txt(mac)
    mac.click('#vRestore');mac.wait_for_timeout(500);ok('restored',txt(mac)=='written before sync' and mac.locator('#edit').is_visible(),txt(mac));ok('restore syncs',until(lambda:txt(ph)=='written before sync'),txt(ph));mac.wait_for_timeout(200);mac.click('#toast button');ok('undo restore',until(lambda:txt(mac)==before and txt(ph)==before),(txt(mac),before))
    # 9. delete / undelete
    mac.click('#more');mac.click('#aDelete');ok('delete closes on phone',until(lambda:ph.locator('#list').is_visible() and ph.locator('#rows .row').count()==0),ph.inner_text('#rows'))
    ph.click('#menu');ph.click('#mTrash');ph.click('#trash button');ph.click('#dTrash .x');ok('restore reaches mac',until(lambda:mac.locator('#rows .row').count()==1))
    # 10. desktop flow
    mac.click('#new');mac.keyboard.type('Second');mac.keyboard.press('Enter');mac.keyboard.type('two');mac.click('[data-c=bold]');mac.keyboard.type('bold');mac.locator('#rows .row',has_text='Old piece').click();mac.wait_for_timeout(300);ok('switch pieces',mac.input_value('#title')=='Old piece');mac.locator('#rows .row',has_text='Second').click();mac.wait_for_timeout(300);ok('first kept',body(mac)=='<p>two<b>bold</b></p>',body(mac))
    mac.click('#new');mac.wait_for_timeout(150);mac.locator('#rows .row',has_text='Old piece').click();mac.wait_for_timeout(400);ok('empty one dropped',mac.locator('#rows .row').count()==2,mac.inner_text('#rows'));mac.go_back();mac.wait_for_timeout(300);ok('browser back closes',mac.locator('#pane').is_visible());mac.screenshot(path=f's-{eng}-4.png');mac.go_forward();mac.wait_for_timeout(300);ok('browser forward reopens',mac.input_value('#title')=='Old piece')
    for w in(700,999,1000,1200):
        mac.set_viewport_size({'width':w,'height':780});mac.wait_for_timeout(120);ok(f'width {w}',mac.evaluate("document.documentElement.scrollWidth<=innerWidth") and mac.locator('#title').is_visible())
    r=mac.evaluate("()=>{const a=document.querySelector('#bar').getBoundingClientRect(),b=document.querySelector('#send').getBoundingClientRect();return [a.right,b.left]}");mac.set_viewport_size({'width':1000,'height':780});mac.wait_for_timeout(100);r=mac.evaluate("()=>{const q=s=>document.querySelector(s).getBoundingClientRect();return [q('#saved').left,q('#bar').left,q('#bar').right,q('#send').left]}");ok('toolbar clears buttons at 1000',r[2]<=r[3] and r[1]-r[0]>60,r);mac.set_viewport_size({'width':1280,'height':780})
    # 11. two tabs of one browser
    t2=mac.context.new_page();t2.goto(U);t2.wait_for_timeout(600);t2.locator('#rows .row',has_text='Second').click();t2.wait_for_timeout(200);mac.locator('#rows .row',has_text='Second').click();mac.wait_for_timeout(300);t2.click('#page .body');t2.keyboard.press('End');t2.keyboard.press('Enter');t2.keyboard.type('tab two');ok('other tab updates',until(lambda:'tab two' in txt(mac)),txt(mac));t2.close()
    # 12. 30-day purge spreads
    ph.locator('#rows .row',has_text='Second').click();ok('phone has tab text',until(lambda:'tab two' in txt(ph)));ph.wait_for_timeout(1500);ph.click('#more');ph.click('#aDelete');ph.wait_for_timeout(1500)
    ph.evaluate("()=>new Promise(ok=>{const r=indexedDB.open('looseleaf',2);r.onsuccess=()=>{const t=r.result.transaction('docs','readwrite'),s=t.objectStore('docs');s.getAll().onsuccess=e=>{for(const d of e.target.result)if(d.deleted){d.deleted-=40*864e5;s.put(d)}};t.oncomplete=ok}})");ph.reload();ph.wait_for_timeout(300)
    ok('purge reaches github',until(lambda:not any('"Second"' in t for t in hub.files().values()),10),[f for f,t in hub.files().items() if '"Second"' in t]);ph.wait_for_timeout(1500);ok('purge clears mac',mac.evaluate("()=>new Promise(ok=>{const r=indexedDB.open('looseleaf',2);r.onsuccess=()=>r.result.transaction('docs').objectStore('docs').count().onsuccess=e=>ok(e.target.result)})")==1)
    # 13. idle devices stop sending
    ph.wait_for_timeout(1500);n=hub.posts;ph.wait_for_timeout(2500);ok('quiet when idle',hub.posts==n,hub.posts-n)
    # 14. random soak
    random.seed(5);ph.locator('#rows .row').first.click();ph.wait_for_timeout(200)
    if not mac.locator('#edit').is_visible() or mac.input_value('#title')!='Old piece':mac.locator('#rows .row').first.click()
    typed=[]
    for k in range(60):
        g=random.choice((ph,mac));a=random.random()
        if a<.12:hub.down=not hub.down
        elif a<.2:hub.lose=1
        else:
            g.evaluate("r=>{const l=[...document.querySelectorAll('#page .body p')],e=l[Math.floor(r*l.length)];document.querySelector('#page .body').focus();getSelection().selectAllChildren(e);getSelection().collapseToEnd()}",random.random());w=f'w{k}q';typed.append(w)
            if random.random()<.5:g.keyboard.press('Enter');g.keyboard.type(w)
            else:g.keyboard.type(' '+w)
        g.wait_for_timeout(random.choice((20,120,400,900)))
    hub.down=False;hub.lose=0;ok('soak: devices agree',until(lambda:body(ph)==body(mac) and all(w in txt(ph) for w in typed),25),(body(ph),body(mac)))
    t=txt(ph);ok('soak: nothing lost',all(w in t for w in typed),[w for w in typed if w not in t]);print('    words',len(typed),'repeats',sum(t.count(w)-1 for w in typed))
    st=json.loads([v for f,v in hub.files().items() if f.startswith('docs/')][0]);ok('github matches',st['html']==body(ph))
    # 15. sync off keeps local
    ph.click('#back');ph.wait_for_timeout(300);ph.click('#menu');ph.click('#mSync');ph.click('#sStop');ph.wait_for_timeout(500);ok('off keeps writing',ph.locator('#rows .row').count()==1 and ph.evaluate('!Sync.on'),ph.inner_text('#rows'));connect(ph);ph.click('#dSync .x');ph.wait_for_timeout(800);ok('reconnect clean',ph.locator('#rows .row').count()==1)
    # backup carries versions
    with ph.expect_download() as d:ph.click('#menu');ph.click('#mBackup')
    d.value.save_as(f's-{eng}.zip');n3=device(402,'new');n3.goto(U);n3.wait_for_timeout(400);n3.set_input_files('#file',f's-{eng}.zip');n3.wait_for_timeout(700);n3.locator('#rows .row').first.click();n3.click('#more');n3.click('#aHistory');n3.wait_for_timeout(400);ok('backup keeps history',n3.locator('#versions .row').count()>3);n3.screenshot(path=f's-{eng}-5.png');n3.locator('#versions .row').nth(2).click();n3.wait_for_timeout(200);n3.screenshot(path=f's-{eng}-6.png')
    print('errors',errs[:6]);B.close()
srv.kill();print('FAILS',bad)
sys.exit(1 if bad else 0)
