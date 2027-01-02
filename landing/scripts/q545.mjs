// Replace only the selected price/spend evidence after Q5.37. Do not reuse the old widths.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import cpi from '../../tools/q545/cpi.json' with {type:'json'};
import {spacePair} from './spacing.mjs';

const target = {
  KORCPALTT01IXNBM:'_T', KORCP010000IXNBM:'CP01',
  KORCP090000IXNBM:'CP09', KORCP110000IXNBM:'CP11'
};
const exceptions = {
  '005490-Y02':'금속·화학제품의 계약 가격은 가계 물가와 다르게 움직일 수 있어요.',
  '032350-travel-basket':'예약 한 건의 수수료와 항공권 가격을 직접 측정한 값은 아니에요.',
  '035420-N03':'주문당 상품 개수나 구성의 변화까지 측정한 값은 아니에요.',
  '035720-Q54-01':'한국의 여가 물가는 일본에서 받는 만화 한 편 값과 다를 수 있어요.',
  '041510-appearance-price':'출연료는 공연 수요와 개별 계약에 따라 달라요.',
  '253450-airing-price':'방송사가 내는 편성료는 소비자가 내는 요금과 달라요.',
  '253450-rights-price':'판권 가격은 작품과 판매 지역에 따라 달라요.',
  '023530-grocery-price':'생활용품 가격과 매장별 할인은 식품 물가와 다를 수 있어요.',
  '004170-Q54-02':'환율과 면세 할인에 따라 원화로 내는 값이 달라질 수 있어요.'
};

export function hasRetiredSource(text) {
  return /FRED\b|KORCP\w+IXNBM|stlouisfed\.org/i.test(text);
}

function replace(q) {
  const outer=q.calibration;
  const previous=outer.fallback ?? outer;
  if(!Object.hasOwn(target,previous.series)) return;
  assert(['price','spend'].includes(q.axis) && previous.parts===1 && !outer.review520, q.id);
  assert.equal(outer.horizon,previous.horizon);
  const id='OECD-KOR-'+target[previous.series]+'/'+previous.horizon;
  const fit=structuredClone(cpi.fits[id]);
  assert(fit && fit.n>=3 && fit.rates.length===7 && fit.pooled.join(',')==='-1',id);
  fit.provenance={url:cpi.url,sha256:cpi.sha256,from:cpi.start,to:cpi.end,retrieved:cpi.retrieved};
  fit.limit=(exceptions[q.id] ?? (q.axis==='spend'
    ? '물가만 참고해 한 번 결제하는 금액의 변화를 가정했어요.'
    : '이 회사의 실제 판매가격을 조사한 값은 아니에요.'))+' '+fit.limit;
  const raw=[...fit.rates];
  const c=outer.fallback ? outer : fit;
  if (outer.fallback) {
    // Only the falling cases were missing. Keep the independent rising evidence exactly.
    assert.equal(c.version,'Q5.5');
    assert.deepEqual(c.status.map(s=>s.startsWith('이 방향')),[true,true,false,false,false,false,false]);
    const original=c.spacing?.original ?? c.rates;
    raw.splice(3,2,original[3],original[4]);
    c.fallback=fit;
    c.source=c.source.split(' · 반대 방향')[0];
    c.status[0]=c.status[1]='이 방향은 하락 사례가 적어 한국의 오락·문화 물가를 참고했어요.';
    delete c.spacing;
  } else q.calibration=fit;
  c.rates=[...raw];
  for(const [near,far,sign] of [[1,0,-1],[3,4,1]]) {
    const [small,large]=spacePair(raw[near]*sign,raw[far]*sign);
    c.rates[near]=sign*small;
    c.rates[far]=sign*large;
  }
  if(c.rates.some((r,i)=>r!==raw[i])) c.spacing={version:'Q5.18',original:raw};
}

export function directCpi(input) {
  if(!input.questions.some(q=>hasRetiredSource(JSON.stringify(q.calibration)))) return input;
  const d=structuredClone(input);
  d.questions.forEach(replace);
  assert(!hasRetiredSource(JSON.stringify(d)), '미교체된 통계 근거 '+input.code);
  d.inputDigest=createHash('sha256').update(JSON.stringify(['Q5.45',input.inputDigest,d.questions])).digest('hex').slice(0,16);
  return d;
}
