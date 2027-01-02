import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import prior from '../lib/q519-catalog.json' with {type:'json'};
import checks from '../../tools/q520/basis.json' with {type:'json'};
import edits from '../../tools/q520/edits.json' with {type:'json'};
import {spacePair,largeFirstStep} from './spacing.mjs';

export function strengthen(input) {
  assert.equal(input.inputDigest,prior[input.code].digest);
  if (!input.questions.some(q=>checks[q.id] || edits[q.id])) return input;
  const d=structuredClone(input);
  for(const q of d.questions) {
    const edit=edits[q.id];
    if(edit) {
      assert(edit.question.endsWith('까요?') && edit.lead && edit.reason);
      q.question=edit.question;
      q.lead=edit.lead;
    }
    const review=checks[q.id];
    if(!review)continue;
    const c=q.calibration;
    c.review520=review;
    for(const [side,sign] of [['up',1],['down',-1]]) {
      const row=review[side];
      if(!row)continue;
      const i=2+sign,j=2+2*sign;
      assert.equal(row.horizon,c.horizon);
      assert.deepEqual(row.old,[sign*c.rates[i],sign*c.rates[j]]);
      if(!row.revised)continue;
      assert(!q.segments && row.risk<row.was && row.n>=6 && row.ind>=3);
      const [a,b]=spacePair(...row.raw);
      assert(a>0 && a<b && (sign>0 || b<1));
      c.rates[i]=a*sign;
      c.rates[j]=b*sign;
      q.choices[i]=(a>=largeFirstStep?'':'조금 ')+q.choices[i].replace(/^조금 /,'');
      q.choices[j]=(a>=largeFirstStep?'크게 ':'많이 ')+q.choices[j].replace(/^(크게|많이) /,'');
    }
    if([1,3].some(i=>Math.abs(c.rates[i])>=largeFirstStep))q.relativeLabels=true;
    else delete q.relativeLabels;
  }
  d.inputDigest=createHash('sha256').update(JSON.stringify(['Q5.20',input.inputDigest,d.questions])).digest('hex').slice(0,16);
  return d;
}
