"""Run against a locally served dist/ in fresh browser contexts, using synthetic choices."""
import re,sys,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from subprocess import check_output
CASES=['005930','005380','004370','323410','329180','330590','000040','000050','000220','035420','000020','093380','091810','192820','090430',
       '000120','004170','012330','036570','101490','140860','161890','272450',
       '010470','133750','347740','000100','053800','000520','200470','234340','030000','001210','282330','000270',
       '080580','098120','101160','252990','058470','219130','272110','321260','424980','425420',
       '030520','002800','002700','032350','079160','253450','072870','187220','003490','009270',
       '035600','194480','067310','139480','000440','003280','007810','035720','271560','015760','128940','122990','131290','013720']
def run(browser,code,folder):
    errors=[]
    page=browser.new_page(viewport={'width':390,'height':844},has_touch=True)
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.set_default_timeout(15000)
    page.goto(sys.argv[1])
    page.locator('header [data-action=search]').tap()
    page.locator('#query').fill(code)
    page.locator('#hits .found').first.tap()
    page.locator('nav [data-value="6"]').tap()
    assert page.evaluate("active().code")==code
    main=page.locator('main')
    def check():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),code
        text=main.inner_text()
        assert not re.search('NaN|undefined|Infinity',text)
        return text
    def options():return page.locator('[data-op=choose]')
    def step(index):
        check()
        assert options().count()==7
        options().nth(index).tap()
    def go():
        if options().count():
            step(3)
            page.reload()
            check()
            assert page.evaluate('state.business[active().id].answers[Object.keys(state.business[active().id].answers)[0]]')==1
        while options().count():step(2)
    check()
    if not page.evaluate('Naru.count(active())'):
        assert '간단분석 준비 중' in check() and not options().count()
        page.reload()
        assert '간단분석 준비 중' in check() and not options().count()
        page.locator('main [data-value="0"]').tap()
        assert page.locator('#chart').count() and '간단분석 준비 중' in check()
        assert not errors,errors
        print(code,'준비 중',flush=True)
        page.close()
        return
    assert options().count()==7 and not page.locator('.biz-metrics,.naru-result').count()
    if code=='005930':
        step(0)
        page.locator('[data-op=move]').first.tap()
    go()
    item=page.locator('#business-report')
    raw=check()
    title=page.locator('.written-result').inner_text()
    if code in ('192820','161890'):
        assert '생산을 맡기는 브랜드 수' in raw and '1.05 × 1 × 1 × 1' in raw
        assert '고객사에 납품할 수량' not in raw
    if code=='012330':assert '모델 수' in raw and '모델 하나' in raw
    if code=='000120':assert '배송 횟수' in raw and '운반하는 짐의 양' not in raw
    checks={'080580':'공장에서 쓰는 제품','005380':'별도 매출','000270':'별도 매출','000020':'판콜 57,858백만 원','000040':'주식의 총수 현황','030000':'일반서비스','053800':'사용권 가격',
            '000520':'취급처 수','200470':'개당 가공료','234340':'가게 수',
            '001210':'조명 제품','282330':'장바구니당 개수','030520':'부서별 사용권 수','002800':'수령 횟수',
            '002700':'판매점별 모델 수','032350':'예약당 인원','079160':'영화표','253450':'작품별 회차 수',
            '072870':'과목별 강좌 수','187220':'제품별 시험 횟수','009270':'자회사 다른 주주 몫',
            '007810':'거래소 목록','035720':'대표 품목을 확인하지 못해','003490':'95.02%','128940':'73.34%',
            '032350':'13.64%','122990':'공장에서 쓰는 제품','131290':'공장에서 쓰는 제품','013720':'일회성'}
    if code in checks:assert checks[code] in raw,(code,checks[code])
    print(code,title,flush=True)
    page.locator('[data-op=save]').tap()
    page.reload()
    assert page.evaluate('webBackup.validate(webBackup.decode(webBackup.encode(state)))')
    assert page.evaluate('state.visualReports[0].model.headline')==title
    for width,height in [(320,640),(844,390),(768,1024)]:
        page.set_viewport_size({'width':width,'height':height})
        check()
    page.evaluate("document.documentElement.style.fontSize='200%'")
    check()
    page.evaluate("document.documentElement.style.fontSize=''")
    with page.expect_download() as download:
        page.locator('.finote-pdf').tap()
    pdf=folder/(code+'.pdf')
    download.value.save_as(pdf)
    assert pdf.read_bytes().startswith(b'%PDF')
    txt=check_output(['pdftotext',str(pdf),'-']).decode()
    compact=lambda s:re.sub(r'\s+','',s)
    assert compact(title) in compact(txt),(code,txt[:130])
    assert '원문' in txt and '나루' in txt and '반영후' in compact(txt)
    if code in checks:assert compact(checks[code]) in compact(txt),(code,checks[code])
    if '조화평균' in raw:
        assert '조화평균' in compact(txt)
        assert '12개월' in compact(txt)
    if code in ('000040','272450'):assert '손실도커져요' in compact(txt)
    if code in ('192820','161890'):
        assert '생산을맡기는브랜드수' in compact(txt)
        assert '1.05×1×1×1' in compact(txt)
    if '조금 늘어요' in raw:assert '조금늘어요' in compact(txt)
    assert page.locator('.naru-feedback input').count()==page.evaluate('Naru.count(active())+1')
    page.locator('.naru-feedback input').first.tap()
    page.locator('.naru-feedback [type=submit]').tap()
    assert '외부로 보내지 않았어요' in page.locator('.naru-feedback [role=status]').inner_text()
    page.locator('[data-op=edit]').first.tap()
    step(2)
    assert page.locator('.written-result').inner_text()!=title
    if page.locator('[data-op=move]').count():
        page.locator('[data-op=move]').first.tap()
        step(5)
        while options().count():step(2)
        assert '답하지 않음' in check()
        page.locator('[data-op=move]').first.tap()
        go()
        assert page.locator('.written-result').inner_text()==title
    if code=='005930':
        page.locator('[data-op=edit]').last.tap()
        page.locator('[data-op=method]').last.tap()
        step(3)
        assert '간단분석 · PER' in check()
        assert '업종 배수 × 1.1' in check()
        assert page.evaluate('state.business.ss.answers.V2===undefined')
        page.locator('[data-op=edit]').last.tap()
        page.locator('[data-op=method]').first.tap()
        step(2)
        assert page.locator('.written-result').inner_text()==title
    page.locator('header [data-value="5"]').tap()
    page.locator('[data-action=open-visual-report]').first.tap()
    assert page.locator('#saved-image-report .written-result').inner_text()==title
    assert not errors,errors
    page.close()
with sync_playwright() as pw,tempfile.TemporaryDirectory() as tmp:
    browser=pw.chromium.launch(executable_path=sys.argv[2] if len(sys.argv)>2 else None)
    for code in (sys.argv[3:] or CASES):run(browser,code,Path(tmp))
    browser.close()
