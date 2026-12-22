import { createHash } from "node:crypto";
// 기존 앱(dist/)의 계산 코드를 새 사이트로 그대로 옮긴다. 손으로 고치지 않는다.
// - dist/index.html이 읽는 스크립트를 같은 순서로 public/engine/에 복사한다.
// - app.js는 앞쪽 정의 부분만 잘라 app-core.js로 만든다(화면을 그리고 이벤트를 거는 뒷부분은 뺀다).
// - 계산기 화면이 쓰는 기존 CSS는 .engine 아래로 범위를 좁혀 engine.css 하나로 합친다.
import fs from "node:fs";
import path from "node:path";
import postcss from "postcss";
import prefixer from "postcss-prefix-selector";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.resolve(here, "../../dist");
const out = path.resolve(here, "../public/engine");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
const srcs = [...html.matchAll(/<script src="([^"?]+)(?:\?[^"]*)?"><\/script>/g)].map((m) => m[1]);
const skip = new Set(["feedback.js"]);
const list = [];
for (const src of srcs) {
  if (skip.has(src)) continue;
  if (src === "app.js") {
    const lines = fs.readFileSync(path.join(dist, "app.js"), "utf8").split("\n");
    const end = lines.findIndex((l) => l.startsWith("document.addEventListener('click'"));
    if (end < 0) throw new Error("app.js 구조가 바뀌었어요: 클릭 처리 시작점을 찾지 못했어요.");
    const core = lines
      .slice(0, end)
      .filter((l) => !l.startsWith("$$('[data-icon]')") && !l.startsWith("addEventListener('resize'"));
    fs.writeFileSync(path.join(out, "app-core.js"), core.join("\n") + "\n");
    list.push("app-core.js");
    continue;
  }
  const to = path.join(out, src);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(dist, src), to);
  list.push(src);
}
fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(list, null, 1));
fs.writeFileSync(path.resolve(here, "../lib/engine-manifest.json"), JSON.stringify(list, null, 1) + "\n");

const cssFiles = [...html.matchAll(/<link rel="stylesheet" href="([^"?]+)/g)].map((m) => m[1]).filter((f) => f !== "feedback.css");
let css = "";
for (const f of cssFiles) css += `/* ${f} */\n` + fs.readFileSync(path.join(dist, f), "utf8") + "\n";
const scoped = await postcss([
  prefixer({
    prefix: ".engine",
    transform(prefix, selector, prefixed) {
      if (/^(:root|html|body)$/.test(selector)) return prefix;
      if (/^(html|body)\s/.test(selector)) return prefix + selector.replace(/^(html|body)/, "");
      if (/^(dialog|dialog::backdrop|#toast)/.test(selector)) return selector.replace(/^dialog/, "dialog.engine-dialog").replace(/^#toast/, "#toast.engine-toast");
      return prefixed;
    },
  }),
]).process(css, { from: undefined });
fs.writeFileSync(path.join(out, "engine.css"), scoped.css);
console.log(`engine: ${list.length}개 스크립트, CSS ${cssFiles.length}개 → public/engine`);

// 상세 리포트 PDF에 넣을 글꼴. 누를 때만 받도록 파일 하나로 묶는다.
const assets = path.join(dist, "report-assets");
const face = (name) => ({
  font: fs.readFileSync(path.join(assets, name + ".zfont")).toString("base64"),
  metrics: fs.readFileSync(path.join(assets, name + "-metrics.bin")).toString("base64"),
  length: Number(fs.readFileSync(path.join(assets, name + "-size.txt"), "utf8")),
});
fs.writeFileSync(path.join(out, "report-fonts.json"), JSON.stringify({
  license: fs.readFileSync(path.join(assets, "FONT-LICENSE.txt"), "utf8"),
  body: face("finote-notes"),
  heading: face("finote-headline"),
}));

// Keep the pinned valuation scripts out of the legacy window and script manifest.
const source = path.resolve(here, "../q30");
const workerDir = path.join(out, "q30");
fs.cpSync(path.join(source, "runtime"), workerDir, { recursive: true });
fs.copyFileSync(path.join(source, "bootstrap.js"), path.join(workerDir, "bootstrap.js"));
const scripts = JSON.parse(fs.readFileSync(path.join(source, "scripts.json"), "utf8"));
for (const file of scripts) fs.accessSync(path.join(out, file));
// 파일마다 서버를 오가면 느린 통신에서 몇 초씩 걸린다. 화면과 함께 쓰는 큰 자료만 따로 읽고(브라우저 캐시를 다시 쓴다)
// 나머지 계산 코드는 원래 순서 그대로 한 파일로 묶는다.
const bigData = scripts.filter((f) => f.startsWith("data/"));
const code = [...scripts.filter((f) => !bigData.includes(f)).map((f) => path.join(out, f)), path.join(source, "worker.js")]
  .map((f) => fs.readFileSync(f, "utf8"));
// 한 파일로 묶으면 같은 이름의 함수가 서로를 덮어쓸 수 있다. 겹치면 빌드를 멈춘다.
const seen = new Set();
for (const text of code)
  for (const [, name] of text.matchAll(/^(?:async )?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) {
    if (seen.has(name)) throw new Error("워커에 같은 이름이 두 번 나와요: " + name);
    seen.add(name);
  }
fs.writeFileSync(path.join(out, "projection-worker.js"),
  "'use strict';\nimportScripts(..." + JSON.stringify(bigData) + ");\n" + code.join("\n;\n"));

// Only publish reviewed inputs. Unlisted files never enter the web export.
const inputs = path.resolve(here, "../q31");
const catalog = JSON.parse(fs.readFileSync(path.join(inputs, "catalog.json"), "utf8"));
const products = path.join(out, "products");
fs.mkdirSync(products);
for (const [code, entry] of Object.entries(catalog)) {
  if (!/^\d{6}$/.test(code)) throw Error("잘못된 종목코드");
  const bytes = fs.readFileSync(path.join(inputs, code + ".json"));
  const digest = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  const data = JSON.parse(bytes);
  if (digest !== entry.digest || data.code !== code || data.name !== entry.name ||
      data.questions.length !== entry.questions || !data.questions.every(q => q.active))
    throw Error("검토한 입력과 다른 자료 " + code);
  fs.writeFileSync(path.join(products, code + "-" + digest + ".json"), bytes);
}
