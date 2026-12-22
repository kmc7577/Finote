const state={questions:{},business:{}};
const esc=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const nf=(n,d=0)=>Number(n).toLocaleString('ko-KR',{minimumFractionDigits:d,maximumFractionDigits:d});
const sign=n=>n>0?'+':n<0?'−':'';
const signed=(n,d=1,s='%')=>sign(n)+nf(Math.abs(n),d)+s;
function cash(n,prec=2,plus=false){
 const a=Math.abs(n),tr=a>=10000;
 const num=tr?nf(a/10000,prec):nf(a,a>0&&a<1?Math.min(4,1-Math.floor(Math.log10(a))):a>0&&a<100&&!Number.isInteger(a)?2:0);
 return (plus?sign(n):n<0?'−':'')+num+(tr?'조':'억');
}
const krw=n=>cash(n)+' 원';
