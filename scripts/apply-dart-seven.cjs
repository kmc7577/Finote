'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {validateRows}=require('../tests/load-model.cjs');
const data=JSON.parse(fs.readFileSync('dart-seven.json','utf8'));
assert.equal(data.name,'OpenDART');
assert.equal(data.status,'ok');
assert.equal(data.year,2025);
const codes=new Set(['005930','000660','000990','042700','058470','039030','240810']);
for(const [code,name,market,,,eps,basis,receipt,rows] of data.companies){
 assert(codes.delete(code));
 assert(name && !/[<>]/.test(name));
 assert(['KOSPI','KOSDAQ'].includes(market));
 assert(eps===null||Number.isFinite(eps));
 assert(['CFS','OFS'].includes(basis));
 assert(/^\d{14}$/.test(receipt));
 assert(validateRows(rows)&&rows.length>=3&&rows.at(-1)[0]===data.year);
}
assert.equal(codes.size,0);
const path='dist/data/public-data.js';
const original=fs.readFileSync(path,'utf8');
const start=original.indexOf('var FINOTE_DATA=')+'var FINOTE_DATA='.length;
const pub=JSON.parse(original.slice(start).trim().replace(/;$/,''));
pub.dart=data;
delete pub.peers;
fs.writeFileSync(path,original.slice(0,start)+JSON.stringify(pub)+';\n');
console.log('OpenDART 7 verified');
