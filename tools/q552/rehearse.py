"""End-to-end, isolated synthetic Worker/D1 rehearsal. No account or remote binding."""
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import build_opener, ProxyHandler
from urllib.error import HTTPError
import argparse,json,os,secrets,shutil,signal,socket,subprocess,time
from playwright.sync_api import sync_playwright
from build import build,verify

def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        return s.getsockname()[1]

@contextmanager
def running(folder,enabled):
    # No public host, client secrets or production auth config in this process.
    port=free_port()
    cmd=['node',str(wrangler),'dev','--local','--ip','127.0.0.1','--port',str(port),
        '--persist-to',str(folder/'db'),'--test-scheduled','--inspector-port',str(free_port())]
    if enabled:cmd+=['--var','SURVEY_ENABLED:1']
    origin='http://127.0.0.1:'+str(port)
    with (folder/'dev.log').open('w') as log:
        p=subprocess.Popen(cmd,env=env,cwd=folder,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
        try:
            client=build_opener(ProxyHandler({}))
            for i in range(120):
                if p.poll() is not None:break
                try:
                    with client.open(origin+'/api/survey',timeout=2) as r:
                        assert json.load(r)['enabled'] is enabled
                    break
                except HTTPError as e:raise RuntimeError(str(e)) from None
                except OSError:time.sleep(.25)
            else:raise RuntimeError('local Wrangler unavailable')
            if p.poll() is not None:raise RuntimeError('Wrangler startup failed')
            yield origin
        finally:
            if p.poll() is None:
                os.killpg(p.pid,signal.SIGTERM)
                p.wait(timeout=10)

def run(browser,origin,enabled):
    headers={'Authorization':'Bearer '+secret}
    def context(width=390,height=844,admin=False):
        c=browser.new_context(viewport={'width':width,'height':height},has_touch=True,
                    locale='ko-KR',reduced_motion='reduce',service_workers='block')
        def route(r):
            if not r.request.url.startswith(origin+'/'):
                errors.append('cross-origin');r.abort();return
            if admin and r.request.url.startswith((origin+'/admin/',origin+'/api/admin/')):
                r.continue_(headers={**r.request.headers,**headers})
            else:r.continue_()
        c.route('**/*',route)
        p=c.new_page()
        p.on('pageerror',lambda e:errors.append(str(e)[:110]))
        p.set_default_timeout(4500)
        return c,p
    c,p=context()
    req=c.request
    def total(n):
        r=req.get(origin+'/api/admin/summary',headers=headers)
        assert r.status==200 and 'no-store' in r.headers['cache-control']
        d=r.json()
        assert d['total']==n and sum(d['counts'].values())==n and d['enabled']==enabled,d
        assert set(d)=={'total','counts','asOf','code','version','days','notice','enabled'}
        return d['counts']
    for path in ['/admin/','/admin/admin.js','/admin/admin.css','/api/admin/summary']:
        r=req.get(origin+path)
        assert r.status==401,(path,r.status)
    for path in ['/engine/','/analyze/','/admin/index.html','/_next/','/schema.sql','/worker.mjs','/api/admin/summary?a','/q545/','/admin','/admin%2F','/wrangler.jsonc','/.dev.vars','/index.html','/api/survey?item=1']:
        r=req.get(origin+path,max_redirects=0)
        assert r.status in (401,404),(path,r.status)
    def home(page):
        r=page.goto(origin+'/?utm_source=instagram')
        assert r.status==200 and "connect-src 'self'" in r.headers.get('content-security-policy',''), (r.status,r.headers.get('content-security-policy'))
        assert 'no-store' in r.headers['cache-control']
        assert page.locator('#survey').is_hidden()
    def answer(page,idx=2):
        page.locator('#choices button').nth(idx).tap()
        page.locator('#next').tap()
    def finish(page):
        answer(page);answer(page)
        assert '17,325원' in page.locator('#explain').inner_text()
        if enabled:page.locator('#survey').wait_for()
    def fit(page):
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),page.viewport_size
    def shot(page,name):
        fit(page)
        page.screenshot(path=str(out/(name+'.png')),full_page=True)
    def label(page,selector,part):
        page.wait_for_function('([selector,part])=>document.querySelector(selector).textContent.includes(part)',arg=[selector,part])
    def save(page,k):
        page.locator('#options input').nth(k).check()
        assert not page.locator('#adult').is_checked() and page.locator('#send').is_disabled()
        page.locator('#adult').check()
        page.locator('#send').tap()
    home(p)
    total(0 if enabled else 1)
    if not enabled:
        finish(p)
        assert p.locator('#survey').is_hidden()
        assert req.post(origin+'/api/survey',headers={'Origin':origin},data=stored_request).status==503
        assert req.post(origin+'/api/survey',headers={'Origin':origin},data={'action':'withdraw','token':stored_request['token']}).status==200
        total(0)
        c.close()
        return
    requests=[]
    p.on('request',lambda r:requests.append(r.post_data_json) if r.method=='POST' else None)
    assert not c.storage_state()['origins']
    finish(p)
    shot(p,'result')
    p.locator('#options input').first.check()
    p.locator('#cancel').tap()
    assert not requests and not c.storage_state()['origins']
    save(p,0)
    label(p,'#history','접수 완료')
    assert total(1)['volume']==1
    assert set(requests[0])=={'code','version','notice','age14','token','revision','consent','action','choice'}
    p.reload()
    label(p,'#history','판매량')
    finish(p)
    save(p,1)
    label(p,'#history','한 봉지 가격')
    assert total(1)['price']==1
    assert requests[-1]['revision']==2 and requests[-1]['token']==requests[0]['token']
    assert req.post(origin+'/api/survey',data=requests[-1],headers={'Origin':origin}).status==200
    assert req.post(origin+'/api/survey',data=requests[0],headers={'Origin':origin}).status==409
    for extra in ({'memo':'no'},{'age14':False},{'consent':False},{'code':'other'}):
        assert req.post(origin+'/api/survey',data={**requests[-1],**extra},headers={'Origin':origin}).status==400
    assert req.post(origin+'/api/survey',data=requests[-1],headers={'Origin':'https://invalid.example'}).status==403
    assert total(1)['price']==1
    p.locator('#remove').tap()
    label(p,'#receipt-state','철회했어요')
    total(0)
    assert not c.storage_state()['origins']
    assert req.post(origin+'/api/survey',data=requests[0],headers={'Origin':origin}).status==409
    # Lose just the acknowledgement. Replaying the pending request cannot double count.
    def lost(r):
        if r.request.method=='POST':
            assert r.fetch().status==200
            r.abort()
        else:r.continue_()
    p.route('**/api/survey',lost)
    save(p,2)
    label(p,'#history','접수 여부')
    p.unroute('**/api/survey',lost)
    assert total(1)['none']==1
    p.reload()
    p.locator('#retry').tap()
    label(p,'#history','접수 완료')
    assert total(1)['none']==1
    other,alt=context()
    home(alt)
    alt.locator('#recovery summary').click()
    alt.locator('#recovery-key').fill(requests[-1]['token'])
    alt.locator('#recover').tap()
    label(alt,'#recovery-state','철회했어요')
    total(0)
    other.close()
    p.locator('#remove').tap()
    label(p,'#receipt-state','철회했어요')
    # Browser storage refused. No transmission.
    b,x=context()
    x.add_init_script("Storage.prototype.setItem=()=>{throw Error('denied')}")
    home(x);finish(x);save(x,0)
    label(x,'#receipt-state','전송 기록')
    total(0)
    b.close()
    sizes=[(320,640,False),(390,844,False),(768,1024,False),(844,390,False),(1280,820,False),(320,750,True)]
    for index,(w,h,zoom) in enumerate(sizes):
        b,x=context(w,h)
        home(x)
        if zoom:x.evaluate('document.documentElement.style.fontSize="200%"')
        fit(x);finish(x);fit(x)
        x.locator('#options input').nth([0,1,0,1,0,2][index]).check()
        fit(x)
        if w==390:shot(x,'consent')
        x.locator('#adult').check()
        x.locator('#send').tap()
        label(x,'#history','접수 완료')
        fit(x)
        x.goto(origin+'/privacy/')
        if zoom:x.evaluate('document.documentElement.style.fontSize="200%"')
        assert x.locator('#feedback').is_visible()
        fit(x)
        b.close()
    assert total(6)==dict(volume=3,price=2,none=1)
    for w,h,zoom in sizes:
        b,x=context(w,h,True)
        assert x.goto(origin+'/admin/').status==200
        if zoom:x.evaluate('document.documentElement.style.fontSize="200%"')
        label(x,'#total','6건')
        fit(x)
        assert x.locator('progress').count()==3
        assert x.locator('#bars b').all_inner_texts()==['3건 · 50%','2건 · 33.3%','1건 · 16.7%']
        if w==768:shot(x,'dashboard')
        x.route('**/api/admin/summary',lambda r:r.fulfill(status=401,body=''))
        x.locator('#reload').click()
        label(x,'#status','인증')
        assert not x.locator('#total').text_content() and x.locator('#report').is_hidden()
        b.close()
    assert req.get(origin+'/cdn-cgi/handler/scheduled').ok
    assert not errors,errors
    results.update(sizes=sizes,withdraw=True,stored=True,invalid=5,blockedRoutes=18,
                   disabledStorage=True,lostResponse=True,adminDenied=True,cron=True)
    stored_request.update(next(r for r in requests if r["action"]=="save"))
    c.close()

if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('wrangler',type=Path)
    a.add_argument('lab',type=Path)
    a.add_argument('output',type=Path)
    a.add_argument('--contact-file',type=Path)
    args=a.parse_args()
    wrangler=args.wrangler.resolve()
    out=args.output.resolve()
    out.mkdir(exist_ok=False,parents=True)
    errors=[];results={};stored_request={}
    secret=secrets.token_hex(32)
    digest=verify(args.lab.resolve(),build(True,args.contact_file.read_text().strip() if args.contact_file else None))
    results['digest']=digest
    with TemporaryDirectory() as tmp:
        root=Path(tmp)
        env=dict(PATH=os.environ['PATH'],HOME=tmp,TMPDIR=tmp,WRANGLER_SEND_METRICS='false',WRANGLER_HIDE_BANNER='true',CI='1',XDG_CONFIG_HOME=tmp)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-dev-shm-usage'])
            for enabled in [True,False]:
                dest=root/('open' if enabled else 'closed')
                shutil.copytree(args.lab,dest)
                verify(dest,build(True,args.contact_file.read_text().strip() if args.contact_file else None))
                (dest/'.dev.vars').write_text('LOCAL_ADMIN_TOKEN='+secret+'\n')
                subprocess.run(['node',str(wrangler),'d1','execute','DB','--local','--file','schema.sql','--persist-to',str(dest/'db')],cwd=dest,env=env,check=True,stdout=subprocess.DEVNULL)
                if not enabled:
                    # Prepare one synthetic saved response, then restart the same DB with save disabled.
                    with running(dest,True) as url:
                        api=pw.request.new_context()
                        record=dict(stored_request,revision=1,token=f'{int(time.time()*1000):012x}'+secrets.token_hex(26))
                        assert api.post(url+'/api/survey',data=record,headers={'Origin':url}).ok
                        stored_request.update(record)
                        api.dispose()
                with running(dest,enabled) as url:run(browser,url,enabled)
            browser.close()
    results.update(closedWithWithdrawal=True,errors=errors)
    (out/'checks.json').write_text(json.dumps(results,indent=2))
    print(results)
