"""Q5.19. Exercise all question paths on a local, disposable browser origin. No real profiles."""
import sys,asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright
from urllib.parse import urlsplit

url=sys.argv[1].rstrip('/')+'/'
assert urlsplit(url).hostname in ('127.0.0.1','localhost') and urlsplit(url).port==3520 and urlsplit(url).path in ('/q519/', '/q520/', '/q524/', '/q527/', '/q532/', '/q537/')
o=Path(sys.argv[2])
o.mkdir(exist_ok=True,parents=True)
version='q519' if url.endswith('/q519/') else 'q520' if url.endswith('/q520/') else 'active'
catalog=json.loads(Path(f'landing/lib/{version}-catalog.json').read_text())
def entry(code):
    return json.loads(Path('landing/out/engine/studies/'+code+'-'+catalog[code]['digest']+'.json').read_text())
def route(c):
    return {'005930':'ss','000660':'sk','035420':'nv'}.get(c,'d'+c)
async def tab(b,codes):
    api=url.rsplit('/',2)[0].rstrip('/')+'/api/naru-survey/v1'
    calls=[]
    ctx=await b.new_context(viewport={'width':390,'height':844},reduced_motion='reduce')
    await ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) or r.request.url==api else r.abort())
    p=await ctx.new_page()
    p.on('request',lambda r:calls.append(r.post_data_json) if r.url==api else None)
    p.set_default_timeout(20000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    btn=lambda name:p.get_by_role('button',name=name,exact=True)
    for c in codes:
        assert c in catalog
        f=o/(c+'.json')
        d=entry(c)
        if '--resume' in sys.argv and f.exists() and (state:=json.loads(f.read_text())).get('ok') and state['digest']==d['inputDigest']: continue
        errors.clear(); calls.clear()
        res=dict(code=c,digest=d['inputDigest'],questions=len(d['questions']),ok=False)
        try:
            await p.goto(url+'analyze/#'+route(c))
            await btn('답하러 가기').click()
            for i,q in enumerate(d['questions']):
                group=p.get_by_role('group',name=q['question'],exact=True)
                await group.locator('button').nth(4 if i==0 else 2).click()
                await btn('내 전망 보기' if i+1==len(d['questions']) else '다음 질문').click()
            action=btn('비교기업 고르기').or_(btn('예상 한 주 가치 보기'))
            peer=await action.inner_text()=='비교기업 고르기'
            await action.click()
            if peer:await p.get_by_role('group',name='비교기업 선택').locator('button').first.click()
            survey=p.locator('#hard-question')
            await survey.wait_for()
            result=await p.locator('#q-title').inner_text()
            assert await survey.locator('option').count()==len(d['questions'])+2+int(peer)
            assert not await survey.input_value()
            pick=d['questions'][-1]['id']
            await survey.select_option(value=pick)
            await p.get_by_text("이 브라우저에 저장했어요.",exact=True).wait_for()
            await p.reload()
            assert await survey.input_value()==pick
            assert await p.locator('#q-title').inner_text()==result
            assert await p.evaluate('document.documentElement.scrollWidth-innerWidth')<=1
            assert not calls
            if c=='005930': await survey.locator('..').screenshot(path=o.parent/'before.png')
            await btn('동의하고 나루에 보내기').click()
            await p.get_by_text('나루에 보냈어요.',exact=True).wait_for()
            assert len(calls)==1 and set(calls[0])=={'code','digest','id','token','action'}
            assert calls[0]['id']==pick and calls[0]['code']==c and calls[0]['digest']==d['inputDigest']
            if c=='005930': await survey.locator('..').screenshot(path=o.parent/'after.png')
            await p.reload()
            await p.get_by_text('나루에 보냈어요.',exact=True).wait_for()
            assert await p.locator('#q-title').inner_text()==result and len(calls)==1
            await survey.select_option(value='none')
            await p.get_by_text('이전에 보낸 응답이 있어요.',exact=True).wait_for()
            assert len(calls)==1
            await btn('나루에서 삭제').click()
            await p.get_by_text('나루에서 응답을 삭제했어요.',exact=True).wait_for()
            assert len(calls)==2 and calls[-1]=={'action':'withdraw','token':calls[0]['token']}
            await survey.select_option(value='')
            assert not await survey.input_value()
            assert not await p.evaluate("Object.keys(localStorage).some(k=>/^naru-(feedback|survey)-/.test(k))")
            assert not errors,errors
            res.update(peer=peer,ok=True)
        except Exception as e:
            res['error']=str(e)[:350]
            res['view']=(await p.locator('body').inner_text())[:140]
            print(res,flush=True)
            await p.evaluate('localStorage.clear()')
            await p.goto('about:blank')
        f.write_text(json.dumps(res,ensure_ascii=False))
        print(c,res['ok'],flush=True)
    await ctx.close()

async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path='/usr/bin/chromium')
        codes=sys.argv[3:] if len(sys.argv)>3 and sys.argv[3]!='--resume' else sorted(catalog)
        await asyncio.gather(*(tab(b,codes[i::3]) for i in range(3)))
        await b.close()
        assert all(json.loads((o/(c+'.json')).read_bytes())['ok'] for c in codes)
if __name__=='__main__':asyncio.run(main())
