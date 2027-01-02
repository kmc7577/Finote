"""Check the actual UI at phone width, including references for every reviewed side."""
from pathlib import Path
import json,sys,fitz,re
from playwright.sync_api import sync_playwright,expect
url='http://127.0.0.1:3520/q524/'
out=Path(sys.argv[1])
load=lambda p:json.loads(Path(p).read_bytes())
catalog=load('landing/lib/active-catalog.json')
focus=load('tools/q521/decisions.json')
expect.set_options(timeout=30000)
def compact(t):return re.sub(r'\s+','',t)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium')
    ctx=b.new_context(has_touch=True,is_mobile=True,viewport=dict(width=320,height=680),reduced_motion='reduce')
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
    p=ctx.new_page()
    p.set_default_timeout(40000)
    btn=lambda t:p.get_by_role('button',name=t,exact=True)
    errs=[];seen=set()
    p.on('pageerror',lambda e:errs.append(str(e)))
    for code,meta in sorted(catalog.items(),key=lambda kv:kv[0] not in ('042700','010130','192820')):
        d=load('landing/out/engine/studies/'+code+'-'+meta['digest']+'.json')
        qs=d['questions']
        if not any(q['id'] in focus for q in qs):continue
        done=out/(code+'.json')
        if done.exists() and load(done)['digest']==meta['digest']:
            seen.update((k,s) for k,s in load(done)['seen'])
            continue
        start=set(seen)
        p.goto(url+'analyze/#'+{'000660':'sk'}.get(code,'d'+code))
        btn('답하러 가기').evaluate('el=>el.click()')
        facts=[]
        for j,q in enumerate(qs):
            k=q['id']
            group=p.get_by_role('group',name=q['question'],exact=True)
            group.wait_for()
            if k in focus:
                details=p.locator('details').filter(has=p.get_by_text('내 답은 어디에 들어가나요?',exact=True)).first
                details.locator('summary').first.evaluate('el=>el.click()')
                for side,x in sorted(focus[k].items()):
                    index=4 if side=='up' else 0
                    choice=group.locator('button').nth(index)
                    choice.evaluate('el=>el.click()')
                    expect(choice).to_have_attribute('aria-pressed','true')
                    ref=q['calibration']['review520'][side]
                    for text in [ref['finding'],ref['limit'],x['method521'],'Q5.21']:
                        expect(details).to_contain_text(text)
                    expect(p.locator('[role=status]').filter(has_text=x['note521']).first).to_be_visible()
                    assert p.evaluate('document.documentElement.scrollWidth-innerWidth')<=1,(code,k)
                    seen.add((k,side))
                facts.append(ref['finding'])
                if k=='042700-A28-01-total':
                    details.locator('summary').first.click()
                    p.evaluate('window.scrollTo(0,0)')
                    p.wait_for_timeout(400)
                    p.screenshot(path=out/'equipment.png',full_page=True)
            else:group.locator('button').nth(2).evaluate('el=>el.click()')
            nxt=btn('내 전망 보기' if j+1==len(qs) else '다음 질문')
            expect(nxt).to_be_enabled()
            nxt.evaluate('el=>el.click()')
        if code in ('042700','010130','192820'):
            go=btn('비교기업 고르기').or_(btn('예상 한 주 가치 보기'))
            peer=go.inner_text()=='비교기업 고르기'
            go.click()
            if peer:p.get_by_role('group',name='비교기업 선택').locator('button').first.click()
            output=out/(code+'.pdf')
            with p.expect_download(timeout=90000) as dl:btn('상세 리포트 PDF 받기').click()
            dl.value.save_as(output)
            with fitz.open(output) as pdf:
                text=compact(''.join(page.get_text() for page in pdf))
                for f in facts:assert compact(f) in text,(code,f)
                assert 'Q5.21' in text
        assert not errs,errs
        done.write_text(json.dumps(dict(digest=meta['digest'],seen=sorted(seen-start))))
        print(code,len(seen),flush=True)
    assert seen=={(k,s) for k,m in focus.items() for s in m}
    b.close()
