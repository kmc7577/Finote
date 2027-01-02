"""Check old answers, retired inputs and the share/ratio boundary in isolated test tabs."""
import asyncio,json,sys
from pathlib import Path
from playwright.async_api import async_playwright
import fitz
URL=sys.argv[1].rstrip('/')+'/'
def read(path):
    return json.loads(Path(path).read_bytes())
def digest(version,code):
    return read(f'landing/lib/{version}-catalog.json')[code]['digest']
def study(version,code):
    return read(f"landing/out/engine/studies/{code}-{digest(version,code)}.json")
def route_for(code,version):
    return next(kind for ver,kind in [('q54','auto'),('q55','latest'),('q512','reviewed'),('q517','aligned'),('q519','spaced'),('q520','grounded'),('q527','checked'),('q532','tuned'),('active','plain')]
                if digest(ver,code)==digest(version,code))

async def run(b,code,old):
    context=await b.new_context(viewport={'width':390,'height':844},reduced_motion='reduce',accept_downloads=True)
    await context.route('**/*',lambda r:r.continue_() if r.request.url.startswith(URL) else r.abort())
    page=await context.new_page()
    page.set_default_timeout(45000)
    issues=[]
    page.on('pageerror',lambda err:issues.append(str(err)))
    def button(s):
        return page.get_by_role('button',name=s,exact=True)
    version=('q532' if '--q537' in sys.argv else 'q527' if '--q532' in sys.argv else 'q520' if '--q524' in sys.argv else 'q519' if '--q520' in sys.argv else 'q517' if '--q518' in sys.argv else 'q512') if old else 'active'
    data=study(version,code)
    path={'005930':'ss','000660':'sk','035420':'nv'}.get(code,'d'+code)
    if old:
        kind=route_for(code,version)
        path=kind+'/'+path
    await page.goto(URL+'analyze/#'+path)
    await button('답하러 가기').click()
    for i,q in enumerate(data['questions']):
        group=page.get_by_role('group',name=q['question'],exact=True)
        await group.get_by_role('button').nth(3 if not i else 2).click()
        nxt=button('내 전망 보기' if i+1==len(data['questions']) else '다음 질문')
        await nxt.click()
    advance=button('비교기업 고르기').or_(button('예상 한 주 가치 보기')).or_(button('분석 결과 보기'))
    peer=(await advance.inner_text())=='비교기업 고르기'
    await advance.click()
    if peer:
        await page.get_by_role('group',name='비교기업 선택').locator('button').first.click()
    pdf=button('상세 리포트 PDF 받기')
    await pdf.wait_for()
    title=await page.locator('#q-title').inner_text()
    if code=='000890':
        await page.get_by_text('다른 평가법으로 보기',exact=True).click()
        peg=page.get_by_text('PEG는 이익이 늘어나는 속도',exact=False)
        await peg.first.wait_for()
        assert not await page.get_by_role('group',name='평가법').get_by_text('PEG',exact=False).count()
        async with page.expect_download(timeout=60000) as download:
            await pdf.click()
        file=await download.value
        with fitz.open(await file.path(),filetype='pdf') as doc:
            assert 'PEG는이익이늘어나는속도' in ''.join(''.join(p.get_text() for p in doc).split())
        await file.delete()
    await button('분석 저장').click()
    await page.get_by_text('보관함에 저장했어요.',exact=True).wait_for()
    await page.get_by_role('link',name='내 분석 열기',exact=True).last.click()
    await button('분석 다시 열기').click()
    await pdf.wait_for()
    assert await page.locator('#q-title').inner_text()==title
    if old:
        assert '/'+kind+'/' in page.url
        # Use only the synthetic QA entry written by this test in its empty context.
        await page.evaluate("""() => {
            const k='naru-analysis-library-v1', doc=JSON.parse(localStorage.getItem(k));
            if(doc.entries.length!==1) throw Error('expected an empty QA tab');
            doc.entries[0].analysis.product='ffffffffffffffff';
            localStorage.setItem(k,JSON.stringify(doc));
            location.hash='library';
        }""")
        await page.get_by_role('link',name='새 기준으로 다시 답하기').click()
        await button('답하러 가기').click()
        fresh=study('active',code)
        group=page.get_by_role('group',name=fresh['questions'][0]['question'],exact=True)
        await group.wait_for()
        assert '/'+route_for(code,'active')+'/' in page.url and not await group.locator('[aria-pressed=true]').count()
        assert await page.evaluate("""JSON.parse(localStorage.getItem('naru-analysis-library-v1')).entries[0].analysis.product""")=='ffffffffffffffff'
    assert not issues,issues
    print(code,path,'reopen', 'and separate latest draft' if old else 'and PEG', 'OK',flush=True)
    await context.close()

async def main():
    async with async_playwright() as api:
        b=await api.chromium.launch(executable_path='/usr/bin/chromium',headless=True)
        for code in [s for s in sys.argv[2:] if s not in ('--q518','--q520','--q524','--q532','--q537')] or ['000890','035720','036580','189690','030200']:
            await run(b,code,code!='000890')
        await b.close()
asyncio.run(main())
