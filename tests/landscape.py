"""Recreate a narrow visible viewport above an iPhone landscape keyboard."""
import functools
import http.server
import pathlib
import sys
import threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
engine = sys.argv[1]
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f'http://localhost:{server.server_port}/'
bad = 0

def check(name, condition, detail=''):
    global bad
    print('PASS' if condition else 'FAIL', name, detail, flush=True)
    bad += not condition

with sync_playwright() as p:
    browser = getattr(p, engine).launch()
    print(engine, browser.version, flush=True)
    g = browser.new_page(viewport={'width': 390, 'height': 844})
    g.add_init_script("""const vv=new EventTarget();
      Object.assign(vv,{width:innerWidth,height:innerHeight,offsetTop:0,offsetLeft:0,scale:1});
      Object.defineProperty(window,'visualViewport',{value:vv});
      window.testViewport=(h,top,left,right,bottom)=>{
        Object.assign(vv,{width:innerWidth,height:h,offsetTop:top});
        const st=document.documentElement.style;
        for(const [k,v] of Object.entries({'--safe-left':left,'--safe-right':right,'--left':Math.max(20,left),'--right':Math.max(20,right),'--bottom':bottom}))st.setProperty(k,v+'px');
        vv.dispatchEvent(new Event('resize'));
      };""")
    g.goto(url)
    g.click('#new')
    g.keyboard.type('Landscape QA')
    g.keyboard.press('Enter')
    g.keyboard.type('Line 01')
    g.evaluate("testViewport(450,0,0,0,34)")
    g.wait_for_timeout(100)

    def layout():
        return g.evaluate("""()=>{
          const r=e=>{const b=e.getBoundingClientRect();return {top:b.top,bottom:b.bottom,left:b.left,right:b.right,height:b.height}};
          const by=id=>r(document.getElementById(id));const a=by('app'),pg=by('page'),bar=by('bar'),back=by('back'),done=by('done'),saved=by('saved');
          const s=getSelection(),q=s.getRangeAt(0).cloneRange(),n=q.startContainer;
          if(q.collapsed&&n.nodeType===3&&q.startOffset>0)q.setStart(n,q.startOffset-1);
          const caret=r(q);
          const top=Math.max(pg.top,back.bottom,done.bottom,saved.bottom,bar.top<pg.top+1?bar.bottom:0);
          const bottom=Math.min(pg.bottom,bar.top>=pg.top+1?bar.top:pg.bottom);
          return {a,pg,bar,back,done,saved,caret,top,bottom,room:bottom-top};
        }""")
    def crisp_top():
        return g.evaluate("""()=>{
          const nav=document.querySelector('#edit nav'),styles=[...nav.querySelectorAll('.round')].map(e=>getComputedStyle(e));
          return getComputedStyle(nav,'::before').backgroundImage==='none' &&
            styles.every(s=>(s.backdropFilter||s.webkitBackdropFilter||'none')==='none');
        }""")
    check('portrait header has no text-blurring effects',crisp_top())
    before=layout()
    check('portrait bar remains beneath the page',before['bar']['top']>=before['pg']['bottom']-1)
    for height, offset in [(145,0),(115,17)]:
        g.set_viewport_size({'width':844,'height':390})
        g.evaluate(f'testViewport({height},{offset},47,47,21)')
        for i in range(2,13):
            g.keyboard.press('Enter')
            g.keyboard.type(f'Line {i:02d}')
        g.wait_for_timeout(350)
        v=layout()
        check(f'{height}px visible: top controls have no text-blurring effects',crisp_top())
        print('layout', height, v, flush=True)
        check(f'{height}px visible: both top controls inside safe area',v['back']['left']>=47 and v['done']['right']<=844-47)
        check(f'{height}px visible: at least two lines of usable writing room',v['room']>=48, v['room'])
        check(f'{height}px visible: caret visible above keyboard and below controls',v['caret']['top']>=v['top']-1 and v['caret']['bottom']<=v['bottom']+1)
        try:
            g.click('[data-c=bold]', timeout=2000)
            g.keyboard.type(' BOLD')
            check(f'{height}px visible: formatting still works',g.evaluate("Format.clean(document.querySelector('.body').innerHTML).includes('<b> BOLD</b>') || Format.clean(document.querySelector('.body').innerHTML).includes('<b>BOLD</b>')"))
        except Exception as e:
            check(f'{height}px visible: formatting still works',False,str(e).splitlines()[0])
        g.keyboard.press('Enter')
    before=g.evaluate("Format.clean(document.querySelector('#page .body').innerHTML)")
    g.set_viewport_size({'width':390,'height':844})
    g.evaluate('testViewport(450,0,0,0,34)')
    g.wait_for_timeout(100)
    v=layout()
    check('rotate back: toolbar below page',v['bar']['top']>=v['pg']['bottom']-1)
    g.click('#done')
    g.evaluate('testViewport(844,0,0,0,34)')
    g.wait_for_timeout(350)
    check('Done hides formatting controls',not g.locator('#bar').is_visible())
    g.reload()
    g.wait_for_timeout(500)
    check('all writing preserved on reopen',g.evaluate("Format.clean(document.querySelector('#page .body').innerHTML)")==before)
    browser.close()
server.shutdown()
print('FAILS',bad)
sys.exit(bool(bad))
