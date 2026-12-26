"""Check 200 live method explanations in isolated Chromium tabs, never on a public origin."""
import asyncio,sys,json
from pathlib import Path
from playwright.async_api import async_playwright
url='http://127.0.0.1:3520/q524/'
out=Path(sys.argv[1])
out.mkdir(exist_ok=True)
load=lambda p:json.loads(Path(p).read_bytes())
catalog=load('landing/lib/active-catalog.json')
reasons=json.loads(Path('landing/lib/reasons522.ts').read_text().split(' = ',1)[1].rstrip(';\n'))
async def run(browser,codes):
    ctx=await browser.new_context(viewport=dict(width=390,height=844),reduced_motion='reduce')
    await ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
    p=await ctx.new_page()
    p.set_default_timeout(40000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    for code in codes:
        dst=out/(code+'.json')
        row=catalog[code]
        if dst.exists() and load(dst)['digest']==row['digest']:continue
        d=load('landing/out/engine/studies/'+code+'-'+row['digest']+'.json')
        path={'005930':'ss','000660':'sk','035420':'nv'}.get(code,'d'+code)
        await p.goto(url+'analyze/#'+path)
        start=p.get_by_role('button',name='답하러 가기',exact=True)
        await start.evaluate('e=>e.click()')
        for i,q in enumerate(d['questions']):
            group=p.get_by_role('group',name=q['question'],exact=True)
            await group.locator('button').nth(3 if i==0 else 2).evaluate('e=>e.click()')
            nxt=p.get_by_role('button',name='내 전망 보기' if i+1==len(d['questions']) else '다음 질문',exact=True)
            await nxt.evaluate('async e=>{while(e.disabled && e.isConnected) await new Promise(r=>setTimeout(r,30)); e.click()}', timeout=40000)
        actual=await p.get_by_text('이 방법을 쓰는 이유',exact=True).locator('..').locator('p').first.inner_text()
        if code in reasons:assert actual.strip()==reasons[code]['after'].strip(),(code,actual)
        assert actual and await p.evaluate('document.documentElement.scrollWidth - innerWidth')<=1,code
        if code in ('028260','035720','035900','042700'):
            await p.get_by_text('이 방법을 쓰는 이유',exact=True).locator('..').screenshot(path=out/(code+'.png'))
        assert not errors,errors
        dst.write_text(json.dumps(dict(code=code,digest=row['digest'],reason=actual),ensure_ascii=False))
        print(code,flush=True)
    await ctx.close()
async def main():
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(executable_path='/usr/bin/chromium')
        codes=sorted(catalog,key=lambda c:c not in ('028260','035720','035900','042700'))
        await asyncio.gather(*(run(browser,codes[i::3]) for i in range(3)))
        await browser.close()
asyncio.run(main())
