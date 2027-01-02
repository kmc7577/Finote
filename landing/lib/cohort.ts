// A limited invitation build can narrow the first rehearsal without changing saved analyses.
const ids=(process.env.NEXT_PUBLIC_NARU_COHORT ?? "").split(",").filter(Boolean);
export const restricted=process.env.NEXT_PUBLIC_NARU_INVITE_BETA==="1" && ids.length>0;
export const invited=(code:string)=>!restricted || ids.includes(code);

// An offline preview can carry only the reviewed company workers, without
// the larger legacy runtime. This flag does not enable network collection.
export const studiesOnly=process.env.NEXT_PUBLIC_NARU_STUDIES_ONLY==="1";
