const firms = [
  {name:'온빛반도체', sector:'반도체', revenue:[670,780,880,1040,1280], profit:[54,70,96,125,192], eps:'1200', pe:'14'},
  {name:'모래물류', sector:'물류', revenue:[930,970,1040,1100,1200], profit:[72,41,12,-20,10], eps:'320', pe:'10'},
];
function value(eps, pe) {
  if (![eps, pe].every(s => /^\d{1,9}(\.\d{1,4})?$/.test(s) && Number(s)>0) || +pe>500) return null;
  const n = Math.round(+eps * +pe);
  return n >= 1 ? n : null;
}
function summary({revenue,profit}) {
  const change = profit[4]-profit[3];
  const sales = (revenue[4]-revenue[3])*profit[3]/revenue[3];
  return {change, sales, margin:change-sales, rate:100*profit[4]/revenue[4]};
}
module.exports = {firms,value,summary};
