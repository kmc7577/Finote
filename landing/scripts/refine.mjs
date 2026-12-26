import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import prior from '../lib/q520-catalog.json' with {type:'json'};
import decisions from '../../tools/q521/decisions.json' with {type:'json'};
import {spacePair,largeFirstStep} from './spacing.mjs';

// Only selected directions get a new explanation. Keep every Q5.20 input addressable.
export function refine(input) {
  assert.equal(input.inputDigest,prior[input.code].digest);
  if (!input.questions.some(q=>decisions[q.id])) return input;
  const d=structuredClone(input);
  for (const q of d.questions) {
    const c=q.calibration;
    for (const [key,sign] of [['up',1],['down',-1]]) {
      const patch=decisions[q.id]?.[key];
      if (!patch) continue;
      const side=c.review520[key], i=2+sign, j=i+sign;
      const {expected,...data}=patch;
      assert(side.risk>.1 && side.horizon===c.horizon && data.method521 && data.note521);
      assert(Math.abs(sign*c.rates[i]-expected[0])<1e-6 && Math.abs(sign*c.rates[j]-expected[1])<1e-6);
      Object.assign(side,data);
      if (!data.raw) continue;
      assert(!q.segments && data.n>=6 && data.ind>=3 && !data.pooled && data.risk<=.1);
      const [a,b]=spacePair(...data.raw);
      assert(a>0 && a<b && (sign>0 || b<1) && b-a<=expected[1]-expected[0]+1e-8);
      c.rates[i]=a*sign;
      c.rates[j]=b*sign;
      q.choices[i]=(a>=largeFirstStep?'':'조금 ')+q.choices[i].replace(/^조금 /,'');
      q.choices[j]=(a>=largeFirstStep?'크게 ':'많이 ')+q.choices[j].replace(/^(크게|많이) /,'');
      if([1,3].some(n=>Math.abs(c.rates[n])>=largeFirstStep))q.relativeLabels=true;
      else delete q.relativeLabels;
    }
  }
  d.inputDigest=createHash('sha256').update(JSON.stringify(['Q5.21',input.inputDigest,d.questions])).digest('hex').slice(0,16);
  return d;
}
