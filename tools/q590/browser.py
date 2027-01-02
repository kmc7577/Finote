"""Local Chromium smoke test. Pass the generated report folder, after reports.cjs and the static build."""
import functools, http.server, json, os, re, sys, threading
from pathlib import Path
import fitz
from playwright.sync_api import expect
from playwright.sync_api import sync_playwright

root = Path(os.getenv("SITE", "landing/out"))
catalog = json.loads(Path("landing/lib/active-catalog.json").read_text())
folder = Path(sys.argv[1])
expected = {row["tag"]:row for row in json.loads((folder/"checks.json").read_text())}
dest = folder/"downloads"
dest.mkdir(exist_ok=True)
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass
server = http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Handler,directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = "http://127.0.0.1:"+str(server.server_port)
base = os.getenv("LOCAL_REPORT_SITE",origin)
assert re.fullmatch(r"http://127[.]0[.]0[.]1:[0-9]+(?:/[a-z0-9]+)?",base)
origin = "/".join(base.split("/")[:3])
mode=os.getenv("TEST_SURVEY")
requests=[]
def survey(route):
    import time
    now=int(time.time()*1000)
    if route.request.method=="GET":
        return route.fulfill(json=dict(open=True,now=now,notice="survey-5"))
    requests.append(route.request.post_data_json)
    if len(requests)==1:
        return route.fulfill(status=503)
    route.fulfill(json=dict(status="accepted",expires=now+30*86400000))

def check_survey():
    if mode=="local":
        control=p.locator("#hard-question")
        expect(control).to_be_enabled()
        p.locator("#understanding").select_option(index=2)
        expect(p.get_by_text("결과는 알겠지만 이유가 헷갈려요",exact=True)).to_be_visible()
        selected=control.select_option(index=1)
        expect(control).to_be_disabled()
        expect(button("응답 지우기")).to_have_count(0)
        p.reload()
        expect(control).to_be_disabled()
        assert control.input_value()==selected[0]
        expect(p.get_by_text("결과는 알겠지만 이유가 헷갈려요",exact=True)).to_be_visible()
    elif mode=="guest":
        box=p.locator("[data-guest=difficulty]")
        box.locator("summary").click()
        box.locator("button").first.click()
        button("다시 보내기").click()
        expect(box).to_contain_text("설문이 접수됐어요.")
        assert len(requests)==2 and requests[0]==requests[1]
        assert requests[0]["notice"]=="survey-5"
        second=p.locator("[data-guest=understanding]")
        second.locator("summary").click()
        expect(second.locator("button")).to_have_count(4)
        second.locator("button").nth(1).click()
        expect(second).to_contain_text("설문이 접수됐어요.")
        assert len(requests)==3 and requests[2]["id"]=="understand:partly"
        assert requests[2]["token"]!=requests[0]["token"]
        p.reload()
        expect(box).to_contain_text("설문이 접수됐어요.")
        expect(box.locator("button")).to_have_text(["이 답이 만든 차이 다시 보기"])
        box.locator("button").click()
        expect(p.locator("#impact-list")).to_have_attribute("open","")
        assert p.evaluate("document.activeElement.id")=="impact-"+requests[0]["id"]
        expect(second).to_contain_text("결과는 알겠지만 이유가 헷갈려요")
        expect(second.locator("button")).to_have_text(["실적에서 한 주 가치까지 다시 보기"])
        second.locator("button").click()
        expect(p.locator("#value-details")).to_have_attribute("open","")
        assert len(requests)==3
    print("survey OK",mode,flush=True)

def button(label):
    return p.get_by_role("button",name=label,exact=True).first

def download(tag):
    with p.expect_download(timeout=60000) as pending:
        button("PDF 내려받기").click()
    filename = dest/(tag+".pdf")
    pending.value.save_as(filename)
    row = expected[tag]
    amount = f"{int(row['value']+.5):,}원"
    assert amount in p.locator("main").inner_text().replace(" ",""), amount
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    with fitz.open(filename) as doc, fitz.open(folder/(tag+".pdf")) as ref:
        assert len(doc)==len(ref)
        assert amount in doc[0].get_text().replace(" ","")
        for i,page in enumerate(doc):
            def normalize(x):
                return re.sub(r'20\d\d\.\d\d\.\d\d', 'DATE', ''.join(x.get_text().split()))
            assert normalize(page)==normalize(ref[i]), (tag,i)
        print(tag,amount,len(doc),flush=True)

def test(tag,answers,width):
    code=expected[tag]["code"]
    p.set_viewport_size(dict(width=width,height=844))
    route="ss" if code=="005930" else "d"+code
    p.goto(base+"/analyze/#"+route,wait_until="domcontentloaded")
    # A previous scenario in this disposable tab can have answered this company.
    start=button("답하러 가기")
    reset=button("새로 시작")
    start.or_(reset).first.wait_for()
    if reset.is_visible():
        p.once("dialog",lambda dialog:dialog.accept())
        reset.click()
    else:
        start.click()
    digest=catalog[code]["digest"]
    data=json.loads((root/"engine/studies"/(code+"-"+digest+".json")).read_text())
    qs=[q for q in data["questions"] if q["active"]]
    for i,q in enumerate(qs):
        choice=answers[i%len(answers)]
        p.get_by_role("group",name=q["question"],exact=True).locator("button").nth(choice).click()
        button("다음 질문" if i+1<len(qs) else "내 전망 보기").click()
    p.locator("main [data-method-lesson]").first.wait_for()
    if tag==("snack" if "snack" in expected else "orion"):
        lesson=p.locator("[data-method-lesson=per]").first
        expect(lesson.locator("[data-example-result]")).to_be_visible()
        lesson.locator("..").screenshot(path=dest/"intro.png")
    if button("비교기업 고르기").is_visible():
        button("비교기업 고르기").click()
        if tag in ("memory","air","005930","271560") or tag.startswith("basis-"):
            p.get_by_role("group",name="비교기업 선택").locator("button").first.click()
        else:
            button("건너뛰기").click()
    else:
        button("예상 한 주 가치 보기").click()
    if not tag.startswith("debt-"):
        download(tag)
    if mode and tag=="orion":check_survey()
    if tag in ("samsung","memory") or tag.startswith("debt-"):
        control=p.locator("#method-dcf")
        if not control.is_visible():
            p.get_by_text("다른 평가법으로 보기",exact=True).first.click()
        control.click()
        p.locator("button[aria-pressed=true] #method-dcf").wait_for(state="attached")
        download("dcf" if tag=="samsung" else "memory-dcf" if tag=="memory" else tag)
    p.goto("about:blank")

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"))
    p=browser.new_page(reduced_motion="reduce")
    p.route("**/*",lambda r:r.continue_() if r.request.url.startswith(origin+"/") else r.abort())
    if mode=="guest":p.route("**/api/guest/v1",survey)
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)[:120]))
    p.set_default_timeout(50000)
    expect.set_options(timeout=45000)
    try:
        if "memory" in expected:
            # Same alternating assumptions and first peer as the mobile comparison.
            test("005930",[3,1],390)
            test("271560",[3,1],390)
            test("memory",[3,2,3,4,5,6],390)
            test("air",[3,4,1,5],1280)
            test("snack",[3,1],768)
            for code in ("006910","031980","050960"):
                test("debt-"+code,[2],390)
        if "basis-050120" in expected:
            for code in ("050120","189690","217590"):
                test("basis-"+code,[3,1],390)
        else:
            test("orion",[3],390)
            test("samsung",[3],768)
            test("bank",[5,6],320)
            test("only",[3,2],1280)
        p.goto(base+"/analyze/#learn")
        lessons=p.locator("[data-method-lesson]")
        expect(lessons).to_have_count(16)
        expect(lessons.locator("button,input,select")).to_have_count(0)
        for width in (320,390,768,1280):
            p.set_viewport_size(dict(width=width,height=850))
            for lesson in lessons.all():
                lesson.locator("summary").click()
                expect(lesson.locator("[data-example-result]")).to_be_visible()
                assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
                lesson.locator("summary").click()
        print("16 x 4 OK",flush=True)
        assert not errors,errors
    except Exception:
        print(p.url,p.locator("body").inner_text()[-520:],errors)
        raise
    finally:
        browser.close()
        server.shutdown()
