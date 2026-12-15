
'use strict';
// Private, dated examples only. Replace benchmark data with licensed feeds before public release.
// Aswath Damodaran, NYU Stern, January 2026. US sector tables: Forward PE and Net Margin.
// "count" is the full sector sample, not the number of positive forward estimates.
const referenceData=[
 ['semi','반도체','Semiconductor',66,37.29,30.45],
 ['equip','반도체 장비','Semiconductor Equip',31,41.58,21.32],
 ['elec','일반 전자','Electronics (General)',114,29.61,6.47],
 ['web','인터넷 소프트웨어','Software (Internet)',29,64.81,-.93],
 ['soft','시스템·응용 소프트웨어','Software (System & Application)',309,34.13,25.49],
 ['game','게임 소프트웨어','Software (Entertainment)',77,18.52,29.93],
 ['pharma','제약','Drugs (Pharmaceutical)',228,24.19,18.54],
 ['bio','바이오의약품','Drugs (Biotechnology)',496,63.76,-5],
 ['med','헬스케어 제품','Healthcare Products',204,42.33,9.61],
 ['auto','자동차·트럭','Auto & Truck',33,49.04,1.29],
 ['food','가공식품','Food Processing',78,17.23,2.82],
 ['retail','종합 소매','Retail (General)',23,23.97,5.61]
].map(([key,name,industry,count,pe,net])=>({key,name:'미국 '+name,industry,count,pe,net,date:'2026.01'}));
const {margin,netMargin,growth,effects,judge,price,validateRows,sectorFor,getRef,roundTo,newEstimate,allowed,projection,makeReference,justified,normalizedEps,traits,recommend,readAssumptions,readSentence}=createEngine(referenceData);
