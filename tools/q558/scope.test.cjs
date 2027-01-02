const test=require("node:test");
const assert=require("node:assert/strict");
const cat=require("../../landing/lib/active-catalog.json");

test("business notes are revision specific, short comparison months follow the chosen method",async()=>{
  const {businessFocus,monthContext}=await import("../../landing/lib/analysis-focus.ts");
  let count=0,rows=0,short=0,def=0;
  const issuers=new Set();
  for(const [code,{digest,questions}] of Object.entries(cat)){
    const data=require("../../landing/public/engine/studies/"+code+"-"+digest+".json");
    assert.equal(data.code,code);
    assert.equal(data.inputDigest,digest);
    assert.equal(data.questions.length,questions);
    const focus=businessFocus(data);
    assert.equal(!!focus,questions<4,code);
    assert.equal(businessFocus({...data,inputDigest:"old"}),"");
    if(focus)count++;
    for(const [key,m] of Object.entries(data.peerProfile.methods)){
      rows++;
      const b={count:m.common,start:m.dates[0],end:m.dates.at(-1)};
      const label=monthContext(data,b,key);
      assert.equal(!!label,m.common>0 && m.common<6);
      assert.equal(monthContext(data,{...b,start:"invalid"},key),"");
      if(!label)continue;
      short++;
      issuers.add(code);
      if(key===data.recommended)def++;
      for(const date of m.dates)assert.ok(label.includes(date.slice(0,4)+"년"));
      assert.equal(label.includes("평균"),b.count===2);
    }
  }
  assert.deepEqual([count,rows,short,issuers.size,def],[41,357,41,38,8]);
});
