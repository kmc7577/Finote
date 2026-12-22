// 회사 이름표. 계산 자료를 받지 않고 회사를 찾고 고르는 데 쓴다. company-index.json은 빌드할 때 만든다.
import data from "./company-index.json";

export type Issuer = { id: string; code: string; name: string; industry: string };
export const issuers: Issuer[] = (data.issuers as [string, string, string, number][])
  .map(([id, code, name, k]) => ({ id, code, name, industry: data.industries[k] }));

// 기존 앱의 canonicalIssuer와 같다. 자세한 자료가 있는 세 회사는 예전 주소로 와도 같은 회사로 연다.
const canonical: Record<string, string> = { d005930: "ss", d000660: "sk", d035420: "nv" };
const byId = new Map(issuers.map((c) => [c.id, c]));
export const issuerFor = (id: string) => byId.get(canonical[id] ?? id);

// 이 브라우저에 저장된 기록을 읽기만 한다. 고치거나 옮기는 일은 기존 앱의 코드가 맡는다.
export type Saved = { drafts: { id: string; name: string; saved: number }[]; custom: Issuer[] };
export function readSaved(raw: string | null): Saved {
  const none: Saved = { drafts: [], custom: [] };
  try {
    const s = JSON.parse(raw ?? "null");
    if (!s || typeof s !== "object") return none;
    const custom: Issuer[] = (Array.isArray(s.custom) ? s.custom : [])
      .filter((c: Issuer) => c && typeof c.id === "string" && typeof c.name === "string")
      .map((c: Issuer) => ({ id: c.id, code: String(c.code ?? ""), name: c.name, industry: String(c.industry ?? "") }));
    const ids = [
      ...(Object.keys(s.samsung?.draft?.answers ?? {}).length ? ["ss"] : []),
      ...Object.keys(s.questions ?? {}).filter((id) => Object.keys(s.questions[id]?.answers ?? {}).length),
    ];
    const drafts = ids.flatMap((id) => {
      const c = byId.get(id) ?? custom.find((x) => x.id === id);
      const saved = (id === "ss" ? s.samsung?.saved?.length : s.questionHistory?.[id]?.length) ?? 0;
      return c ? [{ id, name: c.name, saved }] : [];
    });
    return { drafts, custom };
  } catch {
    return none;
  }
}
