// S2 추세 모드 화면 테스트. 통합 프리뷰을 실제 브라우저로 연다.
// Playwright가 없으면 건너뛴다. 실행: node --test tests/trend-ui.test.cjs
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
const URL_ = new URL('trend/#archive', process.env.FINOTE_URL||'http://127.0.0.1:3000/').href;
const skip = playwright ? false : 'Playwright가 없어 화면 테스트를 건너뜀';

async function open(browser, viewport) {
  const context = await browser.newContext({ viewport: viewport || { width: 1180, height: 820 }, hasTouch: true });
  const errors = [];
  // 네트워크 없이 열리는지: file:// 밖으로 나가는 요청은 모두 막고 오류로 센다.
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(new URL(URL_).origin+'/') || url.startsWith('blob:') || url.startsWith('data:')) return route.continue();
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
const mainText = async (page) => (await page.locator('main').innerText()).replace(/\s+/g, ' ');
const h1 = (page) => page.locator('main h1').innerText();
// 패널은 화면을 오가도 열린 채로 남는다: 닫혀 있을 때만 연다.
async function openItem(page, k) {
  const btn = page.locator(`#toggle-${k}`);
  if ((await btn.getAttribute('aria-expanded')) !== 'true') await btn.click();
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('삼성전자(U6): 사업 설명 → 두 항목만 바꾸기 → 배수 → 결과 → 리포트 → 내보내기·불러오기 → 새로고침', { skip }, async () => {
  const browser = await playwright.chromium.launch({executablePath:process.env.CHROMIUM});
  try {
    const { page, errors } = await open(browser);
    assert.match(await h1(page), /흐름은 앱이 이어 가고/);
    assert.equal(await page.locator('.big-choices .choice').count(), 5, 'A사·3사·불러오기');
    await page.locator('#pick-ss').click();
    assert.match(await h1(page), /삼성전자는 어떻게 돈을 버나/);
    const company = await mainText(page);
    assert.match(company, /BM04/);
    assert.match(company, /경기순환/);
    assert.match(company, /3,336,059/, '2025년 매출(억 원)');
    assert.equal(await page.locator('[data-chart] svg').count() >= 2, true, '매출 막대·이익률 선 차트');
    // 원본 공시 링크는 새 창, 다른 외부 요청은 없음
    const links = page.locator('main a[href^="https://"]');
    assert.ok((await links.count()) >= 1);
    assert.equal(await links.first().getAttribute('rel'), 'noopener noreferrer');

    await page.locator('#to-trend').click();
    assert.match(await h1(page), /기본 추세와 바꿀 곳/);
    assert.match(await liveText(page), /예상 EPS 6,624\.98원/);
    assert.match(await liveText(page), /배수를 정해 주세요/);
    // 기본 추세 그대로인 항목은 ‘앱 기본값’
    assert.match(await page.locator('#item-growth').innerText(), /9\.49%/);
    assert.match(await page.locator('#item-margin').innerText(), /11\.97%/);

    // 매출 증가율: 직접 5% + 이유
    await page.locator('#toggle-growth').click();
    assert.equal(await page.locator('#toggle-growth').getAttribute('aria-expanded'), 'true');
    await page.locator('#val-growth').fill('5');
    await page.locator('#set-growth').click();
    assert.equal(await page.locator('#basis-growth').isHidden(), false, '이유 없으면 안내');
    await page.locator('#reason-growth').fill('스마트폰 수요 둔화(가상 이유)');
    assert.equal(await page.locator('#basis-growth').isHidden(), true, '이유를 쓰면 안내가 사라짐');
    // 범위 밖 값은 적용하지 않음
    await page.locator('#val-growth').fill('250');
    await page.locator('#set-growth').click();
    assert.match(await page.locator('#val-err-growth').innerText(), /−90% ~ \+200% 사이의 숫자로 넣어 주세요/);
    await page.locator('#val-growth').fill('5');
    await page.locator('#set-growth').click();
    assert.equal(await page.locator('#val-err-growth').count(), 0);
    assert.equal(await page.locator('#reason-growth').inputValue(), '스마트폰 수요 둔화(가상 이유)', '값을 다시 적용해도 이유 유지');

    // 영업이익률: 2025년 값 고르기
    await page.locator('#toggle-margin').click();
    await page.locator('#case-margin-2025').click();
    assert.equal(await page.locator('#case-margin-2025').getAttribute('aria-pressed'), 'true');
    assert.match(await liveText(page), /예상 EPS 6,935\.25원/);

    await page.locator('#to-multiples').click();
    assert.match(await h1(page), /배수 정하기/);
    assert.match(await mainText(page), /전기·전자 업종/);
    await page.locator('#mult-per').fill('12');
    await page.locator('#mult-set-per').click();
    let lv = await liveText(page);
    assert.match(lv, /83,223원/);
    assert.match(lv, /\+3,723원/);

    await page.locator('#to-results').click();
    assert.match(await h1(page), /결과: 삼성전자 2026년/);
    const values = (await page.locator('.values').innerText()).replace(/\s+/g, ' ');
    assert.match(values, /83,223원/);
    assert.match(values, /79,500원/);
    const res = await mainText(page);
    assert.match(res, /효과의 합이 전체 변화와 달라요/);
    assert.match(res, /\+3,723원/);

    await page.locator('#to-report').click();
    assert.match(await h1(page), /한 장 리포트: 삼성전자\(005930\)/);
    assert.equal(await page.locator('.cell').count(), 7);
    assert.match(await page.locator('#report-status').innerText(), /완성/);
    assert.match(await page.locator('#cell-3').innerText(), /스마트폰 수요 둔화/);
    assert.match(await page.locator('#cell-3').innerText(), /2025년 실제 값/);
    assert.match(await page.locator('.foot').innerText(), /규칙 버전: S2-2026-12-15/);
    await page.locator('#memo').fill('가상 메모: 이익률 회복이 관건');
    await page.locator('#copy-text').click();
    await page.waitForFunction(() => /복사했어요|직접 복사해 주세요/.test(document.querySelector('main').innerText));
    if (/직접 복사해 주세요/.test(await mainText(page))) assert.match(await page.locator('#copy-fallback').inputValue(), /① /);

    // 가정을 바꾸면 메모 확인 안내
    await page.locator('#step-multiples').click();
    await page.locator('#mult-up-per').click();
    await page.locator('#step-report').click();
    assert.match(await page.locator('#memo-stale').innerText(), /메모를 다시 확인하세요/);
    await page.locator('#step-multiples').click();
    await page.locator('#mult-per').fill('12');
    await page.locator('#mult-set-per').click();
    await page.locator('#step-report').click();

    // 내보내기 글
    await page.locator('#top-data').click();
    await page.locator('details.why summary').click();
    const exported = await page.locator('#export-text').inputValue();
    const obj = JSON.parse(exported);
    assert.equal(obj.format, 'finote-trend');
    assert.equal(obj.company, 'ss');
    assert.doesNotMatch(exported, /crtfc_key|apiKey|serviceKey/i);

    // 다른 회사로 바꾼 뒤 손상 파일 → 거부, 지금 상태 유지
    await page.locator('#top-home').click();
    await page.locator('#pick-nv').click();
    assert.match(await h1(page), /NAVER는 어떻게 돈을 버나/);
    await page.locator('#top-data').click();
    await page.locator('#import-text').fill('{"format":"finote-trend", "version": 1, broken');
    await page.locator('#import-go').click();
    assert.match(await mainText(page), /불러오지 못했어요: .*지금 상태는 그대로예요/);
    await page.locator('#data-back').click();
    assert.match(await h1(page), /NAVER/);

    // 정상 파일 → 전체 교체, 같은 결과
    await page.locator('#top-data').click();
    await page.locator('#import-text').fill(exported);
    await page.locator('#import-go').click();
    assert.match(await mainText(page), /불러왔어요/);
    assert.match(await h1(page), /한 장 리포트: 삼성전자/);
    assert.match(await page.locator('#cell-1').innerText(), /83,223원/);
    assert.equal(await page.locator('#memo').inputValue(), '가상 메모: 이익률 회복이 관건');

    // 새로고침 후에도 유지
    await page.reload();
    assert.match(await h1(page), /한 장 리포트: 삼성전자/);
    assert.match(await page.locator('#cell-1').innerText(), /83,223원/);
    await page.locator('#top-home').click();
    assert.match(await page.locator('#act-resume').locator('..').innerText(), /삼성전자 · 바꾼 항목 2개/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('SK하이닉스(휴대폰 390): 업종 이익률 고르기 → 업종 PER → 결과, 가로 넘침 없음', { skip }, async () => {
  const browser = await playwright.chromium.launch({executablePath:process.env.CHROMIUM});
  try {
    const { page, errors } = await open(browser, { width: 390, height: 844 });
    await page.locator('#pick-sk').click();
    assert.match(await mainText(page), /2023/);
    assert.ok((await overflow(page)) <= 0, '기업 화면 가로 넘침');
    await page.locator('#to-trend').click();
    await page.locator('#toggle-margin').click();
    await page.locator('#ind-margin').click();
    assert.equal(await page.locator('#ind-margin').getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('#item-margin').innerText(), /9\.79%/);
    assert.ok((await overflow(page)) <= 0, '바꿀 곳 화면 가로 넘침');
    await page.locator('#to-multiples').click();
    await page.locator('#sector-per').click();
    assert.match(await mainText(page), /9\.33배/);
    assert.match(await liveText(page), /146,096원/);
    await page.locator('#to-results').click();
    const values = (await page.locator('.values').innerText()).replace(/\s+/g, ' ');
    assert.match(values, /146,096원/);
    assert.match(values, /378,389원/);
    assert.ok((await overflow(page)) <= 0, '결과 화면 가로 넘침');
    await page.locator('#to-report').click();
    assert.match(await page.locator('#report-status').innerText(), /완성/);
    assert.match(await page.locator('#cell-3').innerText(), /한국은행/);
    assert.ok((await overflow(page)) <= 0, '리포트 화면 가로 넘침');
    // 320px 좁은 분할 화면
    await page.setViewportSize({ width: 320, height: 700 });
    for (const step of ['company', 'trend', 'multiples', 'results', 'report']) {
      await page.locator(`#step-${step}`).click();
      assert.ok((await overflow(page)) <= 0, `320px ${step} 가로 넘침`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('가상 A사: 사업별 가격·판매량 ± 버튼, 예시 배수, 이유가 없으면 ③ 빈 칸', { skip }, async () => {
  const browser = await playwright.chromium.launch({executablePath:process.env.CHROMIUM});
  try {
    const { page, errors } = await open(browser, { width: 1024, height: 768 });
    await page.locator('#pick-a').click();
    assert.match(await h1(page), /가상 A사.*는 어떻게 돈을 버나/);
    assert.match(await mainText(page), /2\.25%/);
    await page.locator('#to-trend').click();
    let lv = await liveText(page);
    assert.match(lv, /17,121원/);
    assert.match(lv, /16,414원/);
    await page.locator('#toggle-food-price').click();
    await page.locator('#up-food-price').click();
    assert.match(await page.locator('#item-food-price').innerText(), /2\.75%/);
    lv = await liveText(page);
    assert.match(lv, /17,480원/);
    assert.match(lv, /16,653원/);
    await page.locator('#step-report').click();
    assert.match(await page.locator('#report-status').innerText(), /빈 칸 1개: ③/);
    await page.locator('#step-trend').click();
    await openItem(page, 'food-price');
    await page.locator('#reason-food-price').fill('원가 상승 전가(가상 이유)');
    await page.locator('#step-report').click();
    assert.match(await page.locator('#report-status').innerText(), /완성/);
    // 되돌리기
    await page.locator('#step-trend').click();
    await openItem(page, 'food-price');
    await page.locator('#reset-food-price').click();
    assert.match(await liveText(page), /17,121원/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
