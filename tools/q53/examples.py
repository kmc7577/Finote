"""Download worked examples using a common answer pattern and verify the landing exercise."""
from pathlib import Path
import sys, re, json, math
import fitz
from playwright.sync_api import sync_playwright,expect

url=sys.argv[1].rstrip('/')+'/'
root=Path(sys.argv[2])
out=root/'examples'
out.mkdir(exist_ok=True)
refs=json.loads(Path('landing/lib/study-catalog.json').read_text())
def questions(code,mode):
    file=Path('landing/out/engine/studies')/(code+'-'+refs[code][mode]['digest']+'.json')
    return json.loads(file.read_text())['questions']
def compact(t):
    return re.sub(r'\s','',t)

with sync_playwright() as api:
    b=api.chromium.launch(executable_path='/usr/bin/chromium',headless=True)
    p=b.new_page(viewport={'width':390,'height':844},reduced_motion='reduce')
    p.set_default_timeout(20000)
    p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
    p.goto(url)
    def button(label):
        return p.get_by_role('button',name=label,exact=True)
    base=questions('271560','focus')
    demo=p.locator('#demo')
    rows=demo.locator('[role=group]')
    for i in range(6):
        rows.nth(0).locator('button').nth(i).click()
        for j in range(6):
            rows.nth(1).locator('button').nth(j).click()
            expected=math.prod(1+q['calibration']['rates'][k] for q,k in zip(base,(i,j)))
            expect(demo.locator('dd').last).to_have_text(f'{15000*expected:,.0f}원')
    button('다시 하기').click()
    expect(demo.locator('dd').last).to_have_text('15,000원')
    print('demo 36 + reset',flush=True)
    results=[]
    for code,symbol in [('005930','ss'),('271560','d271560')]:
        for mode in ['focus','study']:
            p.goto(url+'analyze/#'+mode+'/'+symbol)
            button('답하러 가기').click()
            qs=questions(code,mode)
            for i,q in enumerate(qs):
                p.get_by_role('group',name=q['question'],exact=True).locator('button').nth(3).click()
                button('다음 질문' if i+1<len(qs) else '내 전망 보기').click()
            button('비교기업 고르기').click()
            button('다 비슷해요').click()
            match=next(x for x in json.loads((root/mode/'joint.json').read_text()) if x['code']==code and x['index']==3)
            price=f"{match['value']:,.0f}원"
            expect(p.locator('#q-title')).to_contain_text(price,timeout=20000)
            with p.expect_download(timeout=45000) as dl:
                button('상세 리포트 PDF 받기').click()
            doc=dl.value
            name=code+'-'+mode+'.pdf'
            doc.save_as(out/name)
            with fitz.open(out/name) as pdf:
                text=compact(''.join(pg.get_text() for pg in pdf))
                assert price in text
                assert '늘거나줄어든수량' in text
                assert all(compact(q['question']) in text for q in qs)
                if mode=='study':assert '같은방향으로움직인경우' in text
                results.append(dict(example=name,pages=len(pdf),value=price,inputs=len(qs)))
                print(results[-1],flush=True)
    b.close()
    (out/'results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
