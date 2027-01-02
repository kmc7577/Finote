export const normalize = (value:string) => value.normalize("NFKC").replace(/\s+/g,"").toLowerCase();

export function searchEntry<T extends {name:string;code:string}>(company:T,products:string[]=[]){
  return {
    company,
    name:normalize(String(company.name)),
    code:normalize(String(company.code??"")),
    terms:products.map(product=>({product,text:normalize(product)})),
  };
}

export function searchCompanies<T extends ReturnType<typeof searchEntry>>(index:T[],term:string){
  if (!term) return [];
  const rank = ({name,code,terms}:T) =>
    name===term || code===term ? 0 : term.length>1 && terms.some(v=>v.text.startsWith(term)) ? 1 :
      name.startsWith(term) || code.startsWith(term) ? 2 : name.includes(term) ? 3 : 4;
  return index.filter(({name,code,terms})=>name.includes(term)||code.includes(term)||terms.some(v=>v.text.includes(term)))
    .sort((a,b)=>rank(a)-rank(b));
}
