"""Disposable browser only. Drop a receipt after commit, retry, then remove from another tab."""
from pathlib import Path
import sys
import json
import re
import sqlite3
import fitz
from playwright.sync_api import sync_playwright, expect

out=Path(sys.argv[1])
db=sqlite3.connect(out/'test/run.sqlite')
preview='q537' if '--q537' in sys.argv else 'q532' if '--q532' in sys.argv else 'q527' if '--q527' in sys.argv else 'q524' if '--q524' in sys.argv else 'q520' if '--q520' in sys.argv else 'q519'
url=f'http://127.0.0.1:3520/{preview}/analyze/'
endpoint='http://127.0.0.1:3520/api/naru-survey/v1'
def check(token,total):
    import hashlib
    key=hashlib.sha256(bytes.fromhex(token)).hexdigest()
    assert db.execute('select count(*) from responses where key=? and question is not null',(key,)).fetchone()[0]==total
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
    context=browser.new_context(has_touch=True,is_mobile=True,viewport={'width':390,'height':844},reduced_motion='reduce')
    calls=[]
    def dispatch(r):
        req=r.request
        if req.url!=endpoint:
            return r.continue_() if req.url.startswith(url.split('analyze/')[0]) else r.abort()
        assert req.method=='POST' and 'referer' not in req.headers
        assert not re.search('memo|QA-private|forecast|sales',req.post_data)
        calls.append(req.post_data_json)
        if len(calls) in (1,3):
            ack=r.fetch()
            assert ack.ok
            return r.abort()
        return r.continue_()
    context.route('**/*',dispatch)
    page=context.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_default_timeout(45000)
    btn=lambda s:page.get_by_role('button',name=s,exact=True)
    page.goto(url+'#ss')
    btn('답하러 가기').tap()
    for idx in range(6):
        page.get_by_role('group').first.locator('button').nth(4 if idx in (2,3) else 2).tap()
        btn('다음 질문' if idx<5 else '내 전망 보기').tap()
    btn('비교기업 고르기').tap()
    page.get_by_role('group',name='비교기업 선택').locator('button').first.tap()
    q=page.locator('#hard-question')
    expect(q).to_have_value('')
    title=page.locator('#q-title').inner_text()
    page.locator('textarea:visible').last.fill('QA-private-memo')
    q.select_option(index=4)
    send=btn('동의하고 나루에 보내기')
    # A silently blocked receipt write must suppress the network request.
    page.evaluate("""()=>{let setter=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){
      if(!k.startsWith('naru-survey-'))return setter.call(this,k,v)
    }}""")
    send.tap()
    page.get_by_text('접수를 확인하지 못했어요.',exact=False).wait_for()
    assert not calls
    page.reload()
    expect(q).to_have_value('005930-Q52-04')
    for w,h in [(320,568),(844,390),(768,1024),(1280,800),(390,844)]:
        page.set_viewport_size({'width':w,'height':h})
        page.wait_for_timeout(220)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        if w==390:
            q.locator('..').screenshot(path=out/'survey.png')
    page.locator('textarea:visible').last.fill('QA-private-memo')
    if preview in ('q527','q532','q537'):
        expect(page.locator('summary').filter(has_text='나루 개선에 참여하기')).to_have_count(0)
        page.locator('summary').filter(has_text='분석 경험 더 알려주기').tap()
        page.locator('fieldset select').nth(1).select_option('unsure')
        page.locator('fieldset input[type=checkbox]').check()
        page.locator('#survey-comment').fill('가상설문의견')
    send.tap()
    page.get_by_text('접수를 확인하지 못했어요.',exact=False).wait_for()
    assert len(calls)==1 and not page.get_by_text('나루에 보냈어요.',exact=True).count()
    check(calls[0]['token'],1)
    page.reload()
    btn('다시 보내기').tap()
    page.get_by_text('나루에 보냈어요.',exact=True).wait_for()
    assert calls[0]==calls[1]
    if preview in ('q527','q532','q537'):
        assert calls[0]['extra']==dict(value='unsure',comment='가상설문의견')
        assert not page.evaluate("JSON.stringify(localStorage).includes('가상설문의견')")
    check(calls[0]['token'],1)
    assert page.locator('#q-title').inner_text()==title
    q.locator('..').screenshot(path=out/'confirmed.png')
    page.locator('textarea:visible').last.fill('QA-private-memo')
    with page.expect_download(timeout=90000) as download:
        btn('상세 리포트 PDF 받기').tap()
    download.value.save_as(out/'samsung.pdf')
    with fitz.open(out/'samsung.pdf') as doc:
        raw=re.sub(r'\s+','',''.join(p.get_text() for p in doc))
        for s in ['+8.51%','+29.35%',re.search('[0-9,]+원',title)[0]]:assert s in raw
        assert all(s not in raw for s in ['QA-private-memo','가상설문의견','동의하고','나루에보냈어요',calls[0]['token']])
        print('Samsung PDF',len(doc),flush=True)
    btn('분석 저장').tap()
    page.get_by_text('보관함에 저장했어요.',exact=True).wait_for()
    page.get_by_role('link',name='내 분석 열기',exact=True).last.tap()
    page.get_by_text('설문 응답 1건',exact=True).tap()
    with page.expect_download() as export:
        btn('설문 응답 내보내기').tap()
    raw=export.value.path().read_text()
    assert 'QA-private-memo' not in raw and '가상설문의견' not in raw and calls[0]['token'] not in raw
    btn('분석 다시 열기').tap()
    expect(q).to_have_value('005930-Q52-04')
    page.get_by_text('나루에 보냈어요.',exact=True).wait_for()
    assert page.locator('#q-title').inner_text()==title and len(calls)==2
    # A local-only deletion must not destroy the ability to withdraw the submission.
    q.select_option(value='')
    check(calls[0]['token'],1)
    tab=context.new_page()
    tab.goto(url+'#library')
    tab.locator('summary').filter(has_text='전송 기록 1건').click()
    remove=tab.get_by_role('button',name='나루에서 삭제',exact=True)
    remove.tap()
    tab.get_by_text('삭제 확인에 실패했어요.',exact=False).wait_for()
    check(calls[0]['token'],0)
    tab.reload()
    tab.locator('summary').filter(has_text='전송 기록 1건').click()
    remove.tap()
    tab.get_by_text('나루에서 응답을 삭제했어요.',exact=True).wait_for()
    assert len(calls)==4 and calls[2]==calls[3]
    assert not page.evaluate("Object.keys(localStorage).some(k=>k.startsWith('naru-survey-'))")
    expect(btn('나루에서 삭제')).to_have_count(0)
    q.select_option(value='none')
    send.tap()
    page.get_by_text('나루에 보냈어요.',exact=True).wait_for()
    assert calls[-1]['id']=='none'
    btn('나루에서 삭제').tap()
    page.get_by_text('나루에서 응답을 삭제했어요.',exact=True).wait_for()
    check(calls[-1]['token'],0)
    assert not errors,errors
    print('Blocked local storage, lost receipt after write/delete, retry, duplicate prevention, no-difficulty choice, 5 sizes, local export, saved analysis, reopen and new tab withdrawal passed.')
    browser.close()
db.close()
