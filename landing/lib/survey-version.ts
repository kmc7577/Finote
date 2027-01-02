import fresh from "./q633-survey.json" with {type:"json"};
import revisions from "./q622-survey.json" with {type:"json"};

// A peer prompt can change while the financial inputs and old analyses stay valid.
// The catalogue verifier checks each version against the actual displayed question.
export function surveyVersion(code:string,digest?:string) {
  const updated:Record<string,{input:string;version:string}>=fresh;
  if(updated[code] && updated[code].input===digest) return updated[code].version;
  const item=revisions[code as keyof typeof revisions];
  return item && item.input===digest ? item.version : digest;
}
