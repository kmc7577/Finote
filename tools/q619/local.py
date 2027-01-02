"""Replay a packaged beta in a disposable browser. Intercept every request locally."""
import json,sys,subprocess,os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
site=Path(sys.argv[1]).resolve()
runner=Path(__file__).with_name("local.mjs")
server=subprocess.Popen(["node",str(runner),sys.argv[2]],text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
origin="https://local.invalid"
posts=[]
def service(path,body=None):
    print(json.dumps(dict(path=path,body=body)),file=server.stdin,flush=True)
    return json.loads(server.stdout.readline())
def respond(route):
    req=route.request
    url=urlsplit(req.url)
    if url.hostname!="local.invalid":return route.abort()
    path=url.path
    if path.startswith(("/admin/","/api/")):
        status,result=service(path,req.post_data)
        if req.method=="POST":
            obj=json.loads(req.post_data)
            assert set(obj)=={"action","token","code","digest","notice","id"}
            posts.append(obj["id"])
            if len(posts)==1:return route.fulfill(status=503)
        if path.startswith("/admin/"):
            return route.fulfill(status=status,body=result,content_type="text/javascript" if path.endswith(".js") else "text/html")
        return route.fulfill(status=status,json=result)
    file=(site/path.lstrip("/")).resolve()
    if file.is_dir():file/="index.html"
    if req.method!="GET" or not file.is_relative_to(site) or not file.is_file():return route.abort()
    route.fulfill(path=file)
expect.set_options(timeout=40000)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path="/usr/bin/chromium",args=["--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND"])
    ctx=b.new_context(viewport={"width":390,"height":844},service_workers="block")
    ctx.route("**/*",respond)
    page=ctx.new_page()
    def btn(t):return page.get_by_role("button",name=t,exact=True).first
    def dashboard(state):
        page.goto(origin+"/admin/")
        expect(page.locator("#status")).to_contain_text("접수 중")
        for w in (320,768,1280):
            page.set_viewport_size(dict(width=w,height=880))
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
            if w!=1280:page.screenshot(path=Path(os.environ["TMPDIR"])/f"{state}-{w}.png")
    dashboard("empty")
    expect(page.locator("#empty")).to_be_visible()
    page.set_viewport_size(dict(width=390,height=844))
    page.goto(origin+"/analyze/#ss")
    btn("답하러 가기").click()
    for i in range(6):
        page.locator("main .naru-answers button").nth(3).click()
        btn("다음 질문" if i<5 else "내 전망 보기").click()
    btn("비교기업 고르기").click()
    page.get_by_role("group",name="비교기업 선택").locator("button").first.click()
    for label,i in [("difficulty",0),("understanding",1)]:
        box=page.locator("[data-guest="+label+"]")
        box.locator("summary").click()
        box.locator("button").nth(i).click()
        if i==0:btn("다시 보내기").click()
        expect(box).to_contain_text("설문이 접수됐어요.")
    page.reload()
    expect(page.get_by_text("설문이 접수됐어요.",exact=False)).to_have_count(2)
    assert len(posts)==3 and posts[0]==posts[1] and posts[2]=="understand:partly"
    dashboard("answered")
    expect(page.locator("#counts")).to_contain_text("난이도 1건")
    expect(page.locator("#counts")).to_contain_text("이해도 1건")
    expect(page.locator("#readout")).to_contain_text("1건")
    expect(page.locator("#rank li")).to_have_count(1)
    page.locator("#search").fill("없는기업")
    expect(page.locator("#matched")).to_contain_text("일치하는")
    expect(page.locator("#readout")).not_to_contain_text("1건")
    page.locator("#search").fill("005930")
    expect(page.locator("#rank")).to_contain_text("삼성전자")
    assert service("expire")[1]["n"]==0
    btn("새로고침").click()
    expect(page.locator("#empty")).to_be_visible()
    expect(page.locator("#rank")).not_to_contain_text("삼성전자")
    ctx.close();b.close()
server.stdin.close()
assert server.wait(timeout=10)==0
print("two answers, retry, reload, summary, filtering, 30-day purge OK")
