'use strict';
// Only set after a reviewed Apps Script deployment and an acknowledged cross-origin test.
const NaruFeedback=(()=>{
 const endpoint='';
 const remote=/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint);
 const reasons=[['word','표현이 어려워요'],['evidence','판단할 정보가 부족해요'],['choice','선택지가 헷갈려요'],['other','그 밖의 이유']];
 const key=code=>'naru-difficulty-v1-'+code;
 function form(c,questions){
  let saved=null;
  if(!remote){
   try{saved=JSON.parse(localStorage.getItem(key(c.code)))}catch{}
   if(saved?.code!==c.code||!['none',...questions.map(q=>q.id)].includes(saved.question))saved=null;
  }
  const checked=id=>saved?.question===id?'checked':'';
  const options=questions.map((q,i)=>{
   const heading=q.variable==='valuation'?'한 주 가치':q.topic;
   const group=i===0||q.variable==='valuation'||questions[i-1].topic!==q.topic;
   const label=(i+1)+'. '+q.label;
   return (group?`<h3>${esc(heading)}</h3>`:'')+
    `<label><input type="radio" required name="question" value="${esc(q.id)}" ${checked(q.id)} aria-label="${esc(label+' · '+heading)}">${esc(label)}</label>`;
  }).join('');
  return `<form class="naru-feedback" data-code="${esc(c.code)}">
   <fieldset><legend>이번 분석에서 가장 답하기 어려웠던 질문은 무엇인가요?</legend>
   ${options}
   <label><input type="radio" name="question" value="none" ${checked('none')}>어려운 질문이 없었어요</label></fieldset>
   <label ${saved&&saved.question!=='none'?'':'hidden'}>이유 선택 (선택 사항)<select name="reason"><option value="">선택 안 함</option>
   ${reasons.map(([id,label])=>`<option value="${id}" ${saved?.reason===id?'selected':''}>${label}</option>`).join('')}</select></label>
   <p class="caption">${remote?'보내기를 누르면 기업 코드와 선택한 문항 번호·이유, 중복 방지용 제출 번호만 나루의 Google 시트로 보내요.':'현재 이 브라우저에만 저장돼요. 의견을 복사해 직접 공유할 수도 있어요.'} 분석 답변과 금액은 포함하지 않아요.</p>
   <div class="feedback-actions"><button class="btn primary" type="submit">${remote?'의견 보내기':'이 기기에 저장'}</button>
   <button class="btn soft" type="button" name="copy">의견 복사</button>
   <button class="btn" type="button" name="skip">건너뛰기</button></div>
   <p role="status">${saved?'이 기기에 저장한 의견을 불러왔어요.':''}</p></form>`;
 }
 function isForm(f){return f?.classList.contains('naru-feedback')}
 document.addEventListener('change',e=>{
  const f=e.target.form;
  if(!isForm(f))return;
  f.elements.reason.parentElement.hidden=f.elements.question.value==='none';
  f.querySelector('[role=status]').textContent='';
 });
 document.addEventListener('click',async e=>{
  const f=e.target.form;
  if(!isForm(f))return;
  if(e.target.name==='skip')f.hidden=true;
  if(e.target.name!=='copy'||!f.reportValidity())return;
  const reason=f.elements.reason,choice=f.querySelector('input:checked');
  const text=[f.dataset.code,choice.getAttribute('aria-label')||choice.parentElement.textContent,choice.value!=='none'&&reason.value?reason.selectedOptions[0].textContent:''].filter(Boolean).join(' · ');
  try{await navigator.clipboard.writeText(text);f.querySelector('[role=status]').textContent='의견을 복사했어요.'}
  catch{f.querySelector('[role=status]').textContent='직접 복사해 주세요. '+text}
 });
 document.addEventListener('submit',async e=>{
  const f=e.target;
  if(!isForm(f))return;
  e.preventDefault();
  const status=f.querySelector('[role=status]'),button=f.querySelector('[type=submit]');
  if(button.disabled)return;
  const code=f.dataset.code,question=f.elements.question.value,reason=question==='none'?'':f.elements.reason.value;
  const content={code,question,reason};
  button.disabled=true;
  try{
   if(!remote){
    localStorage.setItem(key(code),JSON.stringify(content));
    status.textContent='이 기기에 저장했어요. 외부로 보내지 않았어요.';
    return;
   }
   const fingerprint=JSON.stringify(content);
   if(f.dataset.payload!==fingerprint){
    f.dataset.token=crypto.randomUUID();f.dataset.payload=fingerprint;
   }
   const token=f.dataset.token;
   const r=await fetch(endpoint,{method:'POST',body:JSON.stringify({...content,token}),credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)});
   const data=await r.json();
   if(!r.ok||data.ok!==true||data.token!==token)throw Error();
   status.textContent='의견을 받았어요. 고마워요.';
  }catch{
   status.textContent=remote?'수신을 확인하지 못했어요. 다시 보내거나 의견을 복사해 주세요.':'저장할 수 없어요. 의견을 복사해 주세요.';
  }finally{button.disabled=false}
 });
 return {form};
})();
