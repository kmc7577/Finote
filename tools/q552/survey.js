// This module is only in the isolated rehearsal. Never read the exercise answers.
"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const key = "naru-lab-receipt-v1";
  const labels = {volume:"판매량", price:"한 봉지 가격", none:"어려운 질문 없음"};
  const day = 86400000;
  const valid = token => typeof token==="string" && /^[a-f0-9]{64}$/.test(token);
  const choice = () => document.querySelector('#options input:checked')?.value;
  let enabled=false, busy=false, stored, storageOK=true;
  const text = (id, message) => { $(id).textContent=message; };
  function read() {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const r=JSON.parse(raw);
    if (!valid(r.token) || !Object.hasOwn(labels,r.choice) ||
        !["pending","saved","removing"].includes(r.state) ||
        !Number.isSafeInteger(r.revision) || r.revision<1 ||
        !Number.isSafeInteger(r.expiresAt)) throw Error("receipt");
    if (Date.now()>=r.expiresAt) {
      localStorage.removeItem(key);
      return null;
    }
    return r;
  }
  function persist(r) {
    if (r) localStorage.setItem(key,JSON.stringify(r));
    else localStorage.removeItem(key);
    if (localStorage.getItem(key)!==(r?JSON.stringify(r):null)) throw Error("storage");
    stored=r;
  }
  function resetForm() {
    for (const option of $("options").querySelectorAll("input")) option.checked=false;
    $("adult").checked=false;
    text("sent","");
  }
  function render() {
    const saved=stored?.state==="saved";
    const pending=stored?.state==="pending";
    const offer=enabled && storageOK && (!stored || saved);
    $("survey").hidden=$("panel").dataset.stage!=="result" || !offer;
    $("options").disabled=busy;
    $("notice").hidden=!choice();
    $("adult").disabled=busy;
    $("send").disabled=busy || !$("adult").checked;
    $("cancel").disabled=busy;
    text("send",stored?"동의하고 응답 바꾸기":"동의하고 설문 보내기");
    $("receipt").hidden=!stored;
    $("remove").disabled=busy;
    $("recover").disabled=busy;
    $("retry").hidden=!pending || !enabled;
    $("retry").disabled=busy;
    $("own-key").hidden=true;
    text("own-key","");
    text("show-key","내 삭제 키 보기");
    text("history",!stored?"":saved?labels[stored.choice]+" · 이 기기에서 접수 완료 · "+new Date(stored.expiresAt).toLocaleDateString("ko-KR")+" 만료 예정. 다른 기기에서 철회한 내역은 표시되지 않아요.":
      pending?labels[stored.choice]+" · 접수 여부를 확인하지 못했어요. 철회하면 먼저 보낸 답도 지워져요.":
      "철회 완료를 확인하지 못했어요. 다시 철회해 주세요.");
    text("remove",stored?.state==="removing"?"철회 다시 시도하기":"철회하고 응답 삭제하기");
    if (saved && !$("sent").textContent) text("sent","마지막 전송 기록 · "+labels[stored.choice]);
    if (!storageOK) text("receipt-state","이 브라우저에서 전송 기록을 확인할 수 없어 새 설문은 보내지 않아요. 연습은 계속할 수 있어요.");
  }
  function sync(){
    try { stored=read(); storageOK=true; } catch { storageOK=false; }
    render();
  }
  function makeToken(){
    return Date.now().toString(16).padStart(12,"0")+
      Array.from(crypto.getRandomValues(new Uint8Array(26)),b=>b.toString(16).padStart(2,"0")).join("");
  }
  async function request(body){
    const res=await fetch("/api/survey",{
      credentials:"omit", cache:"no-store", redirect:"error",
      signal:AbortSignal.timeout(10000),
      ...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})
    });
    const obj=await res.json();
    if (!res.ok) throw Error(obj.error);
    return obj;
  }
  // Serialize across tabs, and store a recoverable receipt before any send.
  async function run(action){
    if (busy) return;
    busy=true;
    text("receipt-state","");
    render();
    try {
      if(navigator.locks) await navigator.locks.request(key,action);
      else await action();
    } catch {
      text("receipt-state","전송 기록을 안전하게 다룰 수 없어요. 연결과 사이트 데이터 설정을 확인해 주세요.");
    } finally { busy=false; render(); }
  }
  function send(retry){
    const selected=choice();
    if (!enabled || (!retry && (!selected || !$("adult").checked))) return;
    run(async()=>{
      const prior=read();
      if(JSON.stringify(prior)!==JSON.stringify(stored)) {sync(); resetForm(); return;}
      if(retry ? prior?.state!=="pending" : prior && prior.state!=="saved") return;
      const r=retry?prior:{state:"pending",token:prior?.token??makeToken(),choice:selected,
        revision:(prior?.revision??0)+1, expiresAt:prior?.expiresAt??Date.now()+31*day};
      try { persist(r); }
      catch { storageOK=false; return; }
      resetForm();
      try{
        const resp=await request({action:"save",token:r.token,code:"snack",version:"v1",
          notice:"survey-v1",age14:true,consent:true,choice:r.choice,revision:r.revision});
        if(resp.status!=="accepted" || resp.revision!==r.revision || !Number.isSafeInteger(resp.expiresAt)) throw Error();
        if(JSON.stringify(read())!==JSON.stringify(r)) {sync();return;}
        persist({...r,state:"saved",expiresAt:resp.expiresAt});
        text("sent","접수했어요 · "+labels[r.choice]);
        text("receipt-state","설문을 저장했어요.");
      } catch(e) {
        if(["invalid","limited","closed"].includes(e.message) && !retry) {
          if(JSON.stringify(read())===JSON.stringify(r)) persist(prior);
          text("sent","지금은 응답을 받지 못해요. 나중에 다시 시도해 주세요.");
        } else {
          text("receipt-state","접수를 확인하지 못했어요. 전송 기록에서 다시 보내거나 철회할 수 있어요.");
        }
      }
    });
  }
  function remove(recovery){
    const token=recovery?$("recovery-key").value.trim():stored?.token;
    const status=recovery?"recovery-state":"receipt-state";
    if (!valid(token)) {text(status,"삭제 키 64자리를 확인해 주세요.");return;}
    run(async()=>{
      try{
        const prev=read();
        if(prev?.token===token) persist({...prev,state:"removing"});
      } catch { /* Withdrawal must work even when storage is unavailable. */ }
      resetForm();
      try{
        const res=await request({action:"withdraw",token});
        if(res.status!=="removed") throw Error();
        $("recovery-key").value="";
        try { if(read()?.token===token)persist(null); }
        catch { text(status,"서버에서 철회했어요. 기기에는 기록이 남았을 수 있어요.");return; }
        text(status,"철회했어요. 이 키에 해당하는 응답은 남아 있지 않아요.");
      }catch {text(status,"철회를 확인하지 못했어요. 키를 지우지 말고 다시 시도해 주세요.");}
    });
  }
  $("options").onchange=()=>{$("adult").checked=false;render();};
  $("adult").onchange=render;
  $("cancel").onclick=()=>{resetForm();render();$("options").querySelector("input").focus();};
  $("send").onclick=()=>send(false);
  $("retry").onclick=()=>send(true);
  $("remove").onclick=()=>remove(false);
  $("recover").onclick=()=>remove(true);
  $("receipt").querySelector("details").ontoggle=e=>{
    if(!e.target.open) { $("own-key").hidden=true; text("own-key",""); text("show-key","내 삭제 키 보기"); }
  };
  $("show-key").onclick=()=>{
    const visible=$("own-key").hidden;
    $("own-key").hidden=!visible;
    text("own-key",visible?(stored?.token??""):"");
    text("show-key",visible?"삭제 키 감추기":"내 삭제 키 보기");
  };
  window.addEventListener("storage",e=>{if(e.key===key||e.key===null){resetForm();sync();}});
  window.addEventListener("pageshow",()=>{resetForm();sync();});
  window.addEventListener("pagehide",()=>{text("own-key","");$("recovery-key").value="";});
  new MutationObserver(()=>{resetForm();sync();}).observe($("panel"),{attributes:true,attributeFilter:["data-stage"]});
  sync();
  if(!["localhost","127.0.0.1","[::1]"].includes(location.hostname)) return;
  request().then(info=>{
    enabled=info.enabled===true && info.notice==="survey-v1" && info.code==="snack" && info.version==="v1" && info.days===30;
    render();
  }).catch(()=>{enabled=false;render();});
})();
