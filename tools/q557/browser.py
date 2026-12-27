"""Exercise the built guest site over loopback. No live identity or remote service."""
from playwright.sync_api import sync_playwright, expect
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
import json,threading,re,subprocess,os

def load(f):return json.loads(Path(f).read_bytes())
catalog=load("landing/lib/active-catalog.json")
issuers=load("landing/lib/company-index.json")["issuers"]
cases=["005930","271560","000660","003230","003490","272450","035420","247540","323410","471820"]
sizes=[(390,844),(320,740),(1280,800),(768,1024),(844,390),(320,810)]
class Static(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):super().__init__(*a,directory="landing/out",**kw)
    def log_message(self,*a):pass
http=ThreadingHTTPServer(("127.0.0.1",0),Static)
threading.Thread(target=http.serve_forever,daemon=True).start()
origin="http://127.0.0.1:"+str(http.server_port)
errors=[]
def test(browser,i,code):
    width,height=sizes[i%len(sizes)]
    ctx=browser.new_context(viewport={"width":width,"height":height},locale="ko-KR",has_touch=True,reduced_motion="reduce")
    p=ctx.new_page()
    p.set_default_timeout(12000)
    p.on("pageerror",lambda e:errors.append(str(e)))
    posts=[]
    def intercept(route):
        r=route.request
        if not r.url.startswith(origin+"/"):return route.abort()
        if r.url==origin+"/api/guest/v1":
            if r.method=="GET":return route.fulfill(json={"open":True,"notice":"difficulty-1"})
            body=r.post_data_json
            posts.append(body)
            if body["action"]=="withdraw":return route.fulfill(json={"status":"removed"})
            assert set(body)==set("action code digest id token notice age14 consent".split())
            assert body["age14"] and body["consent"] and body["code"]==code
            return route.fulfill(json={"status":"accepted","expires":int(body["token"][:12],16)+2592000000})
        return route.continue_()
    p.route("**/*",intercept)
    p.goto(origin+"/analyze/")
    def btn(s):return p.get_by_role("button",name=s,exact=True).first
    def fit():
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    search=p.locator("#company-search")
    if i==0:
        search.fill("갤럭시")
        expect(p.locator('ul[aria-label="검색 결과"] a').first).to_contain_text("삼성전자")
        search.fill("한")
        p.get_by_role("button",name=re.compile("곳 더 보기")).click()
        expect(p.locator('ul[aria-label="검색 결과"] a').nth(20)).to_be_focused()
    search.fill(code)
    results=p.locator('ul[aria-label="검색 결과"] a')
    expect(results).to_have_count(1)
    results.first.click()
    btn("답하러 가기").click()
    if i==5:p.evaluate("document.documentElement.style.fontSize='200%'")
    d=catalog[code]["digest"]
    study=load(f"landing/public/engine/studies/{code}-{d}.json")
    qs=[q for q in study["questions"] if q["active"]]
    for j,q in enumerate(qs):
        controls=p.get_by_role("group",name=q["question"],exact=True).get_by_role("button")
        expect(controls).to_have_count(7)
        fit()
        k=(i+j)%7
        controls.nth(k).tap()
        expect(controls.nth(k)).to_have_attribute("aria-pressed","true")
        btn("다음 질문" if j<len(qs)-1 else "내 전망 보기").click()
    step=p.get_by_role("button",name=re.compile("^(예상 한 주 가치 보기|분석 결과 보기|비교기업 고르기)$")).first
    step.wait_for()
    fit()
    peer=step.inner_text().strip()=="비교기업 고르기"
    step.click()
    if peer:btn("건너뛰기").click()
    block=p.locator("[data-guest]")
    block.wait_for()
    fit()
    assert not posts
    opts=block.locator("option")
    assert opts.count()>=len(qs)+2
    for j,q in enumerate(qs):assert opts.nth(j+1).get_attribute("value")==q["id"]
    block.locator("select").select_option(qs[0]["id"] if i%2==0 else "none")
    send=btn("동의하고 설문 보내기")
    expect(send).to_be_disabled()
    assert not posts
    if i%2==0:
        block.get_by_role("checkbox").check()
        send.click()
        expect(block).to_contain_text("접수됐어요")
        assert len(posts)==1 and posts[0]["digest"]==d and posts[0]["id"]==qs[0]["id"]
        p.reload()
        expect(p.locator("[data-guest]")).to_contain_text("접수됐어요",timeout=12000)
        btn("철회하고 삭제하기").click()
        expect(p.locator("[data-guest] select")).to_be_visible()
        assert len(posts)==2 and posts[1]==dict(action="withdraw",token=posts[0]["token"])
    else:assert not posts
    with p.expect_download(timeout=20000) as dl:
        btn("상세 리포트 PDF 받기").click()
    assert dl.value.path().read_bytes().startswith(b"%PDF-")
    btn("분석 저장").click()
    expect(p.get_by_text("보관함에 저장했어요.",exact=True)).to_be_visible()
    p.evaluate("location.hash='library'")
    btn("분석 다시 열기").click()
    btn("상세 리포트 PDF 받기").wait_for()
    assert not errors,errors
    ctx.close()
    print("browser path",i+1,width,height,"OK",flush=True)

with sync_playwright() as pw:
    b=pw.chromium.launch()
    for i,code in enumerate(cases):test(b,i,code)
    b.close()
http.shutdown()
