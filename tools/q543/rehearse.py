"""Test the actual participant and operator screens together. Synthetic answers only."""
from contextlib import contextmanager
from pathlib import Path
import csv
import io
import json
import sys
import tempfile
from threading import Thread
from types import SimpleNamespace

from playwright.sync_api import expect, sync_playwright

from admin import Server, dashboard
from dashboard import beta


@contextmanager
def running(server):
    with server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield server
        finally:
            server.shutdown()
            thread.join()


def open_operator(browser, server):
    tab = browser.new_page(viewport=dict(width=1280, height=920), accept_downloads=True)
    tab.route('**/*', lambda r: r.continue_() if r.request.url.startswith(server.origin+'/') else r.abort())
    tab.goto(server.origin)
    tab.locator('#code').fill(server.code)
    tab.locator('#login button').click()
    tab.locator('#board').wait_for()
    assert not tab.evaluate('document.cookie || localStorage.length || sessionStorage.length')
    return tab


def refresh(tab):
    # A broken button must not pass because the 30-second interval fired.
    with tab.expect_response(lambda r:r.url.endswith('/api/summary'),timeout=5000) as response:
        tab.locator('#refresh').click()
    assert response.value.status == 200
    expect(tab.locator('#refresh')).to_be_enabled()


def check(build, catalog, base_path, out, temp, browser):
    state = Path(temp)
    with running(beta.local_server(build,state,collect=True,measure=True,catalog=catalog,base_path=base_path)) as participant:
        args = SimpleNamespace(command='serve',state=state,build=build,catalog=catalog,
                               base_path=base_path,approved_sha256=participant.export.fingerprint)
        with running(Server(lambda: dashboard.read(args))) as admin:
            tab = open_operator(browser, admin)
            expect(tab.locator('#view')).to_contain_text('아직 접수한 설문이 없어요')
            page = browser.new_page(viewport=dict(width=390,height=844),reduced_motion='reduce')
            posts=[]
            errors=[]
            for p in (tab,page):
                p.on('pageerror',lambda e:errors.append(str(e)))

            def guard(route):
                req=route.request
                if not req.url.startswith(participant.origin+'/'):
                    errors.append('external request')
                    route.abort()
                    return
                if req.method=='POST' and req.url.endswith('/api/naru-survey/v1'):
                    posts.append(req.post_data_json)
                route.continue_()

            page.route('**/*',guard)
            page.goto(participant.origin+'/invite')
            page.fill('#code',participant.invite())
            page.locator('button').click()
            page.wait_for_url(participant.origin+participant.export.start)
            code,digest=next(iter(participant.export.entries))
            source=f'{base_path}/engine/studies/{code}-{digest}.json'
            study=json.loads(participant.export.files[source])
            page.goto('about:blank')
            page.goto(participant.origin+participant.export.start+'#d'+code)
            def btn(name):
                return page.get_by_role('button',name=name,exact=True).first
            btn('답하러 가기').click()
            for i,q in enumerate(study['questions']):
                page.get_by_role('group',name=q['question'],exact=True).locator('button').nth(2).click()
                btn('다음 질문' if i+1<len(study['questions']) else '내 전망 보기').click()
            lesson=page.locator('[data-method-lesson]').first
            expect(lesson).to_have_attribute('open','')
            lesson.locator('summary').click()
            go=btn('비교기업 고르기').or_(btn('예상 한 주 가치 보기'))
            peer=go.inner_text()=='비교기업 고르기'
            go.click()
            if peer:
                btn('건너뛰기').last.click()
            survey=page.locator('#hard-question')
            first=study['questions'][0]
            survey.select_option(first['id'])
            page.locator('summary').filter(has_text='분석 경험 더 알려주기').click()
            page.locator('fieldset select').nth(1).select_option('yes')
            assert not posts
            refresh(tab)
            expect(tab.locator('#empty')).to_be_visible()
            btn('동의하고 나루에 보내기').click()
            page.get_by_text('나루에 보냈어요.',exact=True).wait_for()
            assert len(posts)==1 and posts[0]['action']=='consent-v2'
            assert posts[0]['extra']=={'value':'yes'}
            assert not {'answers','memo','lesson','method','estimate'} & set(posts[0])
            refresh(tab)
            expect(tab.locator('.card b').first).to_have_text('1건')
            expect(tab.locator('#view')).to_contain_text(first['question'])
            expect(tab.locator('.grid section').last.locator('strong')).to_have_text(['—','100%','—'])
            assert tab.locator('#flow').is_visible()
            tab.locator('#flow').click()
            expect(tab.locator('#empty')).to_contain_text('공유된 분석 기록이 없어요')
            tab.locator('#survey').click()
            with tab.expect_download() as dl:
                tab.locator('#download').click()
            text=dl.value.path().read_text(encoding='utf-8-sig')
            assert posts[0]['token'] not in text
            assert any(row[8]==first['question'] and row[9]=='1' for row in csv.reader(io.StringIO(text)))
            dl.value.delete()
            tab.locator('#company').select_option(index=1)
            before=tab.locator('#company').input_value()
            survey.select_option('none')
            page.get_by_text('이전에 보낸 응답이 있어요.',exact=True).wait_for()
            assert len(posts)==1
            btn('나루에서 삭제').click()
            page.get_by_text('나루에서 응답을 삭제했어요.',exact=True).wait_for()
            expect(survey).to_have_value('none')
            refresh(tab)
            expect(tab.locator('#empty')).to_contain_text('아직 접수한 설문이 없어요')
            expect(tab.locator('#company')).to_have_value(before)
            tab.locator('#logout').click()
            expect(tab.locator('#notice')).to_contain_text('로그아웃했어요.')
            tab.reload()
            tab.locator('#login').wait_for()
            assert not tab.locator('#view').inner_text() and not errors
            page.close()
            tab.close()
            print('Local only → consent → admin → CSV → change locally → withdraw → empty → logout OK')

    with running(Server(dashboard.demo,demo=True)) as demo:
        tab=open_operator(browser,demo)
        expect(tab.locator('.card b')).to_have_text(['11건','9건','4건','2건'])
        for width in [320,390,820,1280]:
            tab.set_viewport_size(dict(width=width,height=960))
            for part in ('survey','flow'):
                tab.locator('#'+part).click()
                assert tab.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
                tab.screenshot(path=out/f'{part}-{width}.png',full_page=True)
        tab.locator('#survey').click()
        tab.locator('#company').select_option(label='가상제과 · 000001')
        expect(tab.locator('.card b').first).to_have_text('7건')
        expect(tab.locator('.grid strong').first).to_have_text('50%')
        # Simulate backgrounding and resuming the operator tab, then expiry.
        def hide(value):
            tab.evaluate('''v=>{
                Object.defineProperty(document,'hidden',{value:v,configurable:true});
                document.dispatchEvent(new Event('visibilitychange'));
            }''',value)
        hide(True)
        expect(tab.locator('#board')).not_to_be_visible()
        expect(tab.locator('#view')).to_be_empty()
        hide(False)
        expect(tab.locator('.card b').first).to_have_text('7건')
        demo.session_until=0
        hide(True)
        hide(False)
        expect(tab.locator('#login')).to_be_visible()
        expect(tab.locator('#view')).to_be_empty()
        tab.close()
        print('Demo, 4 widths, 2 views, company filter, 3/6 OK')


if __name__=='__main__':
    build,catalog,out=map(Path,sys.argv[1:4])
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        check(build,catalog,sys.argv[4],out,temp,browser)
        browser.close()
