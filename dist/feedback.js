'use strict';
(()=>{
 const key='finote-03-feedback';
 const box=document.createElement('div');
 box.className='feedback03';
 box.innerHTML=`<button type="button" class="fb-open">✎ 의견 남기기</button>
 <dialog aria-labelledby="fb-title"><form method="dialog"><button class="fb-close" aria-label="닫기">×</button></form>
 <h2 id="fb-title">프리뷰 사용 의견</h2><p id="fb-where"></p>
 <textarea id="fb-note" aria-label="의견" rows="4" maxlength="3000" placeholder="어디에서 불편했나요? 어떻게 바뀌면 좋을까요?"></textarea>
 <p>이 브라우저에만 저장됩니다. 아래에서 의견을 복사해 대화에 붙여넣어 주세요.</p>
 <div><button type="button" id="fb-save">의견 저장</button><button type="button" id="fb-copy">전체 복사</button></div>
 <p role="status"></p><div id="fb-history"></div></dialog>`;
 const actions=document.querySelector('footer .footlinks');
 if(actions)actions.prepend(box);else document.body.append(box);
 const el=q=>box.querySelector(q),modal=el('dialog'),note=el('textarea'),status=el('[role=status]');
 let section='',items=[],ready=true;
 function read(){
  try{
   const saved=JSON.parse(localStorage.getItem(key)||'[]');
   if(!Array.isArray(saved)||!saved.every(v=>typeof v==='string'))throw Error();
   items=saved;ready=true;
  }catch{ready=false;status.textContent='저장 기록을 열 수 없어요. 작성한 내용을 복사해 주세요.'}
  el('#fb-history').textContent=items.slice().reverse().join('\n\n');
  el('#fb-copy').textContent='전체 복사 ('+items.length+')';
 }
 el('.fb-open').onclick=()=>{
  if(!note.value) section=(document.querySelector('.q-step')?.textContent&&document.title+' · '+document.querySelector('.q-step').textContent) || document.querySelector('nav [aria-current="page"]')?.getAttribute('aria-label') || (document.title.includes('추세')?'추세 모드 · ':'간단 모드 · ')+(document.querySelector('nav [aria-current="step"]')?.textContent||'시작 및 설정');
  el('#fb-where').textContent=section;
  status.textContent='';read();modal.showModal();note.focus();
 };
 function entry(){return '[0.4 · '+section+' · '+innerWidth+'×'+innerHeight+'] '+note.value.trim()}
 el('#fb-save').onclick=()=>{
  if(!note.value.trim()){note.focus();return}
  read();if(!ready)return;
  try{localStorage.setItem(key,JSON.stringify([...items,entry()]));note.value='';read();status.textContent='저장했어요.'}
  catch{status.textContent='저장할 수 없어요. 의견을 복사해 주세요.'}
 };
 el('#fb-copy').onclick=async()=>{
  read();const content=[...items,...(note.value.trim()?[entry()]:[])].join('\n\n');
  if(!content){status.textContent='의견을 먼저 적어 주세요.';return}
  try{await navigator.clipboard.writeText(content);status.textContent='복사했어요. 대화에 붙여넣어 주세요.'}
  catch{const range=document.createRange();const list=el('#fb-history');list.textContent=content;range.selectNodeContents(list);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);status.textContent='아래 글을 직접 복사해 주세요.'}
 };
})();
