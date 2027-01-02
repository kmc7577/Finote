import assert from "node:assert/strict";
import patches from "../../tools/q628/patch.json" with {type:"json"};

// The caller versions the combined changes once, including any wording edits.
export function applyQ628Rates(input) {
  const changes = Object.values(patches).filter(row => row.code === input.code);
  if (!changes.length) return input;
  const next = structuredClone(input);
  for (const {id, axis, before, calibration} of changes) {
    const matches = next.questions.filter(q => q.active && q.id === id);
    assert.equal(matches.length, 1, id);
    const [q] = matches;
    assert.equal(q.axis, axis, id);
    if (q.calibration.review520?.down?.version529 === "Q6.28") {
      assert.deepEqual(q.calibration, calibration, id);
      continue;
    }
    assert.equal(q.calibration.horizon, 24, id);
    assert.equal(q.calibration.parts, 1, id);
    assert.deepEqual(q.calibration.rates, before, id);
    assert.equal((q.calibration.fallback ?? q.calibration).series, "IT.CEL.SETS", id);
    const {rates, review520} = calibration;
    assert.equal(rates.length, 7, id);
    assert.deepEqual(rates.slice(2), before.slice(2), id);
    assert.ok(rates.every(Number.isFinite) && -1 < rates[0] && rates[0] < rates[1] && rates[1] < 0, id);
    const d = review520.down;
    assert.ok(d.horizon === 24 && d.n >= 3 && d.ind >= 2 && d.years.length === d.n &&
      d.n >= d.ind && d.version529 === "Q6.28" && !d.market && !d.pooled && d.limit && d.source, id);
    assert.deepEqual(d.raw, [-rates[1], -rates[0]], id);
    q.calibration = structuredClone(calibration);
  }
  return next;
}
