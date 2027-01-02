"""Exercise the real summary and dashboard offline. No accounts or real submissions."""
import json, os, subprocess, sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

fixture=json.loads(subprocess.check_output(["node","--input-type=module","-e", """
import {summary} from './tools/q557/service.mjs';
import {dashboard,client} from './tools/q557/dashboard.mjs';
const a='271560',b='005930',version='0'.repeat(16);
const row=(code,choice,n)=>({code,choice,version,n});
const results=[row(a,'a',6),row(a,'none',4),row(a,'understand:clear',2),row(a,'understand:partly',2),
  row(a,'understand:unclear',1),row(a,'understand:unread',1),row(b,'understand:clear',1)];
const options={a:"오리온 과자를 사는 사람이 늘어날까요?",none:"없음"};
const db={prepare:()=>({bind:()=>null}),batch:()=>[{results:[{healthy:1,available:1}]},{results}]};
const data=await summary(db,{[a]:{digest:version,name:"오리온",options},[b]:{digest:version,name:"삼성전자",options}},Date.now(),"survey-5");
console.log(JSON.stringify({dashboard,client,data}));
"""]))
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"))
    page=browser.new_page()
    fail=False
    def handle(route):
        path=route.request.url.split("localhost")[-1]
        if path=="/admin/":
            return route.fulfill(body=fixture["dashboard"],content_type="text/html")
        if path=="/admin/summary.js":
            return route.fulfill(body=fixture["client"],content_type="text/javascript")
        if path=="/api/admin/summary":
            return route.fulfill(json=fixture["data"],status=503 if fail else 200)
        return route.abort()
    page.route("**/*",handle)
    page.goto("http://localhost/admin/")
    expect(page.locator("#counts")).to_have_text("난이도 10건 · 이해도 7건")
    expect(page.locator("#understanding")).to_contain_text("3건 · 42.9%")
    expect(page.locator("#difficulty")).to_contain_text("6건 · 60.0%")
    for width in (320,390,768,1280):
        page.set_viewport_size(dict(width=width,height=900))
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        if width==768 and len(sys.argv)>1:
            page.locator("#status").evaluate("e=>e.textContent='보기용 예시 · 가상 응답'")
            page.screenshot(path=Path(sys.argv[1])/"admin.png",full_page=True)
    page.locator("#search").fill("오 리 온")
    expect(page.locator("#counts")).to_have_text("난이도 10건 · 이해도 6건")
    expect(page.locator("#understanding")).to_contain_text("2건 · 33.3%")
    page.locator("#search").fill("005930")
    expect(page.locator("#counts")).to_have_text("난이도 0건 · 이해도 1건")
    page.locator("#companies summary").click()
    expect(page.locator("#companies")).to_contain_text("1건 · 100.0%")
    page.locator("#search").fill("XYZ")
    expect(page.locator("#counts")).to_have_text("난이도 0건 · 이해도 0건")
    assert "NaN" not in page.locator("body").inner_text()
    fail=True
    page.locator("#refresh").click()
    expect(page.locator("#status")).to_contain_text("열 수 없어요")
    expect(page.locator("#stats")).to_be_hidden()
    expect(page.locator("#understanding")).to_be_empty()
    browser.close()
print("Admin OK")
