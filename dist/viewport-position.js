"use strict";
// Preserve the actual tapped/focused control when content below it is updated.
// Only use this for in-place changes. Page/step navigation moves focus separately.
const FinoteViewportPosition=(()=>{
 function capture(anchor,scope=null){
  const panel=anchor?.closest('dialog')||null;
  const local=panel&&panel.scrollHeight>panel.clientHeight?panel:null;
  const pos=anchor?.isConnected?anchor.getBoundingClientRect().top:null;
  const x=window.scrollX,y=window.scrollY,inner=local?.scrollTop??0;
  const detailNames=new Set(scope?[...scope.querySelectorAll('details[open] > summary')].map(v=>v.textContent.trim()):[]);
  return (target,preferFocus=true)=>{
   if(scope&&detailNames.size)for(const node of scope.querySelectorAll('details > summary'))if(detailNames.has(node.textContent.trim()))node.parentElement.open=true;
   if(target&&preferFocus)target.focus({preventScroll:true});
   if(local?.isConnected)local.scrollTop=inner;
   if(Math.abs(window.scrollY-y)>0.5||Math.abs(window.scrollX-x)>0.5)window.scrollTo({top:y,left:x,behavior:'instant'});
   if(!target?.isConnected||pos===null)return;
   const delta=target.getBoundingClientRect().top-pos;
   if(Math.abs(delta)<=1)return;
   if(local?.isConnected)local.scrollTop+=delta;
   else window.scrollTo({top:window.scrollY+delta,left:x,behavior:'instant'});
  };
 }
 return {capture};
})();
