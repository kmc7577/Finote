"use client";

// Only a deliberate click moves focus. Never resubmit an answer or change a forecast.
export default function FeedbackHelp({id,hasPeerResult}:{id:string;hasPeerResult?:boolean}){
  if(!id||id==="none"||id==="understand:clear")return null;
  const peer=id==="peer";
  if(peer&&!hasPeerResult)return <p className="mt-2 text-note leading-relaxed text-ink-soft">
    비교기업을 고르면 이익이나 순자산 등에 곱할 배수가 달라져요. 지금 계산에는 비교기업 배수가 들어가지 않아요.
  </p>;
  const summary=id.startsWith("understand:");
  const label=peer?"비교기업이 바꾼 배수 보기":summary?"실적에서 한 주 가치까지 다시 보기":"이 답이 만든 차이 다시 보기";
  function reveal(){
    const target=peer?document.getElementById("peer-details"):summary?
      document.getElementById("value-details")??document.getElementById("result-story"):
      document.getElementById("impact-"+id);
    if(!target)return;
    if(target instanceof HTMLDetailsElement)target.open=true;
    else if(!summary){
      const parent=target.closest("details");
      if(parent)parent.open=true;
      const explanation=target.querySelector("details");
      if(explanation)explanation.open=true;
    }
    const focus=target instanceof HTMLDetailsElement ? target.querySelector("summary") : target;
    focus?.focus({preventScroll:true});
    target.scrollIntoView({block:"start"});
  }
  return <button className="min-h-11 text-left font-semibold text-blue underline underline-offset-4" type="button" onClick={reveal}>{label}</button>;
}
