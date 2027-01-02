import {refineAnalysis} from "./q633.mjs";
import {extendRates} from "./q621.mjs";
import {extendTariff} from "./q615.mjs";
import {addOctober} from "./peer-months.mjs";
import {directCpi,hasRetiredSource} from './q545.mjs';
import {revise} from "./q537.mjs";
import {tune} from "./tune.mjs";
import {refine} from "./refine.mjs";
import {strengthen} from "./strengthen.mjs";
import {spaced} from "./spacing.mjs";
import {aligned, updatedMix} from "./aligned.mjs";
import {reviewed} from "./reviewed.mjs";
import {legacy54,automatic} from './automatic.mjs';
import {studies} from './studies.mjs';
import { applyQ4 } from "./q4.mjs";
import { createHash } from "node:crypto";
// 기존 앱(dist/)의 계산 코드를 새 사이트로 그대로 옮긴다. 손으로 고치지 않는다.
// - dist/index.html이 읽는 스크립트를 같은 순서로 public/engine/에 복사한다.
// - app.js는 앞쪽 정의 부분만 잘라 app-core.js로 만든다(화면을 그리고 이벤트를 거는 뒷부분은 뺀다).
// - 계산기 화면이 쓰는 기존 CSS는 .engine 아래로 범위를 좁혀 engine.css 하나로 합친다.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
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
}));

// Keep the pinned valuation scripts out of the legacy window and script manifest.
const source = path.resolve(here, "../q30");
const workerDir = path.join(out, "q30");
fs.cpSync(path.join(source, "runtime"), workerDir, { recursive: true });
fs.copyFileSync(path.join(source, "bootstrap.js"), path.join(workerDir, "bootstrap.js"));
fs.copyFileSync(path.join(dist, "naru-peers.js"), path.join(out, "naru-peers.js"));
const scripts = JSON.parse(fs.readFileSync(path.join(source, "scripts.json"), "utf8"));
scripts.push("naru-peers.js");
for (const file of scripts) fs.accessSync(path.join(out, file));
// 제품별 분석은 고른 회사의 자료만 받는다.
// - projection-core.js: 계산 코드와 모든 회사가 함께 쓰는 통계. 원래 순서 그대로 한 파일로 묶는다.
// - company/종목코드.js: 그 회사의 공시 자료만 잘라 낸 워커. 이 파일이 core를 부른다.
// - projection-worker.js: 전체 자료를 쓰는 워커. 잘라 낸 워커와 값이 같은지 대조하는 검사에서 쓴다.
const perCompany = ["data/dart-archive.js", "data/segment-bulk.js", "data/audit-statements.js",
  "q30/data/business-evidence.js", "q30/data/product-families.js"];
const read = (f) => fs.readFileSync(path.join(out, f), "utf8");
const code = [...scripts.filter((f) => !perCompany.includes(f)).map(read),
  fs.readFileSync(path.join(source, "worker.js"), "utf8")];
// 업종 평균 비율은 상장사 전체로 계산한다. 회사 하나의 자료만 있을 때는 빌드할 때 구한 값을 쓴다.
const at = "let groups;", own = "let groups=self.naruIndustry;";
if (code.filter((t) => t.includes(at)).length !== 1 || code.join("").split(at).length !== 2)
  throw new Error("업종 평균을 구하는 코드가 바뀌었어요.");
const core = code.map((t) => t.replace(at, own));
// 한 파일로 묶으면 같은 이름의 함수가 서로를 덮어쓸 수 있다. 겹치면 빌드를 멈춘다.
const names = (text) => [...text.matchAll(/^(?:async )?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
const seen = new Set();
for (const name of [...perCompany.map(read), ...core].flatMap(names)) {
  if (seen.has(name)) throw new Error("워커에 같은 이름이 두 번 나와요: " + name);
  seen.add(name);
}
fs.writeFileSync(path.join(out, "projection-core.js"), "'use strict';\n" + core.join("\n;\n"));
const files = [...perCompany, "projection-core.js"];
fs.writeFileSync(path.join(out, "projection-worker.js"), "importScripts(..." + JSON.stringify(files) + ");\n");

// 자료를 자르기 위해 빌드할 때 한 번 실행한다.
const context = (list) => {
  const cx = vm.createContext({ URL, structuredClone, console, self: {}, location: { hash: "" } });
  for (const f of list) vm.runInContext(read(f), cx, { filename: f });
  return (text) => vm.runInContext(text, cx);
};
const full = context(files);
const isCode = (k) => /^[0-9A-Z]{6}$/.test(k);
// 종목코드로 된 표는 그 회사 줄만 남기고, 나머지 값은 그대로 둔다.
const slice = (value, code) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const keys = Object.keys(value);
  if (keys.length > 5 && keys.every(isCode)) return Object.hasOwn(value, code) ? { [code]: value[code] } : {};
  return Object.fromEntries(keys.map((k) => [k, slice(value[k], code)]));
};
const tables = perCompany.flatMap((f) => names(read(f))).map((name) => [name, full(name)]);
fs.mkdirSync(path.join(out, "company"));
function writeCompany(code) {
  const row = full("pubCompanies()").find((c) => c.code === code);
  const group = full("projectionIndustry")(row);
  const cut = tables.map(([name, value]) => {
    let v = slice(value, code);
    if (name === "FinoteDartArchive")
      v = { ...v, dart: { ...v.dart, companies: value.dart.companies.filter((c) => c[0] === code) }, peers: {} };
    return `const ${name}=${JSON.stringify(v)};\n`;
  });
  fs.writeFileSync(path.join(out, "company", code + ".js"), "'use strict';\n" + cut.join("") +
    `self.naruIndustry=new Map([[${JSON.stringify(String(row.ksic ?? "").slice(0, 2))},${JSON.stringify(group)}]]);\n` +
    'importScripts("../projection-core.js");\n');
}

// Only publish reviewed inputs. Unlisted files never enter the web export.
const inputs = path.resolve(here, "../q31");
const catalog = JSON.parse(fs.readFileSync(path.join(inputs, "catalog.json"), "utf8"));
// Only reviewed, derived multiples. No credentials, raw market series or financial downloads.
const extraMonth=process.env.NARU_Q559_FILE ? JSON.parse(fs.readFileSync(process.env.NARU_Q559_FILE,"utf8")) : null;
const profileFile = process.env.NARU_PEERS_FILE;
const profiles = profileFile ? JSON.parse(fs.readFileSync(profileFile, "utf8")) : null;
if (profiles && Object.keys(profiles).length !== Object.keys(catalog).length)
  throw Error("비교기업 자료 수가 분석 목록과 다릅니다.");
if (!profiles) console.warn("NARU_PEERS_FILE 미지정 · 비교 배수 없이 실적만 제공하는 기업이 있습니다.");
const patches = {};
const q4Catalog = {};
for(let batch=1;batch<=20;batch++) {
  const file = path.resolve(here, "../q4",String(batch).padStart(2,"0")+".json");
  for(const patch of JSON.parse(fs.readFileSync(file,"utf8"))) {
    if(patches[patch.code] || !catalog[patch.code]) throw Error("Q4 기업 중복 또는 대상 오류");
    patches[patch.code]=patch;
  }
}
const variants = {}, active = {}, mix = {}, tunedMix = {};
const supplement = process.env.NARU_Q517_PEERS_FILE;
const peerReview = supplement ? JSON.parse(fs.readFileSync(supplement,"utf8")) : null;
if (peerReview && !profiles) throw Error("기존 비교기업 입력을 함께 지정하세요.");
const studyDir = path.join(out, "studies");
fs.mkdirSync(studyDir);
const products = path.join(out, "products");
fs.mkdirSync(products);
// Never emit retired inputs, including direct URLs of historical files.
// Local snapshots keep the values the user actually saw.
const unavailable = new Set();
function writeVersion(directory, row) {
  const bytes=JSON.stringify(row);
  if(hasRetiredSource(bytes)) {
    unavailable.add(row.code+'-'+row.inputDigest);
    return;
  }
  fs.writeFileSync(path.join(directory,row.code+"-"+row.inputDigest+".json"),bytes);
}
for (const [code, entry] of Object.entries(catalog)) {
  if (!/^\d{6}$/.test(code)) throw Error("잘못된 종목코드");
  const bytes = fs.readFileSync(path.join(inputs, code + ".json"));
  const digest = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  let data = JSON.parse(bytes);
  if (digest !== entry.digest || data.code !== code || data.name !== entry.name ||
      data.questions.length !== entry.questions || !data.questions.every(q => q.active))
    throw Error("검토한 입력과 다른 자료 " + code);
  data=applyQ4(data,patches[code]);
  q4Catalog[code]={...entry,digest:data.inputDigest,questions:data.questions.length};
  if (profiles) {
    const p = profiles[code];
    if (!p || !["Q3.23","Q3.24"].includes(p.version) || p.code !== code || p.receipt !== data.receipt ||
        p.name !== data.name || p.recommended !== data.recommended ||
        p.peers.length !== p.names.length || !p.question || !p.why ||
        Object.values(p.methods).some(m => m.weight !== 0.4 || m.common !== m.dates.length || !(m.own > 0)))
      throw Error("비교기업 입력 불일치 " + code);
    data.peerProfile = {...p, digest:createHash("sha256").update(JSON.stringify(p)).digest("hex").slice(0,16)};
    data.recommendationReason = p.recommendationReason;
  }
  writeVersion(products, data);
  const options=studies(data);
  const previous=automatic(data,options);
  const baseline=reviewed(previous);
  const previousDefault=aligned(baseline,peerReview);
  const prior519=spaced(previousDefault);
  const prior520=strengthen(prior519);
  const prior527=refine(prior520);
  const prior532=tune(prior527);
  const prior558=directCpi(revise(prior532));
  const october=addOctober(prior558,extraMonth);
  const prior618=extendTariff(october);
  const prior626=extendRates(prior618);
  const selected=refineAnalysis(prior626);
  if (selected!==prior626) writeVersion(studyDir,prior626);
  if (selected!==prior618) writeVersion(studyDir,prior618);
  if (selected!==october) writeVersion(studyDir,october);
  if (selected!==prior558) writeVersion(studyDir,prior558);
  if (hasRetiredSource(JSON.stringify(selected))) throw Error("이전 출처가 활성 입력에 남았습니다. "+code);
  if(selected!==prior532)
    writeVersion(studyDir, prior532);
  if(selected!==prior527)
    writeVersion(studyDir, prior527);
  if (selected!==prior520)
    writeVersion(studyDir, prior520);
  if (selected!==prior519)
    writeVersion(studyDir, prior519);
  if (selected!==previousDefault)
    writeVersion(studyDir, previousDefault);
  if (selected!==baseline) {
    writeVersion(studyDir, baseline);
    const revisedMix=updatedMix(baseline,prior527);
    if(prior532.questions.length!==prior527.questions.length) tunedMix[code]=updatedMix(baseline,prior532);
    if(revisedMix) mix[code]=revisedMix;
  }
  if(previous.inputDigest!==selected.inputDigest) {
    writeVersion(studyDir, previous);
  }
  const prior=legacy54(data,options);
  if(prior.inputDigest!==selected.inputDigest) {
    writeVersion(studyDir, prior);
  }
  if(selected) {
    active[code]={digest:selected.inputDigest,questions:selected.questions.length};
    writeVersion(studyDir, selected);
  }
  for (const [kind, alt] of Object.entries(options)) {
    (variants[code]??={})[kind]={digest:alt.inputDigest,questions:alt.questions.length};
    writeVersion(studyDir, alt);
  }
  writeCompany(code);
}

fs.writeFileSync(path.resolve(here,"../lib/unavailable.json"),JSON.stringify([...unavailable].sort(),null,2)+"\n");
fs.writeFileSync(path.resolve(here,"../lib/q530-mix.json"),JSON.stringify(tunedMix,null,2)+"\n");
fs.writeFileSync(path.resolve(here,"../lib/q517-mix.json"),JSON.stringify(mix,null,2)+"\n");
fs.writeFileSync(path.resolve(here,"../lib/active-catalog.json"),JSON.stringify(active,null,2)+"\n");
fs.writeFileSync(path.resolve(here,"../lib/study-catalog.json"),JSON.stringify(variants,null,2)+"\n");
fs.writeFileSync(path.resolve(here,"../lib/q4-catalog.json"),JSON.stringify(q4Catalog,null,2)+"\n");

// 첫 화면의 회사 목록. 계산 코드를 받지 않고도 이름과 종목코드로 찾을 수 있게 한다. 순서와 회사 수는 기존 앱의 list()와 같다.
const industries = [];
const issuers = [...full("companies").filter((c) => !c.demo), ...full("pubCompanies()")].map((c) => {
  if (!industries.includes(c.industry)) industries.push(c.industry);
  return [c.id, c.code, c.name, industries.indexOf(c.industry)];
});
fs.writeFileSync(path.resolve(here, "../lib/company-index.json"),
  '{"industries":' + JSON.stringify(industries) + ',"issuers":[\n' + issuers.map((c) => JSON.stringify(c)).join(",\n") + "\n]}\n");

// 회사 소개의 매출 구성 그림. 기존 앱의 함수가 만든 결과를 그대로 저장한다.
const overview = path.join(out, "overview");
fs.mkdirSync(overview);
const view = context(["shared/engine.js", "finance.js", "data/latest-data.js", "latest.js", "estimate.js", "forecast-horizon.js",
  "questions.js", "simple/samsung.js", "data/public-data.js", "data/dart-archive.js", "data/segment-bulk.js", "data/audit-statements.js",
  "corporate-facts.js", "q30/bootstrap.js", "public.js", "company-evidence.js", "revenue-composition.js", "revenue-view.js"]);
const samsung = view("({f:SamsungSimple.baseline(companies.find(c=>c.id==='ss'),FinoteLatestData.companies.ss),filing:SamsungSimple.filing})");
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
fs.writeFileSync(path.join(overview, "005930.json"), JSON.stringify({ samsung: {
  f: pick(samsung.f, ["sales", "cost", "selling", "op", "receipt", "quarterSales"]), filing: pick(samsung.filing, ["current", "segments"]) } }));
fs.writeFileSync(path.join(overview, "271560.json"), JSON.stringify({ html: view("salesOverview(pubCompanies().find(c=>c.code==='271560'),true)") }));

// 기업 소개와 질문의 과거 실적. 검색 단계에서 전체 재무 자료를 내려받지 않는다.
// 공시한 연간 금액(억 원)과 같은 연도의 ECOS 영업이익률(%)만 사용한다.
const insights = path.join(out, "insights");
fs.mkdirSync(insights);
const ecos = view("PUB.ecos");
const composition = view("FinoteRevenueComposition");
for (const company of view("pubCompanies()")) {
  const { code, name, dart, rows, ksic } = company;
  if (!isCode(code)) throw Error("과거 실적의 종목코드를 확인해 주세요.");
  const correction = patches[code]?.statementCorrection;
  if (correction) {
    const last=rows.at(-1);
    const patch=patches[code];
    if(last[0]!==2025 || Math.abs(last[1]*1e8-correction.previousSales)>1)
      throw Error("과거 실적의 버전을 확인해 주세요. "+code);
    rows[rows.length-1]=[last[0],patch.engineSalesWon/1e8,patch.engineOpWon/1e8,correction.net/1e8];
  }
  const mix = composition.match(company);
  const breakdown = mix && mix.kind !== "gross" && mix.rows.every(row=>Number.isFinite(row.ratio))
    ? { period:mix.period, scope:mix.scope, url:mix.url, kind:mix.kind, total:mix.totalEok,
        rows:mix.rows.map(({name,amount,ratio})=>({name,amount,ratio})).sort((a,b)=>b.amount-a.amount) }
    : null;
  const industry = ecos.industries?.[company.ecos];
  const opm = industry?.years?.[rows.at(-1)[0]]?.opm;
  const sector = industry?.name && Number.isFinite(opm)
    ? { name: industry.name, opm, date: ecos.extracted } : null;
  fs.writeFileSync(path.join(insights, code + ".json"), JSON.stringify({
    code, name, breakdown, scope: dart.fs, date: dart.extracted, rows, sector,
    revenue: code === "035420" || /^(641|65|66)/.test(ksic) ? "영업수익" : "매출",
  }));
}
