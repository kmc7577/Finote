"""Exercise the built guest site over loopback. No live identity or remote service."""
from playwright.sync_api import sync_playwright, expect
from urllib.request import urlopen,Request
from urllib.error import HTTPError
from concurrent.futures import ThreadPoolExecutor
import time, socket, secrets, shutil
from pathlib import Path
from tempfile import TemporaryDirectory
import json,re,subprocess,os,math
import fitz

def load(f):return json.loads(Path(f).read_bytes())
beta=os.environ.get("NEXT_PUBLIC_NARU_BETA")=="1"
catalog=load("landing/lib/active-catalog.json")
issuers=load("landing/lib/company-index.json")["issuers"]
cases=["005930","271560","000660","003230","003490","272450","035420","247540","323410","471820"]
sizes=[(390,844),(320,740),(1280,800),(768,1024),(844,390),(320,810)]
ipad=os.environ.get("NARU_IPAD")=="1"
focus={k:(d,v) for k,d,v in re.findall(r'"(\d{6})": \["(\w+)", "([^"]+)"\]',Path("landing/lib/analysis-focus.ts").read_text())}
assert len(focus)==41
errors=[]
checked=Path(os.environ["NARU_BROWSER_RESULTS"])
checked.mkdir(parents=True,exist_ok=True)
reference={(r["code"],r["index"]):r for r in load(os.environ["NARU_JOINT"])}
assert len(reference)==800
def launch(pw):
    global ipad_ua
    ipad_ua=pw.devices["iPad (gen 7)"]["user_agent"]
    if ipad:return pw.webkit.launch(executable_path=pw.webkit.executable_path)
    return pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
def call(path="/api/guest/v1",body=None,status=200,admin=False,source=None):
    headers={"Origin":source or origin,"Content-Type":"application/json"}
    if admin:headers["Authorization"]="Bearer "+key
    req=Request(origin+path,headers=headers,data=None if body is None else json.dumps(body).encode())
    try:resp=urlopen(req,timeout=10)
    except HTTPError as error:resp=error
    with resp:
        assert resp.status==status,(path,resp.status,status)
        assert "no-store" in resp.headers.get("Cache-Control","")
        return json.load(resp)
def server_checks():
    assert call()["open"]
    for path in ("/api/admin/summary","/admin/","/admin/summary.js"):call(path,status=403)
    version=catalog["005930"]["digest"]
    q=next(q["id"] for q in load(f"landing/public/engine/studies/005930-{version}.json")["questions"] if q["active"])
    def token():return format(int(time.time()*1000),"012x")+secrets.token_hex(26)
    save=dict(action="save",token=token(),notice="difficulty-2" if beta else "difficulty-1",age14=True,consent=True,code="005930",digest=version,id=q)
    def stats():return call("/api/admin/summary",admin=True)
    assert stats()["total"]==0
    for wrong in (dict(age14=False),dict(consent=False),dict(memo="x"),dict(code="999999"),dict(id="obsolete"),dict(digest="old"),dict(notice="old")):
        call(body={**save,**wrong},status=400)
    call(body=save,status=403,source="https://example.org")
    call(body=save,status=403,source="null")
    revoked=dict(save,token=token())
    def remove(item):return call(body=dict(action="withdraw",token=item["token"]))
    remove(revoked)
    call(body=revoked,status=409)
    assert call(body=save)==call(body=save)
    call(body=dict(save,id="none"),status=409)
    other=dict(save,token=token())
    none=dict(other,id="none",token=token())
    call(body=none)
    call(body=other)
    v=stats()
    assert (v["total"],v["none"],v["companies"][0]["questions"][0]["n"])==(3,1,2)
    assert save["token"] not in str(v) and "received" not in str(v)
    with sync_playwright() as pw:
        b=launch(pw)
        a=b.new_page(viewport={"width":320,"height":720})
        a.goto(origin+"/")
        expect(a.locator("#hero-title")).to_contain_text("기업의 가치")
        a.get_by_role("link",name="분석 기록과 설문 안내",exact=True).click()
        expect(a.get_by_role("heading",name="철회하려면")).to_be_visible()
        if beta:
            expect(a.locator("main")).to_contain_text("개인정보 처리방침")
            a.get_by_role("link",name="기업별 자료 출처와 이용 안내").click()
            expect(a.locator("details")).to_have_count(200)
            a.locator("#c005930 summary").click()
            expect(a.locator("#c005930")).to_contain_text("ECOS")
            assert a.evaluate("document.documentElement.scrollWidth<=innerWidth")
            a.get_by_role("link",name="기업분석으로",exact=True).click()
        else:a.get_by_role("link",name="나루 기업분석으로 돌아가기").click()
        expect(a.locator("#company-search")).to_be_visible()
        a.set_extra_http_headers({"Authorization":"Bearer "+key})
        a.goto(origin+"/admin/")
        expect(a.locator("#counts")).to_contain_text("현재 버전 3건")
        expect(a.locator("#rank")).to_contain_text("66.7%")
        a.locator("#search").fill("오리온")
        expect(a.locator("#matched")).to_contain_text("일치하는 응답이 없어요")
        a.locator("#search").fill("005930")
        expect(a.locator("#rank")).to_contain_text("삼성전자")
        assert a.evaluate("document.documentElement.scrollWidth<=innerWidth")
        for item in (save,none,other):remove(item)
        a.locator("#refresh").click()
        expect(a.locator("#counts")).to_contain_text("현재 버전 0건")
        b.close()
    assert stats()["total"]==0
    print("local D1, application, admin, refusal, retry and withdrawal OK",flush=True)
def test(browser,i,code,hold=False):
    width,height=((810,1080) if i%2==0 else (1080,810)) if ipad else sizes[i%len(sizes)]
    ctx=browser.new_context(**({"is_mobile":True,"device_scale_factor":2,"user_agent":ipad_ua} if ipad else {}),viewport={"width":width,"height":height},locale="ko-KR",has_touch=True,reduced_motion="reduce")
    p=ctx.new_page()
    p.set_default_timeout(30000)
    p.on("pageerror",lambda e:errors.append(str(e)))
    def track_response(r):
        if r.status>=400 and r.url.startswith(origin+"/engine/"):
            errors.append((r.status,r.url.split("/engine/")[1].split("/")[0]))
    p.on("response",track_response)
    posts=[]
    def intercept(route):
        r=route.request
        if not r.url.startswith(origin+"/"):return route.abort()
        if r.url==origin+"/api/guest/v1":
            if r.method=="POST":
                headers=r.all_headers()
                assert headers.get("origin")==origin, "Origin not preserved"
                assert headers.get("referer","") in ("",origin,origin+"/"), "Unexpected referrer path"
                body=r.post_data_json
                posts.append(body)
                if body["action"]=="save":
                    assert set(body)==set("action code digest id token notice age14 consent".split())
                    assert body["age14"] and body["consent"] and body["code"]==code
        return route.continue_()
    p.route("**/*",intercept)
    p.goto(origin+"/analyze/")
    def btn(s):return p.get_by_role("button",name=s,exact=True).first
    def fit():
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    search=p.locator("#company-search")
    expect(p.locator('ul[aria-label="제품별 분석 기업"] a')).to_have_count(200)
    if i==0:
        search.fill("갤럭시")
        expect(p.locator('ul[aria-label="검색 결과"] a').first).to_contain_text("삼성전자")
        search.fill("0")
        p.get_by_role("button",name=re.compile("곳 더 보기")).click()
        expect(p.locator('ul[aria-label="검색 결과"] a').nth(20)).to_be_focused()
    search.fill(code)
    results=p.locator('ul[aria-label="검색 결과"] a')
    expect(results).to_have_count(1)
    results.first.click()
    if code in focus:
        digest,copy=focus[code]
        assert catalog[code]["digest"]==digest
        expect(p.locator("main")).to_contain_text(copy)
        if code in ("271560","094820"):p.screenshot(path=checked/(code+"-intro.png"))
    btn("답하러 가기").click()
    if not ipad and i%6==5:p.evaluate("document.documentElement.style.fontSize='200%'")
    d=catalog[code]["digest"]
    study=load(f"landing/public/engine/studies/{code}-{d}.json")
    qs=[q for q in study["questions"] if q["active"]]
    for j,q in enumerate(qs):
        controls=p.get_by_role("group",name=q["question"],exact=True).get_by_role("button")
        expect(controls).to_have_count(7)
        fit()
        k=(0,1,3,4)[i%4]
        if j==0 and i<10:
            for edge in [5,6,2]:
                controls.nth(edge).tap()
                expect(controls.nth(edge)).to_have_attribute("aria-pressed","true")
        controls.nth(k).tap()
        expect(controls.nth(k)).to_have_attribute("aria-pressed","true")
        btn("다음 질문" if j<len(qs)-1 else "내 전망 보기").click()
    step=p.get_by_role("button",name=re.compile("^(예상 한 주 가치 보기|분석 결과 보기|비교기업 고르기)$")).first
    step.wait_for()
    fit()
    lesson=p.locator("details[data-method-lesson]").first
    if hold:expect(p.locator("main")).to_contain_text(reference[code,k]["blocked"])
    else:expect(lesson).to_have_attribute("open","")
    if i<10:
        lesson.locator("summary").click()
        expect(lesson).not_to_have_attribute("open","")
    if i in (0,1,3,5):p.screenshot(path=checked/(code+"-forecast.png"))
    peer=step.inner_text().strip()=="비교기업 고르기"
    step.click()
    if peer:
        buttons=p.get_by_role("group",name="비교기업 선택").get_by_role("button")
        expect(buttons).to_have_count(len(study["peerProfile"]["peers"])+2)
        fit()
        m=study["peerProfile"]["methods"][study["recommended"]]
        if m["common"]<6:
            expect(p.locator("main")).to_contain_text("말에만" if m["common"]==1 else "말의 자료만")
            if code in ("002390","163280"):p.screenshot(path=checked/(code+"-peer.png"),full_page=True)
        if i%2==0:
            buttons.first.click()
            btn("상세 리포트 PDF 받기").wait_for()
            p.get_by_text("평가법과 비교 기준 자세히 보기",exact=True).click()
            btn("선택 취소").click()
            expect(btn("선택 취소")).to_have_count(0)
        else:btn("건너뛰기").click()
    block=p.locator("[data-guest]")
    block.wait_for()
    fit()
    assert not posts
    assert "NaN" not in p.locator("main").inner_text() and "undefined" not in p.locator("main").inner_text()
    expected=reference[code,k]
    if hold:
        assert code=="376290" and k==0 and expected["value"] is None
        reason=expected["blocked"]
        assert "주당배당이 0원" in reason
        expect(p.locator("#q-title")).to_contain_text("실적 전망까지 계산했어요")
        expect(p.locator("main")).to_contain_text(reason)
        p.screenshot(path=checked/"hold.png")
        with p.expect_download(timeout=30000) as dl:
            btn("상세 리포트 PDF 받기").click()
        with fitz.open(dl.value.path(),filetype="pdf") as pdf:
            report="".join("".join(page.get_text().split()) for page in pdf)
            assert code in report and "".join(reason.split()) in report
            assert "계산보류" in report and all(s not in report for s in ("NaN","undefined","Infinity"))
            dl.value.save_as(checked/"hold.pdf")
        btn("분석 저장").click()
        expect(p.get_by_text("보관함에 저장했어요.",exact=True)).to_be_visible()
        p.evaluate("location.hash='library'")
        btn("분석 다시 열기").click()
        expect(p.locator("#q-title")).to_contain_text("실적 전망까지 계산했어요")
        expect(p.locator("main")).to_contain_text(reason)
        assert not errors and not posts
        ctx.close()
        print("376290 dividend hold: web + PDF + reopen OK",flush=True)
        return
    assert expected["value"] is not None and not expected["blocked"],code
    value=f'{math.floor(expected["value"]+.5):,}원'
    expect(p.locator("#q-title")).to_contain_text(value,timeout=15000)
    if i in (0,1,3,5):p.screenshot(path=checked/(code+"-result.png"))
    opts=block.locator("option")
    assert opts.count()>=len(qs)+2
    for j,q in enumerate(qs):assert opts.nth(j+1).get_attribute("value")==q["id"]
    block.locator("select").select_option(qs[0]["id"] if i%2==0 else "none")
    expect(block).to_contain_text("선택한 설문 응답을 30일간 보관해요")
    expect(block).to_contain_text("분석 결과와 메모는 보내지 않아요")
    assert block.locator("details").count()==0
    if i==0:
        block.scroll_into_view_if_needed()
        block.screenshot(path=checked/"optional-survey.png")
        with p.expect_popup() as opened:
            block.get_by_role("link",name=re.compile("수집 항목과 철회 방법")).click()
        info=opened.value
        info.wait_for_url(origin+"/privacy/#survey")
        expect(info.locator("#survey")).to_be_in_viewport()
        expect(info.locator("main")).to_contain_text("임시 키")
        info.close()
        block.get_by_role("checkbox").check()
        block.locator("select").select_option("none")
        expect(block.get_by_role("checkbox")).not_to_be_checked()
        block.locator("select").select_option(qs[0]["id"])
    send=btn("동의하고 설문 보내기")
    expect(send).to_be_disabled()
    assert not posts
    if i<10 and i%2==0:
        block.get_by_role("checkbox").check()
        send.click()
        expect(block).to_contain_text("접수됐어요")
        assert len(posts)==1 and posts[0]["digest"]==d and posts[0]["id"]==qs[0]["id"]
        p.reload()
        expect(p.locator("[data-guest]")).to_contain_text("접수됐어요",timeout=30000)
        p.evaluate("() => {const now=Date.now();Date.now=()=>now+31*86400000;window.dispatchEvent(new Event('storage'));}")
        btn("철회하고 삭제하기").click()
        expect(p.locator("[data-guest] select")).to_be_visible()
        expect(p.locator("[data-guest]")).to_contain_text("설문을 철회했어요")
        p.reload()
        p.locator("[data-guest] select").wait_for()
        assert len(posts)==2 and posts[1]==dict(action="withdraw",token=posts[0]["token"])
    else:assert not posts
    with p.expect_download(timeout=20000) as dl:
        btn("상세 리포트 PDF 받기").click()
    with fitz.open(dl.value.path(),filetype="pdf") as pdf:
        report=re.sub(r"\s+","","".join(page.get_text() for page in pdf))
        if beta:
            for table in set(re.findall(r"\b[0-9]{3}Y[0-9]{3}\b",json.dumps([q["calibration"] for q in qs],ensure_ascii=False))):
                assert table in report
        assert code in report and value in report and "예상한주가치" in report,(code,value)
        assert all(re.sub(r"\s+","",q["question"]) in report for q in qs),code
        assert all(label not in report for label in ("NaN","undefined","Infinity","동의하고설문보내기"))
        if code in focus: assert "".join(focus[code][1].split()) in report,code
        if peer and m["common"]<6: assert ("말에만" if m["common"]==1 else "말의자료만") in report,code
        pages=len(pdf)
        if i<10 or code=="002390":dl.value.save_as(checked/(code+".pdf"))
    btn("분석 저장").click()
    expect(p.get_by_text("보관함에 저장했어요.",exact=True)).to_be_visible()
    p.evaluate("location.hash='library'")
    btn("분석 다시 열기").click()
    btn("상세 리포트 PDF 받기").wait_for()
    expect(p.locator("#q-title")).to_contain_text(value)
    fit()
    assert not errors,errors
    (checked/(code+".json")).write_text(json.dumps(dict(code=code,questions=len(qs),width=width,height=height,peer=peer,choice=k,value=value,pages=pages,reopened=True)))
    ctx.close()
    print("browser path",i+1,width,height,"OK",flush=True)

def batch(items):
    with sync_playwright() as pw:
        b=launch(pw)
        for i,code in items:
            try:test(b,i,code)
            except Exception:
                print("browser failed",code,"iPad" if ipad else sizes[i%len(sizes)],flush=True)
                raise
        b.close()
    if items:print("browser batch",items[-1][0]+1,"OK",flush=True)
    return len(items)

with TemporaryDirectory() as tmp:
    folder=Path(tmp)/"test"
    subprocess.run(["python3","-B","tools/q569/prepare.py",str(folder),"--local"] if beta else ["node","tools/q557/prepare.mjs",str(folder)],check=True)
    key=secrets.token_hex(32)
    (folder/".dev.vars").write_text("LOCAL_ADMIN_KEY="+key+"\n")
    env=dict(HOME=tmp,PATH=os.environ["PATH"],CI="1",WRANGLER_SEND_METRICS="false")
    cli=[shutil.which("wrangler")]
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
        origin="http://127.0.0.1:"+port
    subprocess.run(cli+["d1","execute","DB","--local","--file","schema.sql"],cwd=folder,env=env,check=True,stdout=subprocess.DEVNULL)
    with subprocess.Popen(cli+["dev","--local","--ip","127.0.0.1","--port",port,"--inspector-port","0","--test-scheduled"],cwd=folder,env=env,stdout=subprocess.DEVNULL) as proc:
        try:
            for _ in range(120):
                if proc.poll()!=None:raise RuntimeError("Worker unavailable")
                try:
                    if call()["open"]:break
                except OSError:pass
                time.sleep(.5)
            server_checks()
            if ipad or os.environ.get("NARU_FOCUS")=="1":
                sample=cases+["002390","163280","094820","034220","413630","101360","474650","125020"]
                batch([(i,c) for i,c in enumerate(sample) if not (checked/(c+".json")).exists()])
                assert call("/api/admin/summary",admin=True)["total"]==0
                print("WebKit iPad" if ipad else "Chromium focus",len(sample),"OK")
                raise SystemExit(0)
            with sync_playwright() as pw:
                b=launch(pw)
                test(b,12,"376290",hold=True)
                b.close()
            if os.environ.get("NARU_HOLD_ONLY")=="1":raise SystemExit(0)
            batch([(i,c) for i,c in enumerate(cases) if not (checked/(c+".json")).exists()])
            rest=list(enumerate(sorted(set(catalog)-set(cases)),10))
            rest=[(i,c) for i,c in rest if not (checked/(c+".json")).exists()]
            with ThreadPoolExecutor(max_workers=2) as pool:
                counts=list(pool.map(batch,[rest[j:j+10] for j in range(0,len(rest),10)]))
            assert {f.stem for f in checked.glob("??????.json")}==set(catalog)
            assert call("/api/admin/summary",admin=True)["total"]==0
            print("Chromium 200/200 + 200 PDF + save/reopen OK")
        finally:
            proc.terminate()
