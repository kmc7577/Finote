"""Read the actual selected explanation, including both sides, in a temporary local tab."""
from pathlib import Path
import json,sys,fitz,re
from playwright.sync_api import sync_playwright,expect

url='http://127.0.0.1:3520/q520/'
out=Path(sys.argv[1])
load=lambda p:json.loads(Path(p).read_bytes())
catalog=load('landing/lib/active-catalog.json')
focus=load('tools/q520/basis.json')
cum=set()
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium')
    ctx=b.new_context(has_touch=True,is_mobile=True,viewport=dict(width=320,height=680),reduced_motion='reduce')
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
    p=ctx.new_page()
    p.set_default_timeout(50000)
    btn=lambda t:p.get_by_role('button',name=t,exact=True)
    errs=[]
    p.on('pageerror',lambda e:errs.append(str(e)))
    for code,meta in sorted(catalog.items(),key=lambda kv:kv[0] not in ('005930','015760','011200')):
        d=load('landing/out/engine/studies/'+code+'-'+meta['digest']+'.json')
        qs=d['questions']
        if not any(q['id'] in focus for q in qs):continue
        p.goto(url+'analyze/#'+{'005930':'ss','000660':'sk','035420':'nv'}.get(code,'d'+code))
        btn('답하러 가기').evaluate('el=>el.click()')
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
                    expect(choice).to_have_attribute('aria-pressed','true',timeout=40000)
                    expect(details).to_contain_text(x['finding'],timeout=40000)
                    expect(details).to_contain_text(x['limit'])
                    expect(p.locator('[role=status]').filter(has_text=x['label']).first).to_be_visible(timeout=40000)
                    assert p.evaluate('document.documentElement.scrollWidth-innerWidth')<=1,(code,k)
                    if k=='005930-Q52-04' and side=='up':
                        details.locator('summary').first.click()
                        p.evaluate('window.scrollTo(0,0)')
                        p.wait_for_timeout(500)
                        p.screenshot(path=out/'memory.png',full_page=True)
                    cum.add((k,side))
            else:group.locator('button').nth(2).evaluate('el=>el.click()')
            nxt=btn('내 전망 보기' if j+1==len(qs) else '다음 질문')
            expect(nxt).to_be_enabled(timeout=40000)
            nxt.evaluate('el=>el.click()')
        if code in ('015760','011200'):
            go=btn('비교기업 고르기').or_(btn('예상 한 주 가치 보기'))
            peer=go.inner_text()=='비교기업 고르기'
            go.click()
            if peer:p.get_by_role('group',name='비교기업 선택').locator('button').first.click()
            output=out/('kepco.pdf' if code=='015760' else 'shipping.pdf')
            with p.expect_download(timeout=90000) as dl:btn('상세 리포트 PDF 받기').click()
            dl.value.save_as(output)
            with fitz.open(output) as pdf:
                text=''.join(''.join(page.get_text() for page in pdf).split())
                for q in qs:
                    if q['id'] in focus:
                        x=focus[q['id']]['up']
                        assert ''.join(x['finding'].replace('㎥','세제곱미터').split()) in text,(q['id'],x['finding'])
                assert 'Q5.20' in text
        assert not errs,errs
        print(code,len(cum),flush=True)
    assert cum=={(k,s) for k,m in focus.items() for s in m}
    b.close()
