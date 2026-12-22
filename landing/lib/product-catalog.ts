import catalog from "../q31/catalog.json";

type Entry = {name:string; digest:string; questions:number};
export function productFor(code:string): Entry | undefined {
  return Object.hasOwn(catalog,code) ? catalog[code as keyof typeof catalog] : undefined;
}
