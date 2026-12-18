// S1 간단 모드 화면 테스트. 단일 HTML(simple/finote-simple.html)을 실제 브라우저로 연다.
// Playwright가 없으면 건너뛴다. 실행: node --test tests/simple-ui.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');

let playwright = null;
try {
  playwright = require('playwright');
} catch (err) {
  playwright = null;
}
const URL_ = pathToFileURL(join(__dirname, '..', 'simple', 'finote-simple.html')).href;
const skip = playwright ? false : 'Playwright가 없어 화면 테스트를 건너뜀';

async function open(browser, viewport) {
  const context = await browser.newContext({ viewport: viewport || { width: 1180, height: 820 }, hasTouch: true });
  const errors = [];
  // 네트워크 없이 열리는지: file:// 밖으로 나가는 요청은 모두 막고 오류로 센다.
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('file:') || url.startsWith('blob:') || url.startsWith('data:')) return route.continue();
    errors.push('외부 요청: ' + url);
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(URL_);
  return { context, page, errors };
}
const liveText = async (page) => (await page.locator('#live').innerText()).replace(/\s+/g, ' ');
const h1 = (page) => page.locator('main h1').innerText();

test('가상 A사: 질문 → 결과 → 리포트 → 내보내기·불러오기 → 새로고침', { skip }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, errors } = await open(browser);
    await page.getByRole('button', { name: /가상 A사로 해 보기/ }).click();
    assert.match(await h1(page), /기업 확인: 가상 A사/);
    const kpis = await page.locator('.kpi').allInnerTexts();
    assert.deepEqual(kpis.map((t) => t.replace(/\s+/g, ' ')), ['기준 영업이익 130억', '기준 순이익 100억', '기준 EPS 1,000원', '기준 EBITDA 200억']);

    await page.getByRole('button', { name: '질문 시작' }).click();
    assert.match(await page.locator('#h-seg-q').innerText(), /^식품/, '매출이 큰 사업부터');
    // T4 규칙: 오를 것 같아요 → 2.25%
    await page.getByLabel('오를 것 같아요').check();
    assert.match(await page.locator('main').innerText(), /지난 5번 중 4번 올랐고 그때 상승률 중앙값은 2\.25%였어요/);
    // T1: 바꾸기로 2.0%
    await page.getByRole('button', { name: '바꾸기' }).first().click();
    await page.getByLabel('식품 가격 변화율 직접 입력(%)').fill('2');
    await page.locator('#set-food-price').click();
    let lv = await liveText(page);
    assert.match(lv, /PER 기준 16,440원/);
    assert.match(lv, /EV\/EBITDA 기준 15,960원/);
    assert.match(await page.locator('main').innerText(), /내 가정/);
    // Q2 문구는 가격이 오른다고 답하면 바뀐다
    assert.match(await page.locator('main').innerText(), /가격이 올라도 지금만큼 팔릴까요\?/);

    // T2: 음료 판매량 늘어남(+5.0%)
    await page.locator('#segtab-beverage').click();
    await page.locator('#q-beverage-volume-up').check();
    lv = await liveText(page);
    assert.match(lv, /PER 기준 17,400원/);
    assert.match(lv, /EV\/EBITDA 기준 16,600원/);
    // T3: 식품 판매량 줄어듦(−5.0%)
    await page.locator('#segtab-food').click();
    await page.locator('#q-food-volume-down').check();
    lv = await liveText(page);
    assert.match(lv, /PER 기준 15,888원/);
    assert.match(lv, /EV\/EBITDA 기준 15,592원/);

    await page.locator('#step-results').click();
    const results = await page.locator('main').innerText();
    assert.match(results, /\+1,368원/);
    assert.match(results, /−1,512원/);
    assert.match(results, /\+960원/);
    assert.match(results, /\+816원/);
    assert.match(results, /\+888원/);
    assert.match(results, /답끼리 서로 영향을 줘서 합이 전체 변화와 달라요/);
    assert.match(results, /가격을 2\.11%보다 많이 올려야/);
    assert.match(results, /판매량이 4\.76%보다 많이 줄면/);

    await page.locator('#step-report').click();
    assert.equal(await page.locator('.cell').count(), 7);
    assert.match(await page.locator('#report-status').innerText(), /완성/);
    await page.locator('#memo').fill('가격 인상 뒤 판매량이 관건');
    await page.locator('#copy-text').click();
    // 클립보드 권한이 없으면 직접 복사할 글을 보여 준다
    await page.waitForFunction(() => /복사했어요|직접 복사해 주세요/.test(document.querySelector('main').innerText));
    const copied = await page.locator('main').innerText();
    if (/직접 복사해 주세요/.test(copied)) assert.match(await page.locator('#copy-fallback').inputValue(), /① 한 줄 결론/);
    assert.match(await page.locator('.foot').innerText(), /자료 출처: 가상 · 규칙 버전: S1-2026-12-15/);

    // 가정을 바꾸면 메모 확인 안내
    await page.locator('#step-multiples').click();
    await page.locator('#mult-up-per').click();
    assert.match(await page.locator('main').innerText(), /15\.5배/);
    await page.locator('#step-report').click();
    assert.match(await page.locator('#memo-stale').innerText(), /메모를 다시 확인하세요/);
    await page.locator('#step-multiples').click();
    await page.locator('#mult-reset').click();
    await page.locator('#step-report').click();

    // 내보내기 글
    await page.locator('#top-data').click();
    await page.locator('details.why summary').click();
    const exported = await page.locator('#export-text').inputValue();
    assert.equal(JSON.parse(exported).format, 'finote-simple');

    // 새 회사로 바꾼 뒤 손상 파일 → 거부, 지금 상태 유지
    await page.locator('#top-home').click();
    await page.getByRole('button', { name: /내 회사 직접 입력/ }).click();
    assert.match(await h1(page), /내 회사 직접 입력/);
    await page.locator('#f-name').fill('보존 확인');
    await page.locator('#top-data').click();
    await page.locator('#import-text').fill('{"format":"finote-simple", "version": 1, broken');
    await page.locator('#import-go').click();
    assert.match(await page.locator('main').innerText(), /불러오지 못했어요: .*지금 상태는 그대로예요/);
    await page.locator('#data-back').click();
    assert.equal(await page.locator('#f-name').inputValue(), '보존 확인');

    // 정상 파일 → 전체 교체, 같은 결과
    await page.locator('#top-data').click();
    await page.locator('#import-text').fill(exported);
    await page.locator('#import-go').click();
    assert.match(await page.locator('main').innerText(), /불러왔어요/);
    assert.match(await h1(page), /한 장 리포트: 가상 A사/);
    assert.match(await page.locator('#cell-1').innerText(), /PER 기준 15,888원, EV\/EBITDA 기준 15,592원/);
    assert.equal(await page.locator('#memo').inputValue(), '가격 인상 뒤 판매량이 관건');

    // 새로고침 후에도 유지
    await page.reload();
    assert.match(await h1(page), /한 장 리포트: 가상 A사/);
    assert.match(await page.locator('#cell-1').innerText(), /PER 기준 15,888원/);

    // 전문가 모드: 안내와 버튼 하나, 돌아오면 유지
    await page.locator('#top-home').click();
    await page.getByRole('button', { name: /전문가 모드/ }).click();
    assert.match(await page.locator('main').innerText(), /전문가 모드는 준비 중이에요\. 앞으로 이곳에서 재무제표와 가정을 직접 편집할 수 있어요\./);
    assert.equal(await page.locator('main button').count(), 1);
    assert.equal(await page.locator('header button').count(), 0);
    await page.getByRole('button', { name: '간단 모드로 돌아가기' }).click();
    await page.locator('#act-resume').click();
    assert.match(await page.locator('#cell-1').innerText(), /15,888원/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('직접 입력 B사(T10): 배수를 정하기 전엔 EPS·EBITDA까지만', { skip }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, errors } = await open(browser, { width: 390, height: 844 });
    await page.getByRole('button', { name: /내 회사 직접 입력/ }).click();
    await page.locator('#to-check').click();
    assert.match(await page.locator('main').innerText(), /고칠 칸이 \d+개 있어요/);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'f-name', '첫 오류 칸으로 이동');
    const fill = async (id, value) => page.locator('#' + id).fill(value);
    await fill('f-name', 'B사');
    await fill('f-year', '2025');
    await fill('f-seg-s1-name', '본업');
    await fill('f-seg-s1-sales', '500');
    await fill('f-cogs', '300');
    await fill('f-sga', '150');
    await fill('f-da', '20');
    await fill('f-pretax', '45');
    await fill('f-taxExpense', '9');
    await fill('f-issued', '5,000,000');
    await fill('f-treasury', '0');
    await fill('f-netDebt', '50');
    await page.locator('[data-target="f-netDebt"]').click();
    assert.equal(await page.locator('#f-netDebt').inputValue(), '-50');
    const derived = await page.locator('#derived').innerText();
    assert.match(derived, /60%/);
    assert.match(derived, /−5억/);
    assert.match(derived, /20%/);
    await page.locator('#to-check').click();
    assert.match(await h1(page), /기업 확인: B사/);
    assert.match(await page.locator('main').innerText(), /사업보고서의 영업이익과 같나요\?/);
    await page.locator('#op-yes').click();
    assert.equal(await page.locator('#op-yes').getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('.kpis').innerText(), /720원/);
    await page.locator('#to-questions').click();
    assert.match(await liveText(page), /예상 EPS\s*720원/);
    assert.match(await liveText(page), /배수를 정해 주세요/);
    // 사례가 없으면 자동 반영하지 않는다
    await page.locator('#q-s1-price-up').check();
    assert.match(await page.locator('main').innerText(), /근거가 될 과거 사례가 없어요/);
    await page.locator('#unsure-s1-price').click();
    assert.match(await page.locator('main').innerText(), /판단 유보/);

    await page.locator('#step-multiples').click();
    assert.match(await page.locator('main').innerText(), /배수 기본값이 없어요/);
    await fill('mult-per', '10');
    await page.locator('#mult-set-per').click();
    await fill('mult-ev', '6');
    await page.locator('#mult-ev').press('Enter');
    await page.locator('#step-results').click();
    const values = await page.locator('.values').innerText();
    assert.match(values, /7,200원/);
    assert.match(values, /9,400원/);
    // 휴대폰 폭에서 가로로 넘치지 않는다
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `가로 넘침 ${overflow}px`);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
