"""Fresh context only. Cross-version survey, storage failure, mixed answers and PDF."""
import sys,json,re
from urllib.parse import urlsplit
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import fitz
url=sys.argv[1].rstrip('/')+'/analyze/'
assert urlsplit(url).hostname in ('127.0.0.1','localhost')
o=Path(sys.argv[2])
cat=json.loads(Path('landing/lib/q517-catalog.json').read_text())
old=cat['005930']['digest']
oldkey='naru-feedback-v1-005930:'+old
olddata=json.loads(Path(f'landing/out/engine/studies/005930-{old}.json').read_text())
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium')
    ctx=b.new_context(viewport={'width':621,'height':841},has_touch=True,is_mobile=True,reduced_motion='reduce')
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url.split('/analyze/')[0]+'/') else r.abort())
    page=ctx.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_default_timeout(30000)
    def btn(s):
        return page.get_by_role('button',name=s,exact=True)
    page.goto(url+'#ss')
    # Emulate a valid previous-version response without any private browser data.
    page.evaluate("([k,v])=>localStorage.setItem(k,JSON.stringify(v))",[oldkey,{'id':'none','text':'삼성전자 (005930) · 어려운 질문은 없었어요'}])
    btn('답하러 가기').tap()
    for i,q in enumerate(olddata['questions']):
        g=page.get_by_role('group',name=q['question'],exact=True)
        g.wait_for()
        if i==3:
            t=g.inner_text()
            assert '+8.51%' in t and '+29.35%' in t and '+44.56%' not in t,t
            g.locator('button').nth(3).tap()
            expect(btn('다음 질문')).to_be_enabled()
            assert '8.51%' in page.locator('[role=status]').last.inner_text()
        g.locator('button').nth(4 if i in [2,3] else 2).tap()
        advance=btn('내 전망 보기' if i==5 else '다음 질문')
        expect(advance).to_be_enabled()
        if i==3:
            t=page.locator('[role=status]').last.inner_text()
            print('price with higher volume',t,flush=True)
            assert '29.35%' in t
            page.screenshot(path=o/'samsung.png')
        advance.tap()
    btn('비교기업 고르기').tap()
    page.get_by_role('group',name='비교기업 선택').locator('button').first.tap()
    select=page.locator('#hard-question')
    expect(select).to_have_value('')
    before=page.locator('#q-title').inner_text()
    page.evaluate("""() => {const set=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){
        if (k.startsWith('naru-feedback-')) return;
        return set.call(this,k,v)
    }}""")
    select.select_option(index=4)
    expect(btn('다시 저장')).to_be_visible()
    page.reload()
    expect(select).to_have_value('')
    pick=select.select_option(index=4)[0]
    page.reload()
    expect(select).to_have_value(pick)
    assert page.locator('#q-title').inner_text()==before
    print('unconfirmed write, retry after reload, same valuation',before,flush=True)
    page.locator('textarea:visible').last.fill('QA-private-memo')
    with page.expect_download(timeout=60000) as response:
        btn('상세 리포트 PDF 받기').tap()
    path=o/'NARU-Q518-Samsung.pdf'
    response.value.save_as(path)
    with fitz.open(path) as doc:
        t=re.sub(r'\s+','',''.join(p.get_text() for p in doc))
        for part in ['+8.51%','+29.35%','+44.56%','+4.71%',re.search(r'[0-9,]+원',before)[0]]:
            assert part in t,part
        assert not any(x in t for x in ['QA-private-memo','가장어려웠던질문','undefined','NaN'])
        for p in doc:
            assert p.get_text().strip()
            assert all(min(x,y,p.rect.width-r,p.rect.height-v)>12 for x,y,r,v,*_ in p.get_text('words'))
        print('PDF',len(doc),flush=True)
        doc[1].get_pixmap(matrix=fitz.Matrix(.73,.73)).save(str(o/'p2.png'))
    btn('분석 저장').tap()
    page.get_by_text('보관함에 저장했어요.',exact=True).wait_for()
    page.get_by_role('link',name='내 분석 열기',exact=True).last.tap()
    page.get_by_text('설문 응답 2건',exact=True).tap()
    with page.expect_download() as exported:
        btn('설문 응답 내보내기').tap()
    payload=json.loads(exported.value.path().read_text())
    assert {r['id'] for r in payload['responses']}=={pick,'none'}
    assert 'QA-private-memo' not in str(payload)
    assert all(set(row)<=set(('code','digest','id','text','savedAt')) for row in payload['responses'])
    btn('분석 다시 열기').tap()
    expect(select).to_have_value(pick)
    assert before==page.locator('#q-title').inner_text()
    print('saved analysis, reopen, survey export isolated',flush=True)
    page.close()
    page=ctx.new_page()
    page.goto(url+'#library')
    page.get_by_text('설문 응답 2건',exact=True).tap()
    btn('응답 지우기').first.tap()
    btn('응답 삭제').tap()
    page.reload()
    expect(page.get_by_text('설문 응답 1건',exact=True)).to_be_visible()
    assert page.evaluate('k=>JSON.parse(localStorage.getItem(k)).id',oldkey)=='none'
    assert not errors,errors
    print('revisit via fresh tab, delete one, previous version preserved',flush=True)
    b.close()
