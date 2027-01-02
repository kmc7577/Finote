export const page=`<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>나루 · 비공개 설문 테스트</title>
<style>
[hidden]{display:none!important}*{box-sizing:border-box}body{background:#f5f7fc;color:#14233d;font:1rem/1.6 system-ui,sans-serif;word-break:keep-all;margin:0}
main{max-width:36rem;margin:5vh auto;padding:1.4rem;background:white;border-radius:1.5rem}
header{display:flex;justify-content:space-between;align-items:center;color:#2159e6}a{color:#1744ba}
h1{font-size:1.45rem;line-height:1.4}p{color:#465674}fieldset{border:0;margin:0;padding:0}
label,button{display:block;width:100%;font:inherit;padding:.85rem;border:1px solid #ced7e9;border-radius:1rem;margin:.6rem 0}
input{accent-color:#2159e6}label:has(:checked){background:#eef4ff;border-color:#2159e6}
button{font-weight:bold;background:#2159e6;color:white;cursor:pointer}button:disabled{background:#5a6985;cursor:default}
#remove{color:#204996;background:white}#status{min-height:3rem;color:#11388f}
</style><main><header><b>나루 · 비공개 테스트</b><a href="/admin/">관리자 집계</a></header>
<h1>어떤 질문이 가장 어려웠나요?</h1>
<p>가상 회사 나루과자의 설문입니다. 테스트 응답만 보내세요.</p>
<fieldset id="opts" disabled>
<label><input type="radio" name="q" value="buyers"> 나루과자를 사는 사람이 늘어날까요?</label>
<label><input type="radio" name="q" value="price"> 같은 크기의 나루과자 한 봉지 가격이 오를까요?</label>
<label><input type="radio" name="q" value="none"> 없었어요</label>
<label id="ageRow"><input id="age" type="checkbox"> 만 14세 이상이에요.</label>
<label id="consentRow"><input id="consent" type="checkbox"> 선택한 항목을 Cloudflare에 보내 30일간 집계하는 데 동의해요.</label>
</fieldset>
<p>철회에 필요한 기록은 이 브라우저에 남아요. 브라우저 데이터를 지우기 전에 철회하세요.</p>
<button id="send" disabled>테스트 응답 보내기</button>
<button id="remove" hidden disabled>응답 철회하기</button>
<p id="status" role="status">접수 상태를 확인하고 있어요.</p></main><script src="/survey.js"></script></html>`;
export const script=String.raw`"use strict";
const el=id=>document.getElementById(id),key="naru-guest-v1:000001:0000000000000565";
let busy=false,open=false,receipt=null,offset=0;
function paint(msg){
 const done=receipt?.done;
 el("ageRow").hidden=el("consentRow").hidden=!!done;
 el("send").disabled=busy||!open||done||!el("age").checked||!el("consent").checked||!document.querySelector("input[name=q]:checked");
 el("send").textContent=done?"접수 완료":receipt?"접수 다시 확인":"테스트 응답 보내기";
 el("opts").disabled=busy||!open||!!done;
 document.querySelectorAll("input[name=q]").forEach(q=>q.disabled=!!receipt);
 el("remove").hidden=!receipt;el("remove").disabled=busy||!receipt;
 if(msg)el("status").textContent=msg;
}
async function api(body){
 const r=await fetch("/api/guest/v1",{credentials:"same-origin",mode:"same-origin",referrerPolicy:"strict-origin",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000),
 ...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(); return r.json();
}
async function send(remove){
 if(busy||(!remove&&el("send").disabled)||(remove&&!receipt))return;
 busy=true;paint("처리하고 있어요.");
 try{
  if(!receipt){
   const token=(Date.now()+offset).toString(16).padStart(12,"0")+Array.from(crypto.getRandomValues(new Uint8Array(26)),n=>n.toString(16).padStart(2,"0")).join("");
   const next={token,id:document.querySelector("input[name=q]:checked").value,done:false};
   localStorage.setItem(key,JSON.stringify(next));receipt=next;
  }
  const token=receipt.token;
  if(JSON.parse(localStorage.getItem(key))?.token!==token)throw Error();
  const result=await api(remove?{action:"withdraw",token}:{action:"save",token,age14:true,consent:true,code:"000001",digest:"0000000000000565",notice:"difficulty-1",id:receipt.id});
  if(result.status!==(remove?"removed":"accepted")||JSON.parse(localStorage.getItem(key))?.token!==token)throw Error();
  if(remove){
   localStorage.removeItem(key);receipt=null;
   document.querySelectorAll("input").forEach(e=>e.checked=false);
  }else{receipt.done=true;localStorage.setItem(key,JSON.stringify(receipt));}
  paint(remove?"응답을 철회했어요.":"서버에서 접수를 확인했어요.");
 }catch{paint("처리 결과를 확인하지 못했어요. 연결과 저장 설정을 확인한 뒤 다시 시도하세요.");}
 finally{busy=false;paint();}
}
el("opts").onchange=()=>paint();el("send").onclick=()=>send(false);el("remove").onclick=()=>send(true);
(async()=>{
 try{
  receipt=JSON.parse(localStorage.getItem(key));
  if(receipt){
   if(!/^[a-f0-9]{64}$/.test(receipt.token)||!["buyers","price","none"].includes(receipt.id)){receipt=null;throw Error();}
   document.querySelector('input[value="'+receipt.id+'"]').checked=true;
  }
  const data=await api();open=data.open===true;offset=data.now-Date.now();
  paint(receipt?.done?"이 기기에 접수 기록이 있어요.":open?"한 가지 항목을 선택해 주세요.":"현재 접수가 중단됐어요.");
 }catch{paint("연결 또는 저장된 접수 기록을 확인해 주세요.");}
})();`;
