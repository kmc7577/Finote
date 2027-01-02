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
.results li{display:grid;grid-template-columns:1fr auto;gap:.35rem;padding:.6rem 0;border:0}
.results strong{white-space:nowrap}meter{display:block;width:100%;height:.8rem;grid-column:1/-1;border:none;background:#edf1f9;border-radius:3px;overflow:hidden}
meter::-webkit-meter-bar{background:#edf1f9;border:none}meter::-webkit-meter-optimum-value{background:#265ae9}meter::-moz-meter-bar{background:#265ae9}
#readout:not(:empty){padding:.8rem 0;border-block:1px solid #cbd5e6;color:#172339}
#empty{margin-top:2rem}#empty h2{margin:0}#excluded{font-size:.95rem}
h3{font-size:1.05rem;margin:1.4rem 0 .2rem}h2{line-height:1.4}#counts{display:block;margin-top:1rem}
@media(max-width:32rem){.results li{grid-template-columns:1fr}.results strong{font-size:.94rem}}
</style><main><header><b>나루 · 관리자 전용</b><button id="refresh">새로고침</button></header>
<h1>설문 응답</h1><p id="status" role="status"></p>
<section hidden id="stats"><p>최근 30일 기준이에요. 각 문항에 답한 건수를 100%로 봐요. 같은 사람이 여러 번 참여할 수 있어요.</p>
<div id="empty" hidden><h2>아직 집계할 응답이 없어요</h2>
<p>설문은 선택 사항이에요. 응답이 없으면 어떤 질문이 어려웠는지 알 수 없어요.</p></div>
<div id="report" hidden><label>회사 이름 또는 종목코드<input id="search" type="search" autocomplete="off"></label>
<p id="matched" role="status"></p><strong id="counts"></strong><p id="readout"></p>
<h2>1. 어떤 질문이 가장 어려웠나요?</h2><ol class="results" id="difficulty"></ol>
<h2 id="second"></h2><ol class="results" id="understanding"></ol>
<h3>많이 고른 질문 10개</h3><p>각 회사의 1번 응답 중 해당 질문을 고른 비율이에요.</p>
<ol id="rank"></ol><h2>회사별 응답</h2><div id="companies"></div></div><p id="excluded"></p>
</section></main><script src="/admin/summary.js"></script></html>`;
export const client=String.raw`"use strict";
(()=>{const el=id=>document.getElementById(id);
  const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const num=n=>n.toLocaleString("ko-KR")+"건";
  const normalize=s=>s.normalize("NFKC").replace(/\s+/g,"").toLowerCase();
  let data,epoch=0;
  function clear(){
    data=null;el("stats").hidden=true;
    for(const id of ["readout","difficulty","understanding","second","excluded","rank","companies","counts","matched","status"])el(id).replaceChildren();
  }
  function line(c,q){
    const row=node("li","");
    const label=node("div",q.title);
    label.append(node("small",c.name+" · "+num(c.total)+" 중"));
    row.append(label,node("strong",num(q.n)+" · "+(100*q.n/c.total).toFixed(1)+"%"));
    return row;
  }
  function distribution(rows,options,total){
    rows.className="results";
    rows.replaceChildren(...options.map(o=>{
      const li=node("li","");
      const bar=node("meter","");
      bar.max=total||1;bar.value=o.n;bar.setAttribute("aria-hidden","true");
      li.append(node("span",o.title),node("strong",num(o.n)+" · "+(total?(100*o.n/total).toFixed(1)+"%":"—")),bar);
      return li;
    }));
  }
  function show(){
    if(!data)return;
    const empty=data.total===0 && data.comprehension.total===0;
    el("empty").hidden=!empty;
    el("report").hidden=empty;
    if(empty){el("search").value="";return;}
    const s=normalize(el("search").value);
    const list=data.companies.filter(c=>normalize(c.name).includes(s)||c.code.includes(s));
    const sum=f=>list.reduce((acc,c)=>acc+f(c),0);
    const total=sum(c=>c.total),none=sum(c=>c.none),second=sum(c=>c.comprehension.total);
    el("counts").textContent="난이도 "+num(total)+"  ·  이해도 "+num(second);
    distribution(el("difficulty"),[{title:"어려운 질문을 골랐어요",n:total-none},{title:"어려운 질문은 없었어요",n:none}],total);
    el("second").textContent="2. "+data.comprehension.title;
    const options=data.comprehension.options.map(o=>({...o,n:sum(c=>c.comprehension.options.find(r=>r.id===o.id)?.n??0)}));
    distribution(el("understanding"),options,second);
    const count=id=>options.find(row=>row.id==="understand:"+id)?.n??0;
    const read=second-count("unread");
    el("readout").textContent=!list.length?"":!second?"아직 이해도 응답이 없어요.":
      !read?"이해도 응답은 모두 ‘아직 결과를 살펴보지 않았어요’였어요.":
      "결과를 읽었다고 답한 "+num(read)+" 중 "+num(count("partly")+count("unclear"))+"은 내 답이 한 주 가치로 이어지는 과정이 헷갈리거나 어렵다고 했어요."+
      (count("unread")?" 아직 읽지 않은 "+num(count("unread"))+"은 아래에 따로 표시해요.":"");
    const ranked=list.flatMap(c=>c.questions.map(q=>({q,c}))).sort((a,b)=>b.q.n-a.q.n);
    el("rank").replaceChildren(...ranked.slice(0,10).map(({c,q})=>line(c,q)));
    if(!ranked.length)el("rank").append(node("li","선택된 질문이 없어요."));
    el("matched").textContent=list.length?list.length+"개 회사":"일치하는 응답이 없어요.";
    el("companies").replaceChildren(...list.map(c=>{
      const box=node("details",""),rows=node("ol","");
      const extra=node("ol","");
      box.append(node("summary",c.name+" · 난이도 "+num(c.total)+" · 이해도 "+num(c.comprehension.total)),
        node("h3","1. 난이도"),rows,node("h3","2. 이해도"),extra);
      distribution(extra,c.comprehension.options,c.comprehension.total);
      if(!c.total){rows.append(node("li","응답이 없어요."));return box;}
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
      const sum=fn=>v.companies.reduce((n,c)=>n+fn(c),0);
      if(v.total!==sum(c=>c.total)||v.none!==sum(c=>c.none)||
        v.comprehension.total!==sum(c=>c.comprehension.total)||
        v.companies.some(c=>c.total!==c.none+c.questions.reduce((n,q)=>n+q.n,0)
          || c.comprehension.total!==c.comprehension.options.reduce((n,o)=>n+o.n,0))||
        v.comprehension.options.some(o=>o.n!==sum(c=>c.comprehension.options.find(r=>r.id===o.id)?.n??0)))throw Error();
      data=v;
      el("status").textContent=new Date(v.asOf).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",dateStyle:"short",hour12:false,timeStyle:"short"})+" 한국 시간 · "+(v.open?"접수 중":"접수 중지");
      el("excluded").textContent=v.previous ? "전체에서 이전 질문 버전 "+num(v.previous)+"을 제외했어요." : "";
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
