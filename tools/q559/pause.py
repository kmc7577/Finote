"""Rehearse an outage without exposing a route or touching remote D1."""
import json, subprocess, secrets, os, socket, shutil, time, hashlib, tempfile
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.error import HTTPError
from playwright.sync_api import sync_playwright,expect

if not __debug__:raise SystemExit('Assertions required')
with tempfile.TemporaryDirectory() as tmp:
    folder=Path(tmp)/'test'
    beta=os.environ.get("NEXT_PUBLIC_NARU_BETA")=="1"
    subprocess.run(['python3','-B','tools/q569/prepare.py',str(folder),'--local'] if beta else ['node','tools/q557/prepare.mjs',str(folder)],check=True)
    env=dict(HOME=tmp,PATH=os.environ['PATH'],CI='1',WRANGLER_SEND_METRICS='false')
    cli=[shutil.which('wrangler')]
    def db(*args):
        return subprocess.check_output(cli+['d1','execute','DB','--local',*args],cwd=folder,env=env)
    db('--file','schema.sql')
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=str(sock.getsockname()[1])
    origin='http://127.0.0.1:'+port
    def get(path,status=200,payload=None):
        try:resp=urlopen(Request(origin+path,headers={'Origin':origin,'Content-Type':'application/json'},data=json.dumps(payload).encode() if payload else None),timeout=6)
        except HTTPError as e:resp=e
        with resp:
            assert resp.status==status,(path,resp.status)
            return resp.read()
    now=int(time.time()*1000)
    catalog=json.loads(Path('landing/lib/active-catalog.json').read_text())
    versions=[catalog[c]['digest'] for c in ['005930','002390']]
    keys=[f'naru-guest-v1:005930:{versions[0]}','naru-guest-v1:002390:41865161316e11c7','naru-guest-v1:002390:'+versions[1]]
    tokens=[f'{now:012x}'+secrets.token_hex(26) for _ in range(4)]
    insert=[]
    for i,t in enumerate(tokens):
        h=hashlib.sha256(t.encode()).hexdigest()
        insert.append(f"INSERT INTO feedback VALUES('{h}','005930','{versions[0]}','none','difficulty-1',{now},{now+86400000})")
    insert.extend([
        f"INSERT INTO feedback VALUES('expired','005930','{versions[0]}','none','difficulty-1',{now-86400000},{now-1})",
        f"INSERT INTO feedback(digest,expires) VALUES('expired-receipt',{now-1})",
        "UPDATE heartbeat SET last_ok=0 WHERE id=1"
    ])
    db('--command',';'.join(insert))
    def snapshot():
        cmd='SELECT count(*) AS rows, count(choice) AS active, (SELECT last_ok FROM heartbeat WHERE id=1) AS beat FROM feedback'
        return json.loads(db('--command',cmd,'--json'))[0]['results'][0]
    assert snapshot()==dict(rows=6,active=5,beat=0)
    with subprocess.Popen(cli+['dev','--local','--ip','127.0.0.1','--port',port,'--inspector-port','0','--var','RELEASE:withdraw-only'],cwd=folder,env=env,stdout=subprocess.DEVNULL) as proc:
        try:
            for _ in range(80):
                if proc.poll()!=None:raise RuntimeError('Worker failed')
                try:
                    if not json.loads(get('/api/guest/v1'))['open']:break
                except OSError:pass
                time.sleep(.25)
            else:raise RuntimeError('paused mode unavailable')
            for route in ['/admin/','/api/admin/summary','/engine/projection-core.js']:get(route,404)
            get('/api/guest/v1',503,dict(action='save',code='005930',id='none',token=tokens[0],digest=versions[0],notice='difficulty-2' if beta else 'difficulty-1',age14=True,consent=True))
            get('/cdn-cgi/handler/scheduled')
            after=snapshot()
            assert after['rows']==after['active']==4 and after['beat']>=now,after
            assert not json.loads(get('/api/guest/v1'))['open']
            print('Local scheduled handler removed expired response and receipt, kept four valid responses, heartbeat renewed, service remains paused')
            with sync_playwright() as pw:
                for j,name in enumerate(('chromium','webkit')):
                    opts={'executable_path':os.environ['CHROMIUM_PATH']} if not j else {'executable_path':pw.webkit.executable_path}
                    b=getattr(pw,name).launch(**opts)
                    p=b.new_page(viewport=dict(width=320,height=740))
                    p.goto(origin+'/withdraw/')
                    p.evaluate("""([bad,old,current,t1,t2])=>{
                      localStorage.setItem(bad,'broken');
                      localStorage.setItem(old,JSON.stringify({token:t1}));
                      localStorage.setItem(current,JSON.stringify({token:t2}));
                      localStorage.setItem('fixture-memo','keep');
                    }""",keys+tokens[2*j:2*j+2])
                    calls=[]
                    def handler(route):
                        req=route.request
                        assert req.method=='POST' and req.all_headers().get('origin')==origin
                        assert req.all_headers().get('referer','') in ('',origin,origin+'/')
                        assert req.post_data_json['action']=='withdraw'
                        calls.append(req.post_data_json['token'])
                        if len(calls)==1:route.abort()
                        else:route.continue_()
                    p.route('**/api/guest/v1',handler)
                    p.reload()
                    btn=p.get_by_role('button')
                    btn.click()
                    expect(p.locator('#status')).to_contain_text('남은 2건')
                    p.reload()
                    btn.click()
                    expect(p.locator('#status')).to_contain_text('남은 1건')
                    assert len(calls)==3 and calls[0]==calls[2] and set(calls)==set(tokens[2*j:2*j+2])
                    assert p.evaluate("Object.keys(localStorage).length===2 && localStorage.getItem('fixture-memo')==='keep'")
                    print(name,'pause, incomplete receipt, retry, old version, memo OK')
                    b.close()
        finally:proc.terminate()
    n=json.loads(db('--command','SELECT count(*) AS n FROM feedback WHERE choice IS NOT NULL','--json'))[0]['results'][0]['n']
    assert n==0
    print('D1 fixture: 4 -> 0 accepted responses')
