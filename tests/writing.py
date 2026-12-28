"""Writing, formatting, saving, crash recovery, search, delete, export, backup and offline, in one engine."""
import os,sys,pathlib
ROOT=str(pathlib.Path(__file__).resolve().parents[1]);sys.path.insert(0,ROOT+'/tests');OUT=ROOT+'/tests/out';os.makedirs(OUT,exist_ok=True);os.chdir(OUT)
import subprocess,sys,time,json,re
from playwright.sync_api import sync_playwright
eng=sys.argv[1];PORT=8123 if eng=='webkit' else 8124;U=f'http://localhost:{PORT}/'
srv=lambda:subprocess.Popen(['python3','-I','-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
s=srv();time.sleep(1);bad=0
def ok(n,c,x=''):
    global bad
    if not c:bad+=1
    print('PASS' if c else 'FAIL',n,'' if c else x)
with sync_playwright() as p:
    ctx=getattr(p,eng).launch_persistent_context(f'/tmp/prof-{eng}-{time.time()}',viewport={'width':402,'height':780},device_scale_factor=2,has_touch=False,accept_downloads=True)
    errs=[]
    def page():
        g=ctx.new_page();g.on('pageerror',lambda e:errs.append(str(e)));g.on('console',lambda m:errs.append(m.text) if m.type=='error' else None);return g
    g=page();g.goto(U);g.wait_for_timeout(1500)
    body=lambda:g.evaluate("Format.clean(document.querySelector('#page .body').innerHTML)")
    ok('empty list',g.locator('.none').is_visible());g.screenshot(path=f'{eng}-0.png')
    g.click('#new');g.keyboard.type('Morning pages');g.keyboard.press('Enter');g.wait_for_timeout(100)
    ok('bar shows in body',g.locator('#bar').is_visible())
    g.keyboard.type('First line with ');g.click('[data-c=bold]');g.keyboard.type('bold');g.click('[data-c=bold]');g.keyboard.type(' text.');g.keyboard.press('Enter')
    g.click('[data-c=head]');g.keyboard.type('Heading');g.keyboard.press('Enter');g.keyboard.type('After heading');g.keyboard.press('Enter')
    g.click('[data-c=ul]');g.keyboard.type('one');g.keyboard.press('Enter');g.keyboard.type('two');g.keyboard.press('Enter');g.keyboard.press('Enter')
    g.keyboard.type('Between');g.keyboard.press('Enter');g.click('[data-c=ol]');g.keyboard.type('uno');g.keyboard.press('Enter');g.keyboard.type('dos');g.keyboard.press('Enter');g.keyboard.press('Enter')
    g.click('[data-c=check]');g.keyboard.type('milk');g.keyboard.press('Enter');g.keyboard.type('eggs');g.wait_for_timeout(500)
    b=body();print('   ',b)
    ok('structure',b=='<p>First line with <b>bold</b> text.</p><h2>Heading</h2><p>After heading</p><ul><li>one</li><li>two</li></ul><p>Between</p><ol><li>uno</li><li>dos</li></ol><ul class="check"><li>milk</li><li>eggs</li></ul>',b)
    ok('raw html not nested',not g.evaluate("!!document.querySelector('.body p ul,.body p ol')"))
    l=g.locator('.check li').first.bounding_box();g.mouse.click(l['x']+10,l['y']+14);ok('check toggles','<li class="done">milk' in body())
    g.keyboard.press('End');g.click('[data-c=undo]');g.wait_for_timeout(100)
    g.click('[data-c=redo]')
    g.screenshot(path=f'{eng}-1.png');g.click('#done');g.wait_for_timeout(500)
    ok('saved label',g.inner_text('#saved')=='Saved',g.inner_text('#saved'));ok('bar hidden',not g.locator('#bar').is_visible());g.screenshot(path=f'{eng}-2.png')
    full=body()
    g.reload();g.wait_for_timeout(600);ok('reopens piece after reload',g.locator('#edit').is_visible() and body()==full,body())
    g.click('#back');g.wait_for_timeout(400);ok('row',g.locator('.row').count()==1);print('   ',g.inner_text('.row'))
    # leading-check conversions
    g.click('#new');g.keyboard.press('Enter');g.keyboard.type('alpha');g.click('[data-c=ul]');g.click('[data-c=check]');ok('ul->check',body()=='<ul class="check"><li>alpha</li></ul>',body())
    g.click('[data-c=ol]');ok('check->ol',body()=='<ol><li>alpha</li></ol>',body());g.click('[data-c=check]');ok('ol->check',body()=='<ul class="check"><li>alpha</li></ul>',body())
    g.click('[data-c=check]');ok('check off',body()=='<p>alpha</p>',body());g.click('[data-c=head]');ok('p->h',body()=='<h2>alpha</h2>',body());g.click('[data-c=ul]');ok('h->ul',body()=='<ul><li>alpha</li></ul>',body());g.click('[data-c=head]');ok('ul->h',body()=='<h2>alpha</h2>',body());g.click('[data-c=head]');ok('h->smaller',body()=='<h3>alpha</h3>',body());g.click('[data-c=head]');ok('h->p',body()=='<p>alpha</p>',body())
    # crash: kill DB writes, keep journal
    g.evaluate("void(IDBFactory.prototype.open=()=>{throw Error('x')})");g.evaluate("void(IDBDatabase.prototype.transaction=()=>{throw new Error('x')})")
    g.keyboard.press('End');g.keyboard.type(' beta gamma');g.wait_for_timeout(600);ok('failed save warns','Not saved' in g.inner_text('#saved'),g.inner_text('#saved'))
    g.click('#back');g.wait_for_timeout(300);ok('stays open while unsaved',g.locator('#edit').is_visible())
    g.close();g=page();g.goto(U);g.wait_for_timeout(700);ok('journal recovered',body()=='<p>alpha beta gamma</p>',body())
    if g.locator('#back').is_visible():g.click('#back')
    g.wait_for_timeout(400);ok('two rows',g.locator('.row').count()==2,g.locator('.row').count())
    # empty new piece discarded
    g.click('#new');g.wait_for_timeout(100);g.click('#back');g.wait_for_timeout(400);ok('empty discarded',g.locator('.row').count()==2)
    # search
    g.fill('#q','eggs');ok('search hit',g.locator('.row').count()==1);g.fill('#q','zzz');ok('search miss',g.locator('.none').is_visible());g.fill('#q','')
    # delete+undo, delete+restore
    g.locator('.row',has_text='alpha').click();g.click('#more');g.wait_for_timeout(300);g.screenshot(path=f'{eng}-3.png');g.click('#aDelete');g.wait_for_timeout(500);ok('deleted',g.locator('.row').count()==1);g.click('#toast button');g.wait_for_timeout(300);ok('undo delete',g.locator('.row').count()==2)
    g.locator('.row',has_text='alpha').click();g.click('#more');g.click('#aDelete');g.wait_for_timeout(400);g.reload();g.wait_for_timeout(500);ok('still deleted after reload',g.locator('.row').count()==1)
    # exports
    g.locator('.row').first.click();out={}
    for k in ['md','docx','html','txt']:
        g.click('#send');g.wait_for_timeout(250)
        if k=='md':g.screenshot(path=f'{eng}-4.png')
        with g.expect_download() as d:g.click(f'[data-f={k}]')
        f=f'{eng}.{k}';d.value.save_as(f);out[k]=d.value.suggested_filename
    print('   ',out);print(open(f'{eng}.md').read())
    g.click('#back');g.wait_for_timeout(300)
    # backup, restore in a fresh profile
    g.click('#menu');g.wait_for_timeout(300);print('   ',g.inner_text('#keep'));g.screenshot(path=f'{eng}-5.png')
    with g.expect_download() as d:g.click('#mBackup')
    d.value.save_as(f'{eng}.zip');print('   ',d.value.suggested_filename)
    c2=getattr(p,eng).launch_persistent_context(f'/tmp/prof2-{eng}-{time.time()}',viewport={'width':402,'height':780});h=c2.new_page();h.goto(U);h.wait_for_timeout(600)
    h.set_input_files('#file',f'{eng}.zip');h.wait_for_timeout(600);ok('restored',h.locator('.row').count()==1,h.inner_text('#toast'));h.wait_for_timeout(100);h.locator('.row').first.click();ok('restored same',h.evaluate("Format.clean(document.querySelector('#page .body').innerHTML)")==full);h.click('#back');h.wait_for_timeout(300)
    h.set_input_files('#file',f'{eng}.zip');h.wait_for_timeout(400);ok('second restore adds none',h.locator('.row').count()==1 and 'up to date' in h.inner_text('#toast'),h.inner_text('#toast'))
    subprocess.run(f'rm -rf z && mkdir z && cd z && unzip -q ../{eng}.zip && ls && zip -q ../deflated.zip *.md && printf junk > ../bad.zip',shell=True,check=True)
    h.set_input_files('#file','deflated.zip');h.wait_for_timeout(500);ok('compressed zip imports',h.locator('.row').count()==2,h.inner_text('#toast'))
    h.set_input_files('#file','bad.zip');h.wait_for_timeout(300);ok('bad file message',"couldn't be read" in h.inner_text('#toast'),h.inner_text('#toast'));c2.close()
    # offline: server stopped
    ok('sw ready',g.evaluate("!!navigator.serviceWorker.controller"));s.kill();s.wait();time.sleep(.3)
    try:
        g.close();g=page();g.goto(U);g.wait_for_timeout(700);ok('opens with server off',g.locator('.row').count()==1)
        g.click('#new');g.keyboard.type('Offline piece');g.wait_for_timeout(600);g.reload();g.wait_for_timeout(600);ok('offline write kept',g.input_value('#title')=='Offline piece')
        ok('icon offline',g.evaluate("fetch('icon-180.png').then(r=>r.ok)"))
    except Exception as e: ok('offline',False,str(e)[:300])
    s=srv();time.sleep(.8)
    g.click('#back');g.wait_for_timeout(300)
    for w in (320,360,402,844):
        g.set_viewport_size({'width':w,'height':780 if w<800 else 390});ok(f'no overflow {w}',g.evaluate("document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#list .scroll').scrollWidth<=innerWidth"))
    g.set_viewport_size({'width':402,'height':780})
    g.emulate_media(color_scheme='dark');g.locator('.row',has_text='Morning').click();g.wait_for_timeout(300);g.screenshot(path=f'{eng}-6.png');g.click('#back');g.wait_for_timeout(300);g.screenshot(path=f'{eng}-7.png')
    # iPhone-in-Safari shows install steps
    c3=getattr(p,eng).launch(); x=c3.new_context(**{k:v for k,v in p.devices['iPhone 15 Pro'].items() if k!='default_browser_type'});i=x.new_page();i.goto(U);i.wait_for_timeout(500);ok('install screen in iPhone tab',i.locator('#install').is_visible() and not i.locator('#list').is_visible());i.screenshot(path=f'{eng}-8.png');c3.close()
    print('errors:',errs);ctx.close()
s.kill();print('FAILS',bad)
sys.exit(1 if bad else 0)
