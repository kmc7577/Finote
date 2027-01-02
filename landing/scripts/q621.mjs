import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import revisions from "../lib/q621-rates.json" with {type:"json"};

export function extendRates(input) {
  const changes=Object.values(revisions).filter(row=>row.code===input.code);
  if (!changes.length || input.rateVersion==="Q6.21") return input;
  const next=structuredClone(input);
  for (const {id,axis,before,calibration} of changes) {
    const matches=next.questions.filter(q=>q.active && q.id===id);
    assert.equal(matches.length,1,id);
    const q=matches[0];
    assert.equal(q.axis,axis,id);
    assert.equal(q.calibration.horizon,calibration.horizon,id);
    assert.deepEqual(q.calibration.rates,before,id);
    const rates=calibration.rates;
    assert.equal(rates.length,7,id);
    assert.deepEqual(rates.slice(2),before.slice(2),id);
    assert.ok(rates.every(Number.isFinite) && rates[0]>-1 && rates[0]<rates[1] && rates[1]<0 && rates[2]===0 &&
      rates[3]>0 && rates[4]>rates[3] && rates[5]===0 && rates[6]===0,id);
    assert.deepEqual(calibration.review520.up,q.calibration.review520?.up,id);
    const down=calibration.review520.down;
    assert.ok(down.n>=down.ind && down.ind>=2 && down.horizon===calibration.horizon && down.source && down.limit,id);
    q.calibration=structuredClone(calibration);
  }
  next.rateVersion="Q6.21";
  next.inputDigest=createHash("sha256").update(input.inputDigest+"|Q6.21|"+JSON.stringify(changes)).digest("hex").slice(0,16);
  return next;
}
