import unavailable from "./unavailable.json";
import prior532 from "./q532-catalog.json";
import prior527 from "./q527-catalog.json";
import prior520 from "./q520-catalog.json";
import prior519 from "./q519-catalog.json";
import catalog from "./q4-catalog.json";
import prior from "./q54-catalog.json";
import current from "./q55-catalog.json";
import reviewed from "./q512-catalog.json";
import previousDefault from "./q517-catalog.json";
import prior618 from "./q618-catalog.json";
import prior626 from "./q626-catalog.json";
import activeCatalog from "./active-catalog.json";
import alternatives from "./study-catalog.json";

type Scope = "refined" | "researched" | "plain" | "tuned" | "checked" | "grounded" | "spaced" | "aligned" | "reviewed" | "latest" | "auto" | "classic" | "focus" | "study";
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
  const old=prior[code as keyof typeof prior];
  if (old) choices.push({...old,name:base.name,kind:"auto",folder:"studies"});
  if (active && active.digest!==old?.digest) choices.push({...active,name:base.name,kind:"latest",folder:"studies"});
  const fresh=reviewed[code as keyof typeof reviewed];
  if(fresh && fresh.digest!==active?.digest) choices.push({...fresh,name:base.name,kind:"reviewed",folder:"studies"});
  const aligned=previousDefault[code as keyof typeof previousDefault];
  if(aligned && aligned.digest!==fresh?.digest) choices.push({...aligned,name:base.name,kind:"aligned",folder:"studies"});
  const spaced=prior519[code as keyof typeof prior519];
  if(spaced && spaced.digest!==aligned?.digest) choices.push({...spaced,name:base.name,kind:"spaced",folder:"studies"});
  const grounded=prior520[code as keyof typeof prior520];
  if(grounded && grounded.digest!==spaced?.digest) choices.push({...grounded,name:base.name,kind:"grounded",folder:"studies"});
  const checked=prior527[code as keyof typeof prior527];
  if(checked && checked.digest!==grounded?.digest) choices.push({...checked,name:base.name,kind:"checked",folder:"studies"});
  const tuned=prior532[code as keyof typeof prior532];
  if(tuned && tuned.digest!==checked?.digest) choices.push({...tuned,name:base.name,kind:"tuned",folder:"studies"});
  const chosen=prior626[code as keyof typeof prior626];
  const latest=activeCatalog[code as keyof typeof activeCatalog];
  const plain=prior618[code as keyof typeof prior618] ?? chosen;
  if(plain && plain.digest!==tuned?.digest) choices.push({...plain,name:base.name,kind:"plain",folder:"studies"});
  if(chosen && chosen.digest!==plain?.digest) choices.push({...chosen,name:base.name,kind:"researched",folder:"studies"});
  if(latest && latest.digest!==chosen?.digest) choices.push({...latest,name:base.name,kind:"refined",folder:"studies"});
  return choices.filter(entry=>!unavailable.includes(code+"-"+entry.digest));
}

export function productFor(code:string,route=""):Entry|undefined {
  const items=versions(code);
  const kind=route.match(/^(?:saved\/[^/]+\/)?(refined|researched|plain|tuned|checked|grounded|spaced|aligned|reviewed|latest|auto|focus|study|classic)\//)?.[1];
  if (kind) return items.find(x=>x.kind===kind);
  // Legacy copies have no route marker. Never reinterpret their answers.
  if (route.startsWith("saved/")) return items.find(x=>x.kind==="classic");
  return items.find(x=>x.kind==="refined") ?? items.find(x=>x.kind==="researched") ?? items.find(x=>x.kind==="plain") ?? items.find(x=>x.kind==="tuned") ?? items.find(x=>x.kind==="checked") ?? items.find(x=>x.kind==="grounded") ?? items.find(x=>x.kind==="spaced") ?? items.find(x=>x.kind==="aligned") ?? items.find(x=>x.kind==="reviewed") ?? items.find(x=>x.kind==="latest") ?? items.find(x=>x.kind==="auto") ?? items.find(x=>x.kind==="focus") ?? items[0];
}

export function exactProduct(code:string,digest:string) {
  return versions(code).find(x=>x.digest===digest);
}
