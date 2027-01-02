"""Local-only browser pass. Run from repo root after generating the automatic QA reference."""
import asyncio, json, re, sys, traceback
from pathlib import Path
from playwright.async_api import async_playwright
import fitz

base_url=sys.argv[1].rstrip('/')+'/'
out=Path(sys.argv[2])
catalog=json.loads(Path('landing/lib/q4-catalog.json').read_text())
variations=json.loads(Path('landing/lib/active-catalog.json').read_text())
reference=out/'ref' if '--ref' in sys.argv else out
refs={m:{r['code']:r for r in json.loads((reference/m/'bulk.json').read_text())}
      for m in ['auto']}
samples='005930 271560 000660 003230 003490 272450 035420 247540 323410 471820 014680 000990 004370 030200 185750 028260 036580 041510 005180 002960 183190 267290'.split()
prior_name='q512' if '--q517' in sys.argv else 'q55'
prior=json.loads(Path(f'landing/lib/{prior_name}-catalog.json').read_text())
samples+=[c for c in variations if c not in samples and variations[c]['digest']!=prior[c]['digest']]
limit=asyncio.Semaphore(3)
def norm(s):
    return re.sub(r'\s+','',s)

async def test(browser,code,width,mode=None,zoom=False,existing=None):
    default='auto'
    target=mode or default
    label=f"{code}-{mode or 'main'}-{width}"+('-large' if zoom else '')
    dest=out/'browser'/f'{label}.json'
    if '--resume' in sys.argv and dest.exists() and json.loads(dest.read_text()).get('ok') and json.loads(dest.read_text()).get('digest')==variations[code]['digest']:
        return True
    expected=refs[target][code]
    entry=catalog[code] if target=="classic" else variations[code] if target=="auto" else json.loads(Path("landing/lib/study-catalog.json").read_text())[code][target]
    folder='products' if target=='classic' else 'studies'
    inp=json.loads(Path(f"landing/out/engine/{folder}/{code}-{entry['digest']}.json").read_text())
    item={'code':code,'digest':entry['digest'],'mode':target,'width':width,'steps':[],'errors':[]}
    issuer={'005930':'ss','000660':'sk','035420':'nv'}.get(code,'d'+code)
    async with limit:
        ctx,p=existing or await tab(browser,width)
        def record(exc):
            item['errors'].append(str(exc))
        p.on('pageerror',record)
        p.set_default_timeout(45000)
        def button(name):
            return p.get_by_role('button',name=name,exact=True)
        async def check(step):
            item['steps'].append(step)
            overflow=await p.evaluate('document.documentElement.scrollWidth-innerWidth')
            if overflow>1:
                item['errors'].append([step,overflow])
        try:
            route=(mode+'/' if mode else '')+issuer
            await p.goto(base_url+'analyze/#'+route)
            if zoom:
                await p.add_style_tag(content='html{font-size:200%!important}')
            start=button('답하러 가기')
            await start.wait_for()
            await check('intro')
            assert '분석 기준 바꾸기' not in await p.locator('body').inner_text()
            if '--q517' in sys.argv and code in ('035720','030200','185750','036580'):
                await p.get_by_text("내 답에 따라 달라져요", exact=True).wait_for()
                await p.get_by_text("기준 금액을 그대로 둬요", exact=True).wait_for()
                await check('disclosure')
            await start.click()
            for i,q in enumerate(inp['questions']):
                group=p.get_by_role('group',name=q['question'],exact=True)
                await group.locator('button').nth(3 if not i else 2).click()
                await check('q'+str(i+1))
                await button('다음 질문' if i+1<len(inp['questions']) else '내 전망 보기').click()
            comp=expected.get('comparison')
            action=button('비교기업 고르기' if comp else '분석 결과 보기' if expected['blocked'] else '예상 한 주 가치 보기')
            await action.wait_for()
            await check('forecast')
            assert '100.0%' in await p.locator('body').inner_text()
            await action.click()
            if comp:
                peer=p.get_by_role('group',name='비교기업 선택')
                await peer.wait_for()
                await check('peer')
                await peer.locator('button').first.click()
            pdf=button('상세 리포트 PDF 받기')
            await pdf.wait_for()
            await check('report')
            title=await p.locator('#q-title').inner_text()
            text=await p.locator('body').inner_text()
            assert not re.search(r'NaN|undefined|Infinity',text)
            if expected['blocked']:
                assert expected['blocked'] in text
            else:
                assert f"{expected['final']:,.0f}원" in title,title
            if width>=1280 and code in samples:
                await p.locator('#hard-question').select_option(index=1)
                picked=await p.locator('#hard-question').input_value()
                await p.reload()
                await pdf.wait_for()
                assert await p.locator('#hard-question').input_value()==picked
                await p.locator('#hard-question').select_option(index=0)
                await p.reload()
                await pdf.wait_for()
                assert not await p.locator('#hard-question').input_value()
                item['feedback']=True
                await p.locator('textarea:visible').last.fill('QA-private-memo')
                async with p.expect_download(timeout=40000) as dl:
                    await pdf.click()
                file=await dl.value
                with fitz.open(await file.path(),filetype='pdf') as doc:
                    pt=norm(''.join(pg.get_text() for pg in doc))
                    assert 'QA-private-memo' not in pt
                    assert all(norm(q['question']) in pt for q in inp['questions'])
                    if code in ('183190','267290'):
                        assert '세제곱미터' in pt, 'PDF 단위'
                    if expected['final'] is not None:assert f"{expected['final']:,.0f}원" in pt
                    item['pages']=len(doc)
                if code in (['035720','471820','036580','001680','163280','030200'] if '--q517' in sys.argv else ['005930','035900']):
                    await file.save_as(out/'browser'/f'{label}.pdf')
                await file.delete()
            await button('분석 저장').click()
            await p.get_by_text('보관함에 저장했어요.',exact=True).wait_for()
            await p.get_by_role('link',name='내 분석 열기',exact=True).last.click()
            await button('분석 다시 열기').click()
            await pdf.wait_for()
            assert await p.locator('#q-title').inner_text()==title
            await check('reopen')
            item['ok']=not item['errors']
        except Exception:
            item['errors'].append(traceback.format_exc()[-620:])
            item['view']=(await p.locator('body').inner_text())[:280]
        finally:
            dest.write_text(json.dumps(item,ensure_ascii=False,indent=1))
            print(label,item.get('ok',False),str(item['errors'])[:120],flush=True)
            p.remove_listener('pageerror',record)
            if not existing:
                await ctx.close()
        return bool(item.get('ok'))

async def tab(browser,width):
    ctx=await browser.new_context(viewport=dict(width=width,height=844 if width<=390 else 990),
                                  reduced_motion='reduce',accept_downloads=True)
    await ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base_url) else r.abort())
    return ctx,await ctx.new_page()

async def batch(browser,codes):
    # Each tab belongs to an isolated, ephemeral QA context with no existing user data.
    # Reuse it across issuers to exercise real hash changes and worker resets.
    ctx,p=await tab(browser,390)
    passed=[]
    for c in codes:
        passed.append(await test(browser,c,390,existing=(ctx,p)))
        if p.url.startswith(base_url):
            await p.evaluate('localStorage.clear()')
    await ctx.close()
    return all(passed)

async def main():
    (out/'browser').mkdir(exist_ok=True)
    async with async_playwright() as api:
        b=await api.chromium.launch(executable_path='/usr/bin/chromium',headless=True)
        cases=[(c,1440) for c in samples]
        cases+=[(c,w,None,w==320 and c in samples[:2]) for w in [320,390,768] for c in samples[:10]]
        cases+=[(c,320) for c in samples[:2]+["035900","057680","011780","051900"]]
        results=await asyncio.gather(*(test(b,*case) for case in cases))
        if '--all' in sys.argv:
            codes=[c for c in catalog if c not in samples[:10]]
            results+=await asyncio.gather(*(batch(b,codes[i::3]) for i in range(3)))
        await b.close()
        if not all(results): raise SystemExit('Inspect failures in browser/*.json')

if __name__=='__main__':
    asyncio.run(main())
