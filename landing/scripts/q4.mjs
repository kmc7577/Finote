// Keep Q3 source files immutable. The digest covers text, scale, provenance and calculation version.
import {createHash} from 'node:crypto';
export function applyQ4(data, patch) {
  if (!patch || data.receipt!==patch.receipt || data.code!==patch.code ||
      data.questions.length!==Object.keys(patch.questions).length) throw Error('Q4 공시·문항 대조 실패 '+data.code);
  const {questions, ...fields}=patch;
  const fresh={...data,...fields,modelVersion:'Q4.9'};
  delete fresh.review;
  fresh.questions=data.questions.map(q=>{
    const change=questions[q.id], c=change?.calibration;
    if(!c || !c.method || !c.why || !c.source || !Array.isArray(c.rates) ||
      c.rates.length!==7 || !c.rates.every(Number.isFinite) || !change.axis ||
      !Number.isInteger(c.n) || c.n<0 || !c.grade || !c.limit || !c.version ||
      c.horizon!==(fresh.engineEnd==='2026-09-30'?15:24))
      throw Error('문항 근거·기간 오류 '+q.id);
    const row={...q,...change};
    row.source=row.source.split('; 기존 public-data.js KOSIS')[0];
    if(!(row.base_won>0) || !row.scope || !row.source || row.id!==q.id) throw Error('적용 범위 오류 '+q.id);
    return row;
  });
  fresh.inputDigest=createHash('sha256').update(JSON.stringify(fresh)).digest('hex').slice(0,16);
  return fresh;
}
