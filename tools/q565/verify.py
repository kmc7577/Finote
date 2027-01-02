from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import secrets,subprocess,sys,os,socket,time,json,tempfile,urllib.request,urllib.error,shutil
if not __debug__:raise SystemExit("checks require assertions")
with tempfile.TemporaryDirectory() as temp:
    d=Path(temp)/'pack'
    subprocess.run(['node','tools/q565/prepare.mjs',d,'local','naru-qa-test565'],check=True)
    cli=[shutil.which('wrangler')]
    env=dict(PATH=os.environ['PATH'],HOME=temp,TMPDIR=temp,WRANGLER_SEND_METRICS='false',CI='1')
    def sql(*args):
        return subprocess.check_output(cli+['d1','execute','DB','--local','--json',*args],cwd=d,env=env)
    sql('--file','q557/schema.sql')
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0));port=str(sock.getsockname()[1])
    host='http://127.0.0.1:'+port
    admin=secrets.token_hex(32)
    (d/'.dev.vars').write_text('LOCAL_ADMIN_KEY='+admin+'\n')
    with subprocess.Popen(cli+['dev','--local','--ip','127.0.0.1','--port',port,'--inspector-port','0'],env=env,cwd=d,stdout=subprocess.DEVNULL) as proc:
        try:
            for _ in range(100):
                if proc.poll()!=None:raise RuntimeError('wrangler startup')
                try:
                    if urllib.request.urlopen(host,timeout=2).status==200:break
                except OSError:time.sleep(.2)
            else:raise RuntimeError('unavailable')
            with sync_playwright() as pw:
                for engine,width in [('chromium',390),('webkit',810)]:
                    b=getattr(pw,engine).launch(**({'executable_path':'/usr/bin/chromium'} if engine=='chromium' else {'executable_path':pw.webkit.executable_path}))
                    anonymous=b.new_context()
                    for path in ['/admin/','/admin/summary.js','/api/admin/summary']:
                        assert anonymous.request.get(host+path).status==403
                    a=b.new_context(extra_http_headers={'Authorization':'Bearer '+admin})
                    dashboard=a.new_page()
                    dashboard.goto(host+'/admin/')
                    def count(n):
                        dashboard.locator('#refresh').click()
                        expect(dashboard.locator('#counts')).to_contain_text('현재 버전 '+str(n)+'건')
                    count(0)
                    visitors=[]
                    for i,k in enumerate(['buyers','none','buyers']):
                        page=b.new_page(viewport={'width':width,'height':810})
                        visitors.append(page)
                        page.goto(host)
                        page.locator('input[value='+k+']').check()
                        page.locator('#age').check()
                        assert page.locator('#send').is_disabled()
                        page.locator('#consent').check()
                        page.locator('#send').click()
                        expect(page.locator('#status')).to_contain_text('서버에서 접수')
                        page.reload()
                        expect(page.locator('#status')).to_contain_text('이 기기에 접수')
                        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
                        count(i+1)
                    expect(dashboard.locator('#rank')).to_contain_text('66.7%')
                    dashboard.locator('#search').fill('나루과자')
                    expect(dashboard.locator('#companies')).to_contain_text('나루과자')
                    path=Path(sys.argv[1])
                    dashboard.screenshot(path=path/(engine+'-admin.png'),full_page=True)
                    visitors[0].screenshot(path=path/(engine+'-receipt.png'),full_page=True)
                    for i,p in enumerate(visitors):
                        p.locator('#remove').click()
                        expect(p.locator('#status')).to_contain_text('철회했어요')
                        count(2-i)
                    b.close()
                    print(engine,'0 -> 3 (66.7%) -> 0, anonymous denied, opt-in, restore, admin search OK')
        finally:proc.terminate()
    assert json.loads(sql('--command','select count(*) as n from feedback where choice is not null'))[0]['results'][0]['n']==0
    print('Local D1 check OK')
