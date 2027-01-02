"""Playwright exercise with the beta build. All state is synthetic, loopback and disposable."""
from pathlib import Path
import sys,tempfile,threading,json
from playwright.sync_api import sync_playwright,expect
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'q523'))
import beta

def check(server,ctx):
    root=server.origin
    target=root+'/q524/analyze/'
    page=ctx.new_page()
    page.set_default_timeout(45000)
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
    ctx.route('**/*',gate)
    assert page.goto(target).status==403
    page.goto(root+'/invite')
    code=server.invite()
    page.fill('#code',code)
    page.locator('button').tap()
    page.wait_for_url(target)
    assert code not in page.url
    assert server.storage.exchange(code) is None
    page.goto(target+'#d042700')
    btn=lambda name:page.get_by_role('button',name=name,exact=True)
    btn('답하러 가기').tap()
    code='042700'
    c=next(pair for pair in server.export.entries if pair[0]==code)
    study=json.loads(server.export.files[f'/q524/engine/studies/{code}-{c[1]}.json'])
    qs=study['questions']
    for n,q in enumerate(qs):
        group=page.get_by_role('group',name=q['question'],exact=True)
        group.locator('button').nth(4 if n==0 else 2).tap()
        btn('다음 질문' if n+1<len(qs) else '내 전망 보기').tap()
    go=btn('비교기업 고르기').or_(btn('예상 한 주 가치 보기'))
    peer=go.inner_text()=='비교기업 고르기'
    go.tap()
    if peer:page.get_by_role('group',name='비교기업 선택').locator('button').first.tap()
    survey=page.locator('#hard-question')
    survey.select_option(value=qs[0]['id'])
    page.locator('textarea:visible').last.fill('local-only-demo')
    assert not posts
    btn('동의하고 나루에 보내기').tap()
    expect(page.get_by_text('나루에 보냈어요.',exact=True)).to_be_visible()
    assert len(posts)==1 and set(posts[0])=={'action','code','digest','id','token'}
    with server.storage.connect(server.storage.responses) as db:
        assert beta.survey.totals(db)=={(*c,qs[0]['id']):1}
    page.reload()
    expect(survey).to_have_value(qs[0]['id'])
    expect(page.get_by_text('나루에 보냈어요.',exact=True)).to_be_visible()
    link=page.get_by_role('link',name='보낸 설문 삭제',exact=True)
    expect(link).to_have_attribute('href','/withdraw')
    for w,h in ((320,675),(390,844),(768,1024),(1280,800)):
        page.set_viewport_size(dict(width=w,height=h))
        page.wait_for_timeout(200)
        assert page.evaluate('document.documentElement.scrollWidth-innerWidth')<=1
    ctx.clear_cookies()
    assert ctx.request.get(target).status==403
    link.tap()
    btn('나루에서 삭제').tap()
    expect(page.get_by_text('나루에서 응답을 삭제했어요.',exact=True)).to_be_visible()
    with server.storage.connect(server.storage.responses) as db:
        assert not beta.survey.totals(db)
    assert len(posts)==2 and posts[1]==dict(action='withdraw',token=posts[0]['token'])
    assert not external and not errors,(external,errors)
    print('OK denied / invite / one-time use / company / explicit opt-in / aggregate / restore / session end / withdrawal. External requests: 0.')
    print('Export fingerprint',server.export.fingerprint)

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as d, beta.local_server(Path('landing/out'),Path(d),collect=True,base_path='/q524') as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                b=pw.chromium.launch(executable_path='/usr/bin/chromium')
                check(server,b.new_context(has_touch=True,is_mobile=True,viewport={'width':390,'height':844},reduced_motion='reduce'))
                b.close()
        finally:
            server.shutdown()
