'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {directCpi,hasRetiredSource}=require('../landing/scripts/q545.mjs');
const fits=require('../tools/q545/cpi.json');
const catalog=require('../landing/lib/q626-catalog.json');
const previous=require('../landing/lib/q537-catalog.json');

test('Q5.45 한국 소비자물가 원출처와 기간',()=>{
  assert.equal(new URL(fits.url).hostname,'sdmx.oecd.org');
  assert.match(fits.sha256,/^[a-f0-9]{64}$/);
  assert.equal(fits.end,'2025-12');
  assert.equal(Object.keys(fits.fits).length,5);
  for(const [key,c] of Object.entries(fits.fits)){
    assert.equal(key,c.series+'/'+c.horizon);
    assert.deepEqual(c.years,[2001,2004,2007,2010,2013,2016,2019,2022,2025]);
    assert.equal(c.n,9);
    assert.equal(c.n,c.up+c.down);
    assert.deepEqual(c.pooled,[-1]);
    const [a,b,z,d,e,u,s]=c.rates;
    assert.ok(-1<a && a<b && b<0 && d>0 && d<e);
    assert.deepEqual([z,u,s],[0,0,0]);
  }
});

test('Q5.45 하락 근거만 교체하면서 별도 상승 근거와 저장본을 보존한다',()=>{
  const input={code:'035900',inputDigest:'original',questions:[{id:'035900-Q03',axis:'price',
    calibration:{source:'회사 자료 · 반대 방향 FRED KORCP090000IXNBM',horizon:24,
      version:'Q5.5',rates:[-.02,-.01,0,.03,.07,0,0],status:['이 방향','이 방향','','','','',''],
      fallback:{source:'FRED KORCP090000IXNBM',series:'KORCP090000IXNBM',parts:1,horizon:24}}}]};
  const original=structuredClone(input), result=directCpi(input);
  assert.deepEqual(input,original);
  assert.equal(directCpi(result),result);
  const c=result.questions[0].calibration;
  assert.deepEqual(c.rates.slice(0,2),fits.fits['OECD-KOR-CP09/24'].rates.slice(0,2));
  assert.deepEqual(c.rates.slice(2),input.questions[0].calibration.rates.slice(2));
  assert.equal(c.source,'회사 자료');
  assert.ok(!hasRetiredSource(JSON.stringify(result)));
  input.questions[0].calibration.fallback.series='unknown';
  assert.throws(()=>directCpi(input),/미교체/);
});

test('Q5.45 활성 목록과 과거 자료의 공개 제외 목록',()=>{
  const changed=Object.keys(catalog).filter(k=>catalog[k].digest!==previous[k].digest);
  const peerOnly='002390';
  assert.equal(previous[peerOnly].digest,'41865161316e11c7');
  assert.ok([previous[peerOnly].digest,'e83ee9ab94c46765'].includes(catalog[peerOnly].digest));
  // Q6.15 changed only the general electricity tariff, independently of the CPI series.
  const tariffOnly='015760';
  assert.deepEqual(previous[tariffOnly],{digest:'6c9adc09c1344d7b',questions:6});
  assert.deepEqual(catalog[tariffOnly],{digest:'7b0d4596d8a77112',questions:6});
  // Q6.21 changed volume, never CPI. Prove both sets independently.
  const volume=require('../landing/lib/q618-catalog.json');
  assert.deepEqual(Object.keys(volume).sort(),['000020','048870','059210','357550']);
  for(const [code,row] of Object.entries(volume)){
    assert.deepEqual(row,previous[code]);
    assert.notEqual(row.digest,catalog[code].digest);
  }
  const cpi=changed.filter(code=>code!==peerOnly && code!==tariffOnly && !volume[code]).sort();
  assert.deepEqual(cpi,['004170','005490','023530','032350','035420','035720','035900','039830','041510',
    '063080','069960','139480','181710','251270','253450','259960','397810','403850']);
  const root=process.env.NARU_Q626_EXPORT || path.resolve(__dirname,'../landing/public/engine');
  if(process.env.NARU_Q626_EXPORT)assert.ok(fs.existsSync(path.join(root,'studies')));
  if(!fs.existsSync(path.join(root,'studies'))) return;
  let primary=0,backup=0;
  for(const [code,row] of Object.entries(catalog)) {
    const data=fs.readFileSync(path.join(root,'studies',code+'-'+row.digest+'.json'),'utf8');
    assert.ok(!hasRetiredSource(data),code);
    const entry=JSON.parse(data);
    assert.equal(entry.questions.length,previous[code].questions);
    for(const q of entry.questions) {
      const c=q.calibration;
      if(c.version==='Q5.45') primary++;
      if(c.fallback?.version==='Q5.45') backup++;
    }
  }
  assert.deepEqual([primary,backup],[21,5]);
  // The studies-only export has no legacy products directory.
  const folders=process.env.NARU_Q626_EXPORT && !fs.existsSync(path.join(root,'products'))?['studies']:['products','studies'];
  for(const folder of folders) {
    for(const file of fs.readdirSync(path.join(root,folder))) {
      assert.ok(!hasRetiredSource(fs.readFileSync(path.join(root,folder,file),'utf8')),file);
    }
  }
});
