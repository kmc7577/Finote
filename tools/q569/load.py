"""Check loopback throughput, dashboard counters and public notices without a live account."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from playwright.sync_api import sync_playwright
import json,os,secrets,shutil,socket,subprocess,sys,time
if not __debug__:raise SystemExit("Assertions required")
src,out=map(lambda x:Path(x).resolve(),sys.argv[1:])
def read(p):return json.loads(p.read_bytes())
with TemporaryDirectory() as tmp:
    work=Path(tmp)/"worker"
    shutil.copytree(src,work)
    cfg=read(work/"wrangler.example.json")
    cfg.update(name="naru-local-569",vars=dict(STAGE="rehearsal",RELEASE="local",SURVEY_ENABLED="1"))
    cfg.pop("ratelimits")
    (work/"wrangler.json").write_text(json.dumps(cfg))
    key=secrets.token_hex(32)
    (work/".dev.vars").write_text("LOCAL_ADMIN_KEY="+key+"\n")
    env=dict(HOME=tmp,PATH=os.environ["PATH"],CI="1",WRANGLER_SEND_METRICS="false")
    def call(path="/api/guest/v1",body=None,admin=False,status=200):
        headers={"Origin":origin,"Content-Type":"application/json"}
        if admin:headers["Authorization"]="Bearer "+key
        req=Request(origin+path,data=None if body is None else json.dumps(body).encode(),headers=headers)
        try:r=urlopen(req,timeout=15)
        except HTTPError as e:r=e
        with r:
            assert r.status==status,(r.status,status)
            assert "no-store" in r.headers.get("Cache-Control","")
            return json.load(r)
    def respond(b):
        t=time.monotonic()
        call(body=b)
        return round(1000*(time.monotonic()-t))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
        origin="http://127.0.0.1:"+port
    def check():
        for _ in range(90):
            try:
                if call()["open"]:break
            except OSError:pass
            time.sleep(.5)
        else:raise RuntimeError("Local worker unavailable")
        path="/api/admin/summary"
        call(path,status=403)
        assert call(path,admin=True)["total"]==0
        a=read(next((work/"site/engine/studies").glob("005930-*.json")))
        q=next(x["id"] for x in a["questions"] if x["active"])
        data=[dict(action="save",code=a["code"],digest=a["inputDigest"],age14=True,consent=True,notice="difficulty-2",
                   id=q if i%2 else "none",token=format(int(time.time()*1000),"012x")+secrets.token_hex(26)) for i in range(20)]
        with ThreadPoolExecutor(max_workers=20) as pool:
            latency=sorted(pool.map(respond,data))
            summary=call(path,admin=True)
            assert summary["total"]==20 and len(summary["companies"])==1
            assert not any(d["token"] in json.dumps(summary) for d in data)
            removed=list(pool.map(respond,[dict(action="withdraw",token=d["token"]) for d in data]))
            assert len(removed)==20 and call(path,admin=True)["total"]==0
        with sync_playwright() as pw:
            b=pw.chromium.launch(executable_path="/usr/bin/chromium")
            outside=set()
            def handle(rt):
                if rt.request.url.startswith(origin+"/"):rt.continue_()
                else:
                    outside.add(rt.request.url.split("/")[2])
                    rt.abort()
            for w in (320,390,810,1280):
                page=b.new_page(viewport=dict(width=w,height=844))
                page.route("**/*",handle)
                for p in ("/","/analyze/","/privacy/","/sources/"):
                    resp=page.goto(origin+p,wait_until="networkidle")
                    assert resp.status==200
                    assert "noindex" in resp.headers["x-robots-tag"]
                    assert "frame-ancestors 'none'" in resp.headers["content-security-policy"]
                    if p=="/sources/":
                        assert page.locator("details").count()==200
                        page.locator("#c323410 summary").click()
                        assert "NICE" in page.locator("#c323410").inner_text()
                        assert page.locator("#c323410 a[href*='10095267']").is_visible()
                        page.locator("#c005930 summary").click()
                        assert page.locator("#c005930 a").first.is_visible()
                    if p=="/privacy/":
                        assert page.get_by_text("개인정보 처리방침",exact=True).is_visible()
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),(p,w)
                    if w==390 and p in ("/sources/","/privacy/"):
                        page.screenshot(path=out/(p.strip("/")+".png"))
                page.close()
            b.close()
            assert not outside,outside
        print(json.dumps(dict(local=True,accepted=20,withdrawn=20,remaining=0,saveP95ms=latency[18],viewports=4,paths=4,external=0)))
    subprocess.run(["wrangler","d1","execute","DB","--local","--file","schema.sql"],cwd=work,env=env,check=True,stdout=subprocess.DEVNULL)
    with subprocess.Popen(["wrangler","dev","--local","--ip","127.0.0.1","--port",port,"--inspector-port","0"],cwd=work,env=env,stdout=subprocess.DEVNULL) as proc:
        try:check()
        finally:proc.terminate()
