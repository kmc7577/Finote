const {test} = require("node:test");
const assert = require("node:assert/strict");
const {operatingBridge,bridgeLabels,changeFormatter,planningNote} = require("../landing/lib/operating-bridge.ts");

test("PDF compares product changes in one unit and detects a difference after rounding",()=>{
  const parts=[2.034852e12,-12.409e12,.353513e12];
  const total=parts.reduce((sum,v)=>sum+v,0);
  const {format,magnitude,rounded}=changeFormatter([...parts,total]);
  assert.deepEqual(parts.map(format),["+2.03조 원","−12.41조 원","+0.35조 원"]);
  assert.equal(magnitude(total),"10.02조 원");
  assert.notEqual(parts.reduce((sum,v)=>sum+rounded(v),0),rounded(total));
  assert.equal(changeFormatter([11e12,100e6]).format(100e6),"+1.00억 원");
});

test("adjusted forecast bases are explained only with a matching adjustment",()=>{
  assert.equal(planningNote({code:"050120"}),undefined);
  assert.match(planningNote({code:"050120",planning:{expenseWon:5933349000}}),/59\.33억 원/);
  assert.match(planningNote({code:"189690",planning:{expenseWon:0,currentTaxWon:153202000}}),/1\.53억 원/);
  assert.match(planningNote({code:"217590",verifiedStatement:{bridge:{discontinuedWon:-2160633934}}}),/중단한/);
  assert.equal(planningNote({code:"217590",verifiedStatement:{bridge:{discontinuedWon:0}}}),undefined);
});

test("sales minus the cost change equals the profit change on one signed scale",()=>{
  // Deliberately construct fixtures with the actual expense sign.
  for (const [sales,cost] of [[60,45],[60,90],[60,-5],[-60,-40],[-60,-90],[-60,15],
    [0,35],[0,-40],[0,0],[25,25],[-9,0],[1e14,1e14-2000]]) {
    const profit=sales-cost;
    const g=operatingBridge(sales,profit);
    const span=Math.max(Math.abs(sales),Math.abs(cost),Math.abs(profit));
    for (const [bar,x,y] of [[g.sales,0,sales],[g.expenses,sales,profit],[g.profit,0,profit]]) {
      assert.equal(bar.delta,y-x);
      assert.ok(bar.left>=0 && bar.width>=0 && bar.left+bar.width<=100.00001);
      const from=(bar.left-g.zero)*span/100;
      const to=from+bar.width*span/100;
      const tolerance=Math.max(1e-9,span*1e-15);
      assert.ok(Math.abs(from-Math.min(x,y))<=tolerance);
      assert.ok(Math.abs(to-Math.max(x,y))<=tolerance);
    }
  }
});
test("missing inputs and overflow are not silently displayed as unchanged",()=>{
  for (const v of [null,undefined,NaN,Infinity,-Infinity]) {
    assert.equal(operatingBridge(v,0),null);
    assert.equal(operatingBridge(0,v),null);
  }
  assert.equal(operatingBridge(-Number.MAX_VALUE,Number.MAX_VALUE),null);
});
test("one unit within a comparison, with tiny nonzero effects preserved",()=>{
  for(const [s,o,unit] of [[200.48e12,131.15e12,"조 원"],[-2e12,4e10,"조 원"],
    [12e12,1e9,"억 원"],[1e12,1e12-1e6,"억 원"],[2e8,4e8,"억 원"]]){
    const labels=bridgeLabels(s,o);
    for (const x of [s,o-s,o]) assert.ok(labels.format(x).endsWith(unit));
  }
  assert.match(bridgeLabels(12e12,1).format(1),/미만 증가/);
  assert.equal(bridgeLabels(0,0).format(0),"변화 없음");
  assert.equal(bridgeLabels(200.476e12,131.154e12).rounding,true);
  assert.equal(bridgeLabels(200.48e12,131.15e12).rounding,false);
  for (const [s,o] of [[-.11,-.0007],[-1.21,-.088],[5.35,.039],[-.35,-.025]]) {
    assert.equal(bridgeLabels(s*1e8,o*1e8).rounding,true);
  }
});
