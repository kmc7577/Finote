#!/usr/bin/env node
// simple/src의 index.html·style.css·model.js·app.js를 합쳐 네트워크 없이 열리는 단일 HTML을 만든다.
// 실행: node simple/build.cjs  →  simple/finote-simple.html
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const src = join(__dirname, 'src');
const read = (name) => readFileSync(join(src, name), 'utf8').trim();

function inlineScript(name) {
  const code = read(name);
  if (/<\/script/i.test(code)) throw new Error(`${name}에 </script 문자열이 있어 합칠 수 없어요`);
  return `<script>\n${code}\n</script>`;
}

let html = read('index.html');
const swaps = [
  ['<link rel="stylesheet" href="style.css">', () => `<style>\n${read('style.css')}\n</style>`],
  ['<script src="model.js"></script>', () => inlineScript('model.js')],
  ['<script src="app.js"></script>', () => inlineScript('app.js')],
];
for (const [tagText, make] of swaps) {
  if (!html.includes(tagText)) throw new Error(`index.html에서 ${tagText}를 찾지 못했어요`);
  html = html.replace(tagText, () => make());
}
if (/<script[^>]+src=|<link[^>]+href=|https?:\/\//i.test(html)) throw new Error('외부 파일이나 주소가 남아 있어요');

const out = join(__dirname, 'finote-simple.html');
writeFileSync(out, html + '\n');
console.log(`만들었어요: ${out} (${Buffer.byteLength(html)} bytes)`);
