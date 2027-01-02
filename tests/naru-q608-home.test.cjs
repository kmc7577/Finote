const { test } = require("node:test");
const assert = require("node:assert/strict");
const catalog = require("../landing/lib/q4-catalog.json");
const { normalize, searchCompanies, searchEntry } = require("../landing/lib/company-search.ts");

// 브라우저에서 확인하는 Enter·더 보기 동선의 예상 결과를 회사 이름표와 대조한다.
const index = Object.entries(catalog)
  .map(([code, { name }]) => searchEntry({ code, name }, code === "004370" ? ["신라면·짜파게티"] : []))
  .sort((a, b) => a.company.name.localeCompare(b.company.name, "ko"));
const codes = (text) => searchCompanies(index, normalize(text)).map(row => row.company.code);

test("홈 검색에서 회사명·제품·종목코드가 같은 단일 회사로 이어진다", () => {
  for (const text of ["농심", "농심".normalize("NFD"), " 농 심 ", "신라면", "００４３７０"]) {
    assert.deepEqual(codes(text), ["004370"], text);
  }
  for (const code of Object.keys(catalog)) assert.deepEqual(codes(code), [code]);
  assert.deepEqual(codes("   "), []);
  assert.deepEqual(codes("없는회사이름"), []);
});

test("00 검색은 한 곳으로 좁히지 않고 다음 묶음까지 순서를 보존한다", () => {
  const matches = codes("00");
  const expected = Object.keys(catalog).filter(code => code.includes("00"));
  assert.deepEqual([...matches].sort(), expected.sort());
  assert.deepEqual(matches.slice(6, 8), ["003490", "005160"]);
  assert.deepEqual(matches.slice(20, 22), ["004170", "000100"]);
});
