"""A stand-in for the four GitHub calls that sync uses. It refuses what the GitHub documentation refuses."""
import os,sys,pathlib
ROOT=str(pathlib.Path(__file__).resolve().parents[1]);sys.path.insert(0,ROOT+'/tests');OUT=ROOT+'/tests/out';os.makedirs(OUT,exist_ok=True);os.chdir(OUT)
import json,hashlib,base64,random
class Hub:
    """GitHub's git-data endpoints, with the same content hashes and the same refusal to overwrite."""
    def __init__(s):
        s.blobs={};s.trees={};s.commits={};s.n=0;s.keys={'good':'rw','read':'r'};s.private=True;s.log=[];s.lose=0;s.race=0;s.down=False;s.posts=0;s.refuse=False
        r=s.blob('# hi\n');s.head=s.commit(s.tree({'README.md':r}),None)
    def blob(s,t):
        b=t.encode();h=hashlib.sha1(b'blob %d\0'%len(b)+b).hexdigest();s.blobs[h]=b;return h
    def tree(s,m):h=hashlib.sha1(json.dumps(sorted(m.items())).encode()).hexdigest();s.trees[h]=dict(m);return h
    def commit(s,t,p):s.n+=1;h=hashlib.sha1(f'{t}{p}{s.n}'.encode()).hexdigest();s.commits[h]=(t,p);return h
    def files(s):return {p:s.blobs[h].decode() for p,h in s.trees[s.commits[s.head][0]].items()}
    def serve(s,port):
        import http.server,threading
        lock=threading.Lock()
        class H(http.server.BaseHTTPRequestHandler):
            protocol_version='HTTP/1.0'
            def log_message(*a):pass
            def go(h):
                n=int(h.headers.get('content-length') or 0);data=h.rfile.read(n) if n else None
                with lock:r=s.handle(h.command,h.path,{k.lower():v for k,v in h.headers.items()},data)
                if r is None:
                    h.close_connection=True;import socket;h.connection.shutdown(socket.SHUT_RDWR);return
                st,j,hd=r;b=b'' if st in(204,304) else json.dumps(j).encode();h.send_response(st)
                for k,v in hd.items():h.send_header(k,v)
                h.send_header('content-type','application/json')
                if st not in(204,304):h.send_header('content-length',str(len(b)))
                h.end_headers();h.wfile.write(b)
            do_GET=do_POST=do_PATCH=do_PUT=do_OPTIONS=go
        t=http.server.ThreadingHTTPServer(('',port),H);t.daemon_threads=True;threading.Thread(target=t.serve_forever,daemon=True).start()
    def handle(s,method,path,headers,data):
        C={'access-control-allow-origin':'*','access-control-expose-headers':'ETag, x-ratelimit-remaining, x-ratelimit-reset','access-control-allow-headers':'Authorization, Content-Type, If-Match, If-Modified-Since, If-None-Match, If-Unmodified-Since, X-Requested-With','access-control-allow-methods':'GET,POST,PATCH,PUT,DELETE'}
        def out(st,j=None,**h):return (st,j if j is not None else {},{**C,**h})
        if s.down:return None
        if method=='OPTIONS':return out(204)
        key=headers.get('authorization','')[7:];path=path.split('?')[0];R='/repos/writer/looseleaf-writing';b=json.loads(data) if data else None
        s.log.append((method,path))
        if key not in s.keys:return out(401,{'message':'Bad credentials'})
        if path=='/user':return out(200,{'login':'writer'})
        if s.keys[key]=='none':return out(404)
        if path==R:return out(200,{'private':s.private,'default_branch':'main'})
        if method!='GET':
            s.posts+=1
            if s.refuse:return out(503,{'message':'Service unavailable'})
            if s.keys[key]!='rw':return out(403,{'message':'Resource not accessible by personal access token'})
        if path==R+'/git/ref/heads/main':
            t=f'"{s.head}"'
            return out(304,etag=t) if headers.get('if-none-match')==t else out(200,{'object':{'sha':s.head}},etag=t)
        if path.startswith(R+'/git/trees/'):
            t=path.split('/')[-1]
            if t not in s.trees:return out(404)
            m=s.trees[t];return out(200,{'truncated':False,'tree':[{'path':p,'type':'blob','sha':h} for p,h in m.items()]})
        if path.startswith(R+'/git/blobs/'):return out(200,{'encoding':'base64','content':base64.encodebytes(s.blobs[path.split('/')[-1]]).decode()})
        if path.startswith(R+'/git/commits/'):return out(200,{'tree':{'sha':s.commits[path.split('/')[-1]][0]}})
        if path==R+'/git/trees':
            if b['base_tree'] not in s.trees:return out(422,{'message':'base_tree is not a tree'})
            m=dict(s.trees[b['base_tree']])
            for f in b['tree']:
                if f.get('sha','x') is None:
                    if f['path'] not in m:return out(422,{'message':'BadObjectState'})
                    del m[f['path']]
                else:m[f['path']]=s.blob(f['content'])
            return out(201,{'sha':s.tree(m)})
        if path==R+'/git/commits':return out(201,{'sha':s.commit(b['tree'],b['parents'][0])})
        if path==R+'/git/refs/heads/main':
            assert b['force'] is False
            if s.commits[b['sha']][1]!=s.head:return out(422,{'message':'Update is not a fast forward'})
            s.head=b['sha']
            if s.lose:s.lose-=1;return None
            return out(200,{'object':{'sha':s.head}})
        return out(404)
