import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import tariff from "../../tools/q615/kepco.json" with {type:"json"};

// Version the one revised input independently so a saved forecast keeps
// its original tariff ladder and a new one cannot reuse its draft answers.
export function extendTariff(input) {
  if (input.code !== "015760" || input.tariffVersion === "Q6.15") return input;
  const next=structuredClone(input);
  const matches=next.questions.filter(q=>q.id===tariff.id && q.active);
  assert.equal(matches.length,1,"일반용 전기 요금 질문 확인 필요");
  const q=matches[0];
  assert.deepEqual(q.calibration.rates,tariff.before);
  assert.equal(q.calibration.horizon,24);
  assert.equal(q.axis,"price");
  Object.assign(q.calibration,structuredClone(tariff.calibration));
  next.tariffVersion="Q6.15";
  next.inputDigest=createHash("sha256").update(input.inputDigest+"|Q6.15|"+JSON.stringify(tariff)).digest("hex").slice(0,16);
  return next;
}
