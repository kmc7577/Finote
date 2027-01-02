"""Inspect result routes using complete synthetic drafts. Separate from click-through tests."""
import functools
import http.server
import json
import os
import sys
import threading
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from journey import Site, PREFIX

root, reports = map(lambda x:Path(x).resolve(strict=True),sys.argv[1:3])
catalog=json.loads(Path('landing/lib/active-catalog.json').read_text())
rows={r['tag']:r for r in json.loads((reports/'checks.json').read_text())}
dest=reports/'screens'
dest.mkdir(exist_ok=True)
sample=['005930','271560','003490','323410','006910','471820','035420']
codes=list(dict.fromkeys(sample+list(catalog)))
if '--sample' in sys.argv:
    codes=sample
else:
    assert len(codes)==len(catalog)==200

def fit(page):
    return page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")

def capture(page,tag):
    page.evaluate("document.fonts.ready")
    page.evaluate('scrollTo(0,0)')
    page.screenshot(path=dest/(tag+'.png'),full_page=True,animations="disabled",timeout=45000)

def run(page,site):
    sizes=[390,320,768,1280]
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)[:180]))
    page.set_default_timeout(20000)
    page.goto(site)
    for w in sizes:
        page.set_viewport_size({"width":w,"height":844})
        page.locator("#demo").wait_for()
        assert fit(page),w
        capture(page,'home-'+str(w))
    page.set_viewport_size({"width":390,"height":844})
    for i,code in enumerate(codes):
        order=catalog[code]
        study=json.loads((root/'engine/studies'/(code+'-'+order['digest']+'.json')).read_text())
        qs=[q for q in study['questions'] if q['active']]
        profile=study.get('peerProfile') or {}
        draft=dict(product=study['inputDigest'],receipt=study['receipt'],digest=profile.get('digest'),
                   method=study['recommended'],choice=(profile.get('peers') or ['skip'])[0],
                   answers={q['id']:[3,1][k%2] for k,q in enumerate(qs)})
        page.evaluate('([k,v])=>sessionStorage.setItem(k,JSON.stringify(v))',
                      ['naru-product-'+code+':'+study['inputDigest'],draft])
        route='ss' if code=='005930' else 'd'+code
        # Navigate between issuers in the same tab. No answers in the URL.
        page.goto(site+'analyze/#'+route+'/'+str(len(qs)+3),wait_until='domcontentloaded')
        expect(page.locator('main')).to_contain_text(study['name'],timeout=20000)
        report=rows[code]
        main=page.locator('main')
        pdf=page.get_by_role("button",name="PDF 내려받기",exact=True)
        try:
            expect(pdf).to_be_enabled(timeout=20000)
            if report['value'] is not None:
                expect(page.locator('main [data-outcome]')).to_be_visible()
                amount=f"{int(report['value']+.5):,}원"
                assert amount in main.inner_text().replace(" ",""),(code,amount)
            for w in (sizes if code in sample else [sizes[i%len(sizes)]]):
                page.set_viewport_size({"width":w,"height":844})
                assert fit(page),(code,w)
                if code in sample and (w==390 or (code=='005930' and w in (320,1280))): capture(page,code+'-'+str(w))
            page.locator('#impact-list summary').first.click()
            expect(page.locator('#impact-list select')).to_have_count(len(qs))
            assert fit(page),(code,'edit')
            if code in sample:
                page.set_viewport_size({"width":320,"height":844})
                page.evaluate('document.documentElement.style.fontSize="125%"')
                assert fit(page),(code,'zoom')
                page.evaluate('document.documentElement.style.fontSize=""')
            assert not errors,errors[:2]
        except Exception:
            print(code,page.url,main.inner_text()[:350],errors[:2])
            raise
        if (i+1)%10==0: print('OK',i+1)
    print('results',len(codes),'widths',sizes,'extra zoom',len(sample),'errors',len(errors))

if __name__=='__main__':
    handler=functools.partial(Site,directory=str(root))
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),handler) as server,sync_playwright() as pw:
        site=f'http://127.0.0.1:{server.server_port}{PREFIX}'
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'))
        try:
            page=browser.new_page(reduced_motion='reduce',service_workers='block')
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(site) else r.abort())
            run(page,site)
        finally:
            browser.close()
            server.shutdown()
