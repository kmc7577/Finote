// No external scripts, tracking, respondent lists, storage or file export.
export const dashboard=`<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>나루 · 설문 집계</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#172339;font:1rem/1.6 system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
main{max-width:52rem;margin:auto;padding:1.5rem 5% 5rem}h1{font-size:1.65rem;line-height:1.3;margin:1.6rem 0 .5rem}h2{font-size:1.2rem;margin:1.8rem 0 .3rem}p{margin:.5rem 0;color:#3a4760}
header,li{display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap}
header{padding:0 0 1rem;border-bottom:1px solid #d5ddeb;color:#2459e7}button,input{font:inherit;color:inherit;background:white;min-height:2.8rem;border-radius:.8rem;border:1px solid #657da3;padding:.55rem .8rem}
input{width:100%;margin-top:.4rem}button{cursor:pointer;border-color:#2459e7;font-weight:700}button:hover{background:#eaf1ff}button:disabled{color:#465473}label{display:block;font-weight:700;margin-top:1.5rem}
:focus-visible{outline:3px solid #2459e7;outline-offset:3px}strong{color:#1846ba}ol{padding:0;margin:0}
li{border-bottom:1px solid #d5ddeb;padding:1rem 0}li div{flex:1 1 17rem}small{display:block;font-size:.9rem;color:#465473}
details{border-bottom:1px solid #d5ddeb;padding:.4rem 0}summary{cursor:pointer;padding:.8rem 0;font-weight:700}
</style><main><header><b>나루 · 관리자 전용</b><button id="refresh">새로고침</button></header>
<h1>어떤 질문이 가장 어려웠나요?</h1><p id="status" role="status"></p>
<section hidden id="stats"><strong id="counts"></strong><p>최근 30일 동안 받은 응답을 세요. 한 사람이 여러 번 참여할 수 있어요. 이전 버전과 철회한 응답은 아래 순위에 포함하지 않아요.</p>
<label>회사 이름 또는 종목코드<input id="search" type="search" autocomplete="off"></label>
<h2>많이 고른 질문</h2><p>응답 건수 순으로 최대 10개를 보여 줘요. 비율은 해당 회사의 ‘없었어요’를 포함한 응답 중 이 질문을 고른 비중이에요.</p>
<ol id="rank"></ol><h2>회사별 응답</h2><p id="matched" role="status"></p><div id="companies"></div>
<p>어렵다는 응답에는 미래를 예상하기 어렵다는 뜻도 있어요. 건수가 적을 때는 비율을 비교하기 전에 실제 응답 수를 확인해 주세요.</p>
</section></main><script src="/admin/summary.js"></script></html>`;
export const client=String.raw`"use strict";
(()=>{const el=id=>document.getElementById(id);
  const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const num=n=>n.toLocaleString("ko-KR")+"건";
  const normalize=s=>s.normalize("NFKC").replace(/\s+/g,"").toLowerCase();
  let data,epoch=0;
  function clear(){
    data=null;el("stats").hidden=true;
    for(const id of ["rank","companies","counts","matched","status"])el(id).replaceChildren();
  }
  function line(c,q){
    const row=node("li","");
    const label=node("div",q.title);
    label.append(node("small",c.name+" · "+num(c.total)+" 중"));
    row.append(label,node("strong",num(q.n)+" · "+(100*q.n/c.total).toFixed(1)+"%"));
    return row;
  }
  function show(){
    if(!data)return;
    const s=normalize(el("search").value);
    const list=data.companies.filter(c=>normalize(c.name).includes(s)||c.code.includes(s));
    const ranked=list.flatMap(c=>c.questions.map(q=>({q,c}))).sort((a,b)=>b.q.n-a.q.n);
    el("rank").replaceChildren(...ranked.slice(0,10).map(({c,q})=>line(c,q)));
    if(!ranked.length)el("rank").append(node("li","선택된 질문이 없어요."));
    el("matched").textContent=list.length?list.length+"개 회사":"일치하는 응답이 없어요.";
    el("companies").replaceChildren(...list.map(c=>{
      const box=node("details",""),rows=node("ol","");
      box.append(node("summary",c.name+" · "+num(c.total)),rows);
      rows.append(...c.questions.map(q=>line(c,q)),line(c,{title:"어려운 질문은 없었어요",n:c.none}));
      return box;
    }));
  }
  async function load(){
    clear();const version=++epoch;
    el("status").textContent="집계를 확인하고 있어요.";
    try{
      const r=await fetch("/api/admin/summary",{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
      if(!r.ok)throw Error();
      const v=await r.json();
      if(version!==epoch)return;
      data=v;
      el("status").textContent=new Date(v.asOf).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})+" 한국 시간 · "+(v.open?"접수 중":"접수 중지");
      el("counts").textContent="전체 · 현재 버전 "+num(v.total)+" · 어려움 없음 "+num(v.none)+" · 이전 버전 "+num(v.previous);
      el("stats").hidden=false;show();
    }catch{
      if(version===epoch){clear();el("status").textContent="집계를 열 수 없어요. 관리자 인증과 서버 상태를 확인해 주세요.";}
    }
  }
  el("search").oninput=show;
  el("refresh").onclick=load;
  window.addEventListener("pagehide",()=>{epoch++;clear();el("search").value="";});
  window.addEventListener("pageshow",load);
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden){epoch++;clear();}else load();
  });
  setInterval(()=>{
    if(!document.hidden&&data){
      clear();el("status").textContent="표시 시간이 지났어요. 새로고침으로 다시 확인하세요.";
    }
  },300000);
})();`;
