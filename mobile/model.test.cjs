const assert = require('node:assert/strict');
const {firms,summary,value} = require('./model.cjs');
assert.equal(value('1200','9.6'),11520);
assert.equal(value('8000','12'),96000);
for(const bad of ['8천원','','1e3','-20','0','1,000']) assert.equal(value(bad,'10'),null);
assert.equal(value('100','501'),null);
assert.equal(summary(firms[1]).change,30);
for(const f of firms){
  const {sales,margin,change} = summary(f);
  assert.ok(Math.abs(sales+margin-change)<1e-8);
}
console.log('model checks passed');
