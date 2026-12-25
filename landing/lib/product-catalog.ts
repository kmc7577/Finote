import catalog from "./q4-catalog.json";
import current from "./active-catalog.json";
import alternatives from "./study-catalog.json";

type Scope = "auto" | "classic" | "focus" | "study";
type Entry = {name:string; digest:string; questions:number; kind:Scope; folder:"products"|"studies"};
const extras:Record<string,Partial<Record<Scope,Pick<Entry,"digest"|"questions">>>>=alternatives;
export function versions(code:string):Entry[] {
  if (!Object.hasOwn(catalog,code)) return [];
  const base=catalog[code as keyof typeof catalog];
  const choices:Entry[]=[{...base,kind:"classic",folder:"products"}];
  for (const kind of ["focus","study"] as const) {
    const row=extras[code]?.[kind];
    if (row) choices.push({...row,name:base.name,kind,folder:"studies"});
  }
  const active=current[code as keyof typeof current];
  if (active) choices.push({...active,name:base.name,kind:"auto",folder:"studies"});
  return choices;
}

export function productFor(code:string,route=""):Entry|undefined {
  const items=versions(code);
  const kind=route.match(/^(?:saved\/[^/]+\/)?(auto|focus|study|classic)\//)?.[1];
  if (kind) return items.find(x=>x.kind===kind);
  // Legacy copies have no route marker. Never reinterpret their answers.
  if (route.startsWith("saved/")) return items[0];
  return items.find(x=>x.kind==="auto") ?? items.find(x=>x.kind==="focus") ?? items[0];
}

export function exactProduct(code:string,digest:string) {
  return versions(code).find(x=>x.digest===digest);
}
