"""An installed copy of the first version moves to this one and keeps its writing, then works offline."""
import os,sys,pathlib
ROOT=str(pathlib.Path(__file__).resolve().parents[1]);sys.path.insert(0,ROOT+'/tests');OUT=ROOT+'/tests/out';os.makedirs(OUT,exist_ok=True);os.chdir(OUT)
import subprocess,time,shutil,os
from playwright.sync_api import sync_playwright
W='/tmp/up/looseleaf'
def dep(new):
    shutil.rmtree(W,ignore_errors=True);os.makedirs(W);subprocess.run(f'cp -r {ROOT}/*.* {ROOT}/fonts {W}/' if new else f'git -C {ROOT} archive c50e608 | tar x -C {W}',shell=True,check=True)
import re
VER=re.search(r"VERSION='([^']+)",open(ROOT+'/sw.js').read())[1];bad=0
with sync_playwright() as p:
  for i,e in enumerate(('webkit','chromium')):
    dep(False);s=subprocess.Popen(['python3','-I','-m','http.server',str(8175+i),'-d','/tmp/up'],stdout=-3,stderr=-3);time.sleep(1)
    c=getattr(p,e).launch_persistent_context(f'/tmp/u{e}{time.time()}',viewport={'width':402,'height':780});g=c.new_page();U=f'http://localhost:{8175+i}/looseleaf/';g.goto(U);g.wait_for_timeout(1500)
    g.click('#new');g.keyboard.type('Kept');g.keyboard.press('Enter');g.keyboard.type('my words');g.wait_for_timeout(600);g.click('#back');g.wait_for_timeout(300)
    dep(True);g.close();n=0
    for n in range(1,4):
        g=c.new_page();g.goto(U);g.wait_for_timeout(5000);v=g.locator("#mSync").count()>0 and VER in g.evaluate("caches.keys()")
        if v:break
        g.close()
    print(e,'updated after opens:',n,bool(v),'| kept:',g.locator('#rows .row',has_text='Kept').count()==1,'|',g.inner_text('#status'))
    bad+=not(v and g.locator('#rows .row',has_text='Kept').count()==1);s.kill();s.wait();g.close();g=c.new_page();g.goto(U);g.wait_for_timeout(700);g.locator('#rows .row').first.click();print('  fonts offline:',g.evaluate("document.fonts.load('400 28px \\'Looseleaf Serif\\'').then(f=>f.length>0)"));print('  offline after update:',g.evaluate("Format.text(document.querySelector('#page .body').innerHTML)")=='my words',g.evaluate("caches.keys()"));bad+=g.evaluate("Format.text(document.querySelector('#page .body').innerHTML)")!='my words';c.close()
sys.exit(1 if bad else 0)
