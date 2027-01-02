import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import prior from '../lib/q517-catalog.json' with {type:'json'};

// Frozen Q5.17 presentation benchmarks, in fractions. Never recompute on navigation.
// These are spacing decisions, not estimates of company volatility or user preferences.
const medianGap=0.0604693285537647;
export const largeFirstStep=0.15840614613107823;

export function spacePair(small,large) {
  assert(Number.isFinite(large) && small>0 && large>small);
  const excess=large-small-Math.max(medianGap,2*small);
  if(excess<=1e-12) return [small,large];
  // Preserve ordering and most of the near step. The far step absorbs more of the change.
  return [small+Math.min(small,excess/8),large-excess/2];
}

export function spaced(input) {
  assert.equal(input.inputDigest,prior[input.code].digest);
  const d=structuredClone(input);
  let changed=false;
  for (const q of d.questions) {
    const c=q.calibration;
    const original=[...c.rates];
    // Whole orders, timing and segment aggregation are not continuous market quantiles.
    const adjustable=c.n>0 && !q.segments && c.version!=='Q5.16' && c.method.includes('25·75백분위');
    for(const [near,far,sign] of [[1,0,-1],[3,4,1]]) {
      const s=sign*original[near],l=sign*original[far];
      if(adjustable){
        const [a,b]=spacePair(s,l);
        if(a!==s || b!==l) {
          c.rates[near]=sign*a;
          c.rates[far]=sign*b;
          c.spacing={version:'Q5.18',original};
          changed=true;
        }
      }
      if(Math.abs(c.rates[near])>=largeFirstStep) {
        q.choices[near]=q.choices[near].replace(/^조금 /,'');
        q.choices[far]=q.choices[far].replace(/^많이 /,'크게 ');
        q.relativeLabels=true;
        changed=true;
      }
    }
  }
  if(!changed) return input;
  // Preserve the underlying scope, cost version, and all earlier saved analyses.
  d.spacingVersion='Q5.18';
  d.inputDigest=createHash('sha256').update(JSON.stringify([d.spacingVersion,input.inputDigest,
    d.questions.map(q=>[q.id,q.calibration.rates,q.choices])])).digest('hex').slice(0,16);
  return d;
}
