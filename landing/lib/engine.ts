"use client";
// 기존 앱의 계산 코드(public/engine/)를 브라우저에 불러오고, 새 화면에서 쓰기 쉽게 이어 주는 다리.
// 계산 코드는 고치지 않는다. 숫자는 모두 기존 함수가 만든다.
import manifest from "./engine-manifest.json";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Listener = () => void;

const listeners = new Set<Listener>();
let loading: Promise<void> | null = null;
let ready = false;

// 분석 화면은 /analyze/ 한 단계 아래에 있다. 계산 코드는 사이트 뿌리의 engine/ 폴더에 있다.
export const ENGINE_BASE = "../engine/";

// 기존 코드의 let/const 전역(FinoteQuestions, state, page 등)은 window에 붙지 않아 전역 평가로 읽고 쓴다.
export const evalGlobal = (code: string) => (0, eval)(code);

// g().이름 으로 기존 코드의 전역을 꺼낸다. window에 있으면 그것을, 없으면 전역 이름을 찾는다.
const globals = new Proxy(
  {},
  {
    get(_, key: string) {
      const w = window as any;
      if (key in w) return w[key];
      if (!/^[A-Za-z_$][\w$]*$/.test(key)) return undefined;
      try {
        return evalGlobal(`typeof ${key}==='undefined'?undefined:${key}`);
      } catch {
        return undefined;
      }
    },
    set(_, key: string, value) {
      (window as any)[key] = value;
      return true;
    },
  },
);
export const g = () => globals as any;

export function isReady() {
  return ready;
}

export function subscribe(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function notify() {
  for (const fn of listeners) fn();
}

// 기존 코드가 찾는 자리(#main, #dialog, #toast)를 만든다. 계산기 화면은 #main 안에 그려진다.
function ensureHost() {
  if (document.getElementById("main")) return;
  const main = document.createElement("div");
  main.id = "main";
  main.className = "engine engine-main";
  main.hidden = true;
  document.body.append(main);
  const dialog = document.createElement("dialog");
  dialog.id = "dialog";
  dialog.className = "engine engine-dialog";
  dialog.setAttribute("aria-labelledby", "dialog-title");
  document.body.append(dialog);
  const toast = document.createElement("div");
  toast.id = "toast";
  toast.className = "engine-toast";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  document.body.append(toast);
  // 계산기 안의 버튼 가운데 기존 앱이 문서 전체에서 처리하던 것만 이어 준다.
  const route = (e: Event) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-action]");
    if (!el) return;
    const { action, value, id } = el.dataset;
    const c = (id && g().get?.(id)) || evalGlobal("active()");
    switch (action) {
      case "valuation-card":
        return g().openValuationMethod(c, value);
      case "valuation-lab":
        return g().openValuationLab(c, value);
      case "guidepick":
        return g().openValuationPicker(c);
      case "open-visual-report":
        return g().openVisualReport?.(value);
      case "close":
        return (document.getElementById("dialog") as HTMLDialogElement).close();
    }
  };
  main.addEventListener("click", route);
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog && !dialog.querySelector("form")) dialog.close();
    route(e);
  });
}

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = ENGINE_BASE + src;
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(src + "을(를) 불러오지 못했어요."));
    document.body.append(s);
  });
}

// 제품별 분석의 계산 워커. 회사를 고르는 동안 미리 준비해 두고 모든 회사가 함께 쓴다.
let worker: Worker | null = null;
let requests = 0;
export const nextRequest = () => ++requests;
export function projectionWorker() {
  if (worker) return worker;
  const w = new Worker(ENGINE_BASE + "projection-worker.js");
  // 불러오지 못한 워커는 버리고, 다음에 찾을 때 새로 만든다.
  w.addEventListener("error", () => {
    w.terminate();
    if (worker === w) worker = null;
  });
  return (worker = w);
}

export function loadEngine(onProgress?: (done: number, total: number) => void) {
  if (loading) return loading;
  loading = (async () => {
    ensureHost();
    const list = manifest as string[];
    let done = 0;
    // 한꺼번에 받고, 실행은 넣은 순서대로 한다(async=false).
    await Promise.all(list.map((src) => loadScript(src).then(() => onProgress?.(++done, list.length))));
    // 기존 앱은 상태가 바뀌면 render()로 화면 전체를 다시 그렸다. 이제는 새 화면에 알린다.
    g().render = () => {
      g().__naruCalculator = false;
      notify();
    };
    ready = true;
    notify();
    projectionWorker();
  })();
  return loading;
}

// 기존 앱과 같은 저장 공간(브라우저의 같은 이름표)을 쓴다. 저장한 기록이 그대로 열린다.
export const state = (): any => evalGlobal("state");
export const save = (msg?: string): boolean => evalGlobal("save")(msg);
export const toast = (msg: string) => evalGlobal("toast")(msg);
export const setPage = (n: number) => evalGlobal(`page=${Number(n)}`);
export const company = (id: string): any => evalGlobal("get")(id);
export const companiesAll = (): any[] => evalGlobal("list")(true);

export function focusCompany(id: string) {
  const s = state();
  s.current = id;
  setPage(6);
  try {
    evalGlobal("quietSave")();
  } catch {
    /* 저장이 막혀도 화면은 계속 쓴다 */
  }
}

// 숫자 표기는 기존 앱의 함수를 그대로 쓴다.
export const fmt = {
  krw: (n: number) => evalGlobal("krw")(n) as string,
  nf: (n: number, d = 0) => evalGlobal("nf")(n, d) as string,
  signed: (n: number, d = 1, s = "%") => evalGlobal("signed")(n, d, s) as string,
  cash: (n: number, prec = 2, plus = false) => evalGlobal("cash")(n, prec, plus) as string,
};
