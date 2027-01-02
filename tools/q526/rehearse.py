"""Restricted invitation, disposable local DB. Only use synthetic answers and comments."""
from pathlib import Path
import sys,tempfile,threading,json,time
from playwright.sync_api import sync_playwright,expect
import dashboard
from dashboard import beta


def check(server,ctx,code,measured,out):
    root=server.origin
    target=root+server.export.start
    page=ctx.new_page()
    page.set_default_timeout(20000)
    errors=[];external=[];posts=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text[:110]) if 'Content Security Policy' in m.text else None)
    def gate(route):
        r=route.request
        if not r.url.startswith(root+'/'):
            external.append(r.url.split(':',1)[0])
            return route.abort()
        if r.url.endswith('/api/naru-survey/v1') and r.method=='POST':
            posts.append(r.post_data_json)
        route.continue_()
    def snapshot():
        with server.storage.connect(server.storage.responses) as db:
            return dashboard.snapshot(db,server.export.entries,int(time.time()))['groups']
    ctx.route('**/*',gate)
    assert page.goto(target).status==403
    page.goto(root+'/invite')
    invite=server.invite()
    page.fill('#code',invite)
    page.locator('button').tap()
    page.wait_for_url(target)
    assert invite not in page.url and server.storage.exchange(invite) is None
    page.get_by_text('이번 초대에서는 3곳을 분석할 수 있어요.').wait_for()
    page.goto('about:blank')
    page.goto(target+'#ss')
    expect(page.get_by_text('이번 초대에서 분석할 수 없는 회사예요')).to_be_visible(timeout=20000)
    assert page.evaluate('u=>fetch(u).then(r=>r.status)',next(k for k in server.export.files if '/studies/005930-' in k))==404
    page.goto('about:blank')
    page.goto(target+'#d'+code)
    btn=lambda name:page.get_by_role('button',name=name,exact=True)
    btn('답하러 가기').wait_for()
    assert not posts
    if measured:
        page.locator('summary').filter(has_text='나루 개선에 참여하기').tap()
        btn('동의하고 이용 기록 공유').tap()
        page.get_by_text('이번 분석의 이용 기록을 공유하고 있어요.').wait_for()
    btn('답하러 가기').tap()
    c=next(pair for pair in server.export.entries if pair[0]==code)
    study=json.loads(server.export.files[f'{server.export.base}/engine/studies/{code}-{c[1]}.json'])
    qs=study['questions']
    for n,q in enumerate(qs):
        group=page.get_by_role('group',name=q['question'],exact=True)
        group.locator('button').nth(5 if n==0 else 6 if n==1 else 2).tap()
        btn('다음 질문' if n+1<len(qs) else '내 전망 보기').tap()
    go=btn('비교기업 고르기').or_(btn('예상 한 주 가치 보기'))
    peer=go.inner_text()=='비교기업 고르기'
    go.tap()
    if peer:page.get_by_role('group',name='비교기업 선택').locator('button').first.tap()
    survey=page.locator('#hard-question')
    survey.wait_for()
    if measured:survey.select_option('none')
    page.locator('summary').filter(has_text='분석 경험 더 알려주기').tap()
    for i,answer in enumerate(['yes','unsure','no']):
        page.locator('fieldset select').nth(i).select_option(answer)
    page.locator('fieldset input[type=checkbox]').check()
    comment=page.locator('#survey-comment')
    comment.fill('https://example.invalid')
    send=btn('동의하고 나루에 보내기')
    expect(send).to_be_disabled()
    comment.fill('가상 의견입니다.'+'가'*151)
    expect(send).to_be_enabled()
    if measured:
        assert all(p['action']=='progress-v1' for p in posts)
        assert posts[-1]['stage']=='report' and set(posts[-1]['states'].values())=={'unknown','skip','answer'},[p['stage'] for p in posts]
    else:assert not posts
    for w,h in ((320,675),(390,844),(768,1024),(1280,800)):
        page.set_viewport_size(dict(width=w,height=h))
        page.wait_for_timeout(120)
        assert page.evaluate('document.documentElement.scrollWidth-innerWidth')<=1
        if measured and code=='004370':
            page.locator('fieldset').screenshot(path=out/f'form-{w}.png')
    send.tap()
    page.get_by_text('나루에 보냈어요.',exact=True).wait_for()
    assert not page.evaluate("JSON.stringify(localStorage).includes('가상 의견입니다')")
    assert posts[-1]['action']=='consent-v2'
    a,=snapshot()
    assert a['runs']==a['done']==int(measured) and a['surveys']==a['comments']==1
    assert sum(a['hard'].values())==int(measured)
    assert a['choices']['business']['yes']==a['choices']['value']['unsure']==a['choices']['again']['no']==1
    page.reload()
    page.get_by_text('나루에 보냈어요.',exact=True).wait_for()
    expect(survey).to_have_value('none' if measured else '')
    assert posts[-1]['action']=='consent-v2'
    expect(page.locator('summary').filter(has_text='나루 개선에 참여하기')).to_have_count(0)
    ctx.clear_cookies()
    assert ctx.request.get(target).status==403
    page.goto(root+'/withdraw')
    for n in range(1+int(measured),0,-1):
        drop=btn('나루에서 삭제')
        expect(drop).to_have_count(n)
        drop.first.tap()
        expect(drop).to_have_count(n-1)
    assert not snapshot()
    assert not external and not errors,(external,errors)
    print(code,'OK',len(qs),'questions, measured',measured,'withdrawn; no external requests',flush=True)


if __name__=='__main__':
    build,catalog,out=map(Path,sys.argv[1:4])
    with tempfile.TemporaryDirectory() as d, beta.local_server(build,Path(d),collect=True,measure=True,catalog=catalog,base_path=sys.argv[4] if len(sys.argv)>4 else '/q527') as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                b=pw.chromium.launch(executable_path='/usr/bin/chromium')
                for code in sorted(server.export.codes):
                    ctx=b.new_context(has_touch=True,is_mobile=True,viewport={'width':390,'height':844},reduced_motion='reduce')
                    check(server,ctx,code,code!='014680',out)
                    ctx.close()
                b.close()
        finally:
            server.shutdown()
