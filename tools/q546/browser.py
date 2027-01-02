"""Run the approved static files on loopback only. No external requests."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
from package import verify, pack
from urllib.parse import urlsplit
import json, sys, threading, itertools

root,save=map(Path,sys.argv[1:3])
data=pack()
if len(sys.argv)>3:
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'q552'))
    from build import build
    data={k.removeprefix("assets/"):v for k,v in build(False,Path(sys.argv[3]).read_text().strip()).items()}
digest=verify(root,data)
save.mkdir(exist_ok=True)
headers=dict(line.strip().split(": ",1) for line in data["_headers"].decode().splitlines()[1:])
mime={"css":"text/css","js":"application/javascript","svg":"image/svg+xml","html":"text/html"}
class Static(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self):
        name=urlsplit(self.path).path[1:]
        if name in ("","privacy/"):
            name+="index.html"
        code=200
        if name not in data or name in ("_headers","404.html"):
            name="404.html"
            code=404
        self.send_response(code)
        for k,v in headers.items():
            self.send_header(k,v)
        self.send_header("Content-Type",mime[name.split(".")[-1]]+"; charset=utf-8")
        self.end_headers()
        self.wfile.write(data[name])

server=ThreadingHTTPServer(("127.0.0.1",0),Static)
threading.Thread(target=server.serve_forever,daemon=True).start()
origin="http://127.0.0.1:"+str(server.server_port)
errors=[]
def exercise(b,w,h,zoom):
    ctx=b.new_context(viewport={"width":w,"height":h},locale="ko-KR",has_touch=True,reduced_motion="reduce")
    p=ctx.new_page()
    p.set_default_timeout(5000)
    requests=[]
    def guard(route):
        req=route.request
        path=req.url.removeprefix(origin)
        if req.method!="GET" or path not in ["/","/practice.js","/site.css","/boat.svg","/sail.svg","/privacy/"]:
            errors.append([req.method,req.url])
            route.abort()
        else:
            requests.append(path)
            route.continue_()
    ctx.route("**/*",guard)
    p.on("pageerror",lambda exc:errors.append(str(exc)))
    p.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" else None)
    res=p.goto(origin+"/")
    assert res.status==200 and res.headers["content-security-policy"]==headers["Content-Security-Policy"]
    if zoom:p.evaluate("document.documentElement.style.fontSize='200%'")
    def fit():
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"),(w,h,zoom)
    def shot(name):
        fit()
        if w in [320,390,1280]:p.screenshot(path=str(save/(str(w)+"-"+name+".png")),full_page=True)
    def answer(i):
        p.locator("#choices button").nth(i).tap()
        assert p.locator("[aria-pressed=true]").count()==1
    def advance():
        p.locator("#next").tap()
        fit()
    def blank():
        assert p.locator("#next").is_hidden() and p.locator("[aria-pressed=true]").count()==0
        assert p.locator("#amount").inner_text()=="답을 골라 보세요"
    blank()
    shot("before")
    n=len(requests)
    answer(2)
    assert p.locator("#amount").inner_text()=="110억 원" and "15,000" not in p.locator("body").inner_text()
    advance()
    answer(2)
    shot("price")
    advance()
    assert "17,325원" in p.locator("#explain").inner_text()
    p.locator("#explain summary").tap()
    assert "1,155원 × 15배" in p.locator("#explain").inner_text()
    shot("result")
    p.locator("#back").tap()
    p.locator("#back").tap()
    answer(0)
    advance()
    assert p.locator("#choices button").nth(2).get_attribute("aria-pressed")=="true"
    advance()
    assert "14,175원" in p.locator("#explain").inner_text()
    advance()
    blank()
    # All five responses per question, including unknown/skip, vs independent integer calculation.
    tests=0
    if w==390:
        vals=[9000000,10000000,11000000,10000000,10000000]
        for qi,pi in itertools.product(range(5),repeat=2):
            actual=p.evaluate("""([a,b])=>{
              const run=i=>{ document.querySelectorAll('#choices button')[i].click();document.querySelector('#next').click(); };
              run(a);run(b);
              document.querySelector('#explain summary').click();
              const ans=document.querySelector('#explain').innerText;
              document.querySelector('#next').click();
              return ans;
            }""",[qi,pi])
            gross=vals[qi]*[950,1000,1050,1000,1000][pi]
            expected=gross*15//10000000
            assert f'예상 한 주 가치 {expected:,}원' in actual
            assert ('잘 모르겠어요' in actual)==(3 in (qi,pi)) and ('건너뛰기' in actual)==(4 in (qi,pi))
            price=[950,1000,1050,1000,1000][pi]
            assert f'{vals[qi]//10000:,}만 봉지 × {price:,}원' in actual
            assert f'{gross//10000000:,}원 × 15배 = {expected:,}원' in actual
            for factor,fixed in [('판매량',price*15),('한 봉지 가격',vals[qi]*15//10000)]:
                prefix=factor+"만 작년과 같다면 "
                assert (prefix in actual)==(fixed!=expected)
                if fixed!=expected:
                    assert prefix+f'{fixed:,}원으로, 지금보다 {abs(expected-fixed):,}원 '+('낮아요' if expected>fixed else '높아요') in actual
            tests+=1
    answer(3)
    assert len(requests)==n and not ctx.cookies() and not ctx.storage_state()["origins"]
    assert p.evaluate("async()=>!localStorage.length&&!sessionStorage.length&&!(await indexedDB.databases()).length&&!(await navigator.serviceWorker.getRegistrations()).length")
    p.reload()
    blank()
    p.locator("footer a").tap()
    p.wait_for_url(origin+"/privacy/")
    if zoom:p.evaluate("document.documentElement.style.fontSize='200%'")
    assert "처리방침" in p.locator("h1").inner_text() and "검토용 초안" in p.locator("body").inner_text()
    fit()
    p.locator("a").first.tap()
    p.wait_for_url(origin+"/")
    blank()
    assert not errors, errors
    ctx.close()
    return {"width":w,"height":h,"doubleText":zoom,"cases":tests,"answerRequests":0,"cookies":0,"storage":0}
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium",args=["--disable-dev-shm-usage"])
    runs=[exercise(browser,*sizes) for sizes in [(390,844,False),(320,640,False),(768,1024,False),(844,390,False),(1280,800,False),(375,812,True)]]
    browser.close()
    api=pw.request.new_context()
    missing=["/engine/","/engine/studies/","/analyze/","/admin/","/api/survey","/functions/","/_headers","/.git/config","/app.js.map","/active-catalog.json","/q545/","/_next/"]
    for path in missing:
        r=api.get(origin+path)
        assert r.status==404 and r.body()==data["404.html"]
    api.dispose()
server.shutdown()
result={"bundle":digest,"browser":"Chromium","checks":runs,"blockedPaths":len(missing),"errors":errors}
(save/"checks.json").write_text(json.dumps(result,indent=2))
print(result)
