'use strict';
// R3 P03·P07 · 내 리포트. Finote fills numbers, sources and conditional sentences; the author writes causes,
// outlook and counter-arguments. Empty author sections stay '확인 필요'. Notes are copied, never moved.
const str=v=>typeof v==='string'?v:'';
const reportText=[['hypothesis','내 가설','왜 이렇게 가정했나요? 이익이 어떻게 달라질지, 그렇게 보는 이유를 적어 주세요.'],['changeMind','생각을 바꿀 조건','어떤 결과가 나오면 생각을 바꾸겠어요?'],['counter','반대 근거','내 가설과 다르게 흘러갈 수 있는 이유를 적어 주세요.']];
const focusChips=[['growth','매출이 계속 늘까?','매출이 앞으로도 늘어날까?'],['margin','수익성이 좋아질까?','수익성이 더 좋아질까?'],['custom','직접 쓰기','']];
let reportSaved=true;
function myReport(c){
 const r=state.reports?.[c.id]||{};
 return {focus:str(r.focus),question:str(r.question),hypothesis:str(r.hypothesis),changeMind:str(r.changeMind),counter:str(r.counter),
  todo:Array.isArray(r.todo)?r.todo.filter(x=>typeof x==='string'&&x.trim()).slice(0,30):[],stamp:str(r.stamp),stampText:str(r.stampText),savedAt:Number(r.savedAt)||0};
}
const assumptionKey=s=>JSON.stringify([s.mode,s.eps,s.g,s.sales,s.margin,s.direct,s.pe]);
function assumptionText(s){
 const pe=`PER ${ratio(+s.pe||0)}`;
 if(s.mode==='sales')return `매출 성장률 ${signed(+s.sales||0,2)} · 순이익률 ${fv(+s.margin||0,2)}% · ${pe}`;
 if(s.mode==='direct')return `예상 EPS ${fv(+s.direct||0)}원 · ${pe}`;
 return `기준 EPS ${fv(+s.eps||0)}원 · EPS 성장률 ${signed(+s.g||0,2)} · ${pe}`;
}
// touch: the author edited their own words, so remember which assumptions they were written against (review P1-8).
function putReport(c,patch,touch=false){
 const r={...myReport(c),...patch};
 if(touch){const s=assumption(c);r.stamp=assumptionKey(s);r.stampText=assumptionText(s)}
 r.savedAt=Date.now();state.reports={...state.reports,[c.id]:r};reportSaved=quietSave();
 const el=$('#rsave');if(el)el.textContent=reportSaveText(r);
 return r;
}
const reportSaveText=r=>!reportSaved?'이 브라우저에 저장할 수 없어요 · 리포트 복사로 보관하세요':r.savedAt?`자동 저장 · ${new Date(r.savedAt).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'})}`:'쓰는 즉시 이 브라우저에 자동 저장돼요';
const dataLabel=c=>c.demo?'설명용 가상 수치':c.custom?'직접 입력한 실적':c.dart?`DART ${c.dart.year} 사업보고서 (${c.dart.fs==='CFS'?'연결':'별도'}, 접수번호 ${c.dart.rcept})`:'회사 발표 자료에서 옮긴 값 (DART 원문 대조 전)';
function facts(c){
 if(c.rows.length<2||c.rows.some(r=>r.length<4))return ['실적 자료가 없어요. 기업 검색의 직접 입력으로 재무제표를 등록하면 채워져요.'];
 const [a,b]=c.rows.slice(-2);
 return [`${b[0]}년 매출액 ${krw(b[1])}, 전년 대비 ${signed(growth(b[1],a[1]))}`,
 `영업이익 ${krw(b[2])} (${stateText(a[2],b[2])}), 영업이익률 ${pct(margin(a))} → ${pct(margin(b))} (${signed(margin(b)-margin(a),1,'%p')})`,
 `당기순이익 ${krw(b[3])} (${stateText(a[3],b[3])}), 순이익률 ${pct(netMargin(b))}`,
 takeaway(effects(a,b))];
}
// Review P2-3 · conditions first, so a computed value never reads as a fact.
function valueSentence(c,s,v){
 if(v.error)return `지금 가정으로는 주당 계산값을 구하지 못했어요. ${v.error} 기업 분석과 위험 요인은 리포트에 그대로 남아요.`;
 const pe=`PER ${ratio(s.pe)}${s.example?'(계산 예시)':''}`;
 if(s.mode==='sales')return `매출 성장률 ${signed(s.sales,2)}, 순이익률 ${fv(s.margin,2)}%, ${pe}를 가정하면 예상 매출은 ${krw(v.rev)}, 순이익은 ${krw(v.net)}, 예상 EPS는 ${fv(v.projected,0)}원이고 주당 계산값은 ${nf(v.p)}원입니다.`;
 if(s.mode==='direct')return `예상 EPS ${fv(s.direct)}원, ${pe}를 가정하면 주당 계산값은 ${nf(v.p)}원입니다.`;
 return `기준 EPS ${fv(s.eps)}원에 EPS 성장률 ${signed(s.g,2)}, ${pe}를 가정하면 예상 EPS는 ${fv(v.projected,0)}원이고 주당 계산값은 ${nf(v.p)}원입니다.`;
}
// R3 · ask one question about the assumption that departs most from the record.
function guideQuestion(c,s){
 const r=c.rows.at(-1);
 if(s.mode==='sales'&&r.length===4){const base=netMargin(r),d=(+s.margin)-base;if(Math.abs(d)>=.5)return `순이익률을 ${fv(base,1)}%에서 ${fv(+s.margin,1)}%로 가정했어요. ${fv(Math.abs(d),1)}%p ${d>0?'개선':'악화'}될 근거가 있나요?`}
 if(s.mode==='growth'&&Math.abs(+s.g)>=1)return `EPS가 ${signed(+s.g,1)} 달라진다고 가정했어요. 그렇게 보는 근거가 있나요?`;
 if(s.mode==='direct'&&+s.eps>0&&+s.direct>0){const d=growth(+s.direct,+s.eps);if(Math.abs(d)>=1)return `예상 EPS ${fv(+s.direct)}원은 기준 EPS ${fv(+s.eps)}원보다 ${fv(Math.abs(d),1)}% ${d>0?'높아요':'낮아요'}. 그렇게 보는 근거가 있나요?`}
 return '';
}
// R3 · change one variable only; the author's assumption is never overwritten.
function opposite(c,s){
 const r=c.rows.at(-1);
 if(s.mode==='sales'&&r.length===4)return {label:`이익률이 그대로라면 · 순이익률 ${fv(netMargin(r),1)}%`,s:{...s,margin:roundTo(netMargin(r),4)},keep:'매출 성장률과 PER은 그대로예요.'};
 if(s.mode==='growth')return {label:'EPS가 늘지 않는다면 · 성장률 0%',s:{...s,g:0},keep:'기준 EPS와 PER은 그대로예요.'};
 if(s.mode==='direct'&&+s.eps>0)return {label:`기준 EPS ${fv(+s.eps)}원에 머문다면`,s:{...s,mode:'growth',g:0},keep:'PER은 그대로예요.'};
 return null;
}
function reportPage(c){
 const r=myReport(c),s=assumption(c),v=projection(c,s),alt=opposite(c,s),av=alt&&projection(c,alt.s),q=guideQuestion(c,s),n=state.notes[c.id];
 const stale=r.stamp&&r.stamp!==assumptionKey(s)&&[r.hypothesis,r.changeMind,r.counter].some(x=>x.trim());
 const staleBox=stale?`<div class="stale">${icon('info',18)}<p>가정이 바뀌었어요. 글을 쓸 때 <b>${esc(r.stampText)}</b>, 지금 <b>${esc(assumptionText(s))}</b>. 내가 쓴 숫자가 맞는지 확인해 주세요.</p>${button('rack','확인했어요','','tiny')}</div>`:'';
 const area=([k,l,ph])=>`<label class="field">${l}<textarea data-report="${k}" rows="3" maxlength="5000" placeholder="${ph}">${esc(r[k])}</textarea></label>`;
 const imp=(k,from,label)=>n?.[from]?`<button type="button" class="link rimport" data-action="rimport" data-value="${k}:${from}">${icon('add',15)}분석 노트의 ‘${label}’ 가져오기</button>`:'';
 let bars;
 if(alt&&!v.error&&!av.error){
  const top=Math.max(v.p,av.p),d=v.p-av.p;
  bars=`<div class="pairbars">${[['내 가정',v.p,'blue'],[alt.label,av.p,'green']].map(([nm,p,col])=>`<div><div class="row"><span>${esc(nm)}</span><b>${nf(p)}원</b></div><div class="scale"><div style="width:${p/top*100}%;background:var(--${col})"></div></div></div>`).join('')}</div><p class="vhelp">두 가정의 차이는 주당 ${nf(Math.abs(d))}원이에요. ${alt.keep} 내 가정은 바뀌지 않아요.</p>`;
 }else bars=`<p class="caption">${alt?'반대 시나리오를 계산할 수 없어요. '+(av?.error||v.error||''):'이 계산 방식에는 반대 시나리오가 없어요.'}</p>`;
 return `<div class="report">${companyTitle(c,button('rcopy','리포트 복사','copy','primary')+button('page','가정 바꾸기','calc','','data-value="2"'))}
 <p class="rsave" id="rsave" role="status">${reportSaveText(r)}</p>
 <section class="card"><h2>이 회사에서 무엇을 확인해 보고 싶나요?</h2>
 <div class="seg rfocus">${focusChips.map(([k,l])=>`<button data-action="rfocus" data-value="${k}" aria-pressed="${r.focus===k}">${l}</button>`).join('')}</div>
 <input class="rquestion" data-report="question" maxlength="120" value="${esc(r.question)}" placeholder="${esc(c.question||'예) 신제품이 이익률을 끌어올릴 수 있을까?')}" aria-label="내 질문">
 <p class="caption">건너뛰어도 아래 계산과 기록은 바로 쓸 수 있어요.</p></section>
 <section class="card"><div class="row"><h2>실적에서 확인한 사실</h2><span class="tag calc">Finote 계산</span></div>
 <ul class="facts">${facts(c).map(f=>`<li>${f}</li>`).join('')}</ul><p class="caption">자료 · ${dataLabel(c)}${c.caveat&&!c.demo?' · '+c.caveat:''}</p></section>
 <section class="card"><div class="row"><h2>내 해석</h2><span class="tag me">작성자</span></div>${staleBox}
 ${area(reportText[0])}${imp('hypothesis','idea','핵심 가설')}${area(reportText[1])}</section>
 <section class="card"><div class="row"><h2>가정과 주당 계산값</h2><span class="tag mine">내 가정</span></div>
 <p class="rvalue">${valueSentence(c,s,v)}</p>
 ${q?`<div class="prompt"><b>가이드 질문</b><p>${q}</p><div class="rbtns">${button('rwhy','내 해석에 근거 쓰기','pen','tiny soft')}${button('rlater','아직 모르겠어요','','tiny',`data-value="${esc(q)}"`)}</div></div>`:''}
 <p class="caption">작성자의 가정에서 나온 계산값이며 매수·매도 의견이 아니에요. 가정은 밸류에이션 화면에서 바꿀 수 있어요.</p></section>
 <section class="card"><div class="row"><h2>반대 시나리오</h2><span class="tag calc">Finote 계산</span></div>${bars}
 ${area(reportText[2])}${imp('counter','risk','반대 근거와 위험')}</section>
 <section class="card"><div class="row"><h2>다음에 확인할 지표</h2><span class="tag me">작성자</span></div>
 <ul class="todo">${r.todo.map((t,i)=>`<li><span>${esc(t)}</span><button type="button" class="iconbtn" data-action="rtododel" data-value="${i}" aria-label="${esc(t)} 삭제">${icon('close',16)}</button></li>`).join('')||'<li class="caption">아직 없어요. 다음 실적에서 확인할 숫자나 질문을 담아 두세요.</li>'}</ul>
 <form id="rtodo" class="rtodo"><input name="todo" maxlength="200" placeholder="예) 다음 분기 매출총이익률" aria-label="확인할 지표" autocomplete="off"><button class="btn tiny">추가</button></form>
 ${imp('todo','todo','다음에 확인할 점')}</section></div>`;
}
// The stamp records the assumptions the author last confirmed. Typing only sets it the first time;
// afterwards it moves only when the author presses '확인했어요', so a changed assumption stays flagged.
function reportInput(t){const k=t.dataset.report,c=active();putReport(c,{[k]:t.value},k!=='question'&&!myReport(c).stamp)}
function reportAction(action,c,value){
 const r=myReport(c);
 switch(action){
 case 'rfocus':{const chip=focusChips.find(x=>x[0]===value),presets=focusChips.map(x=>x[2]);
  putReport(c,{focus:value,question:chip[2]&&(!r.question||presets.includes(r.question))?chip[2]:r.question});render();
  if(value==='custom')$('.rquestion')?.focus();break}
 case 'rimport':{const [k,from]=value.split(':'),txt=str(state.notes[c.id]?.[from]).trim();if(!txt)break;
  if(k==='todo')putReport(c,{todo:[...r.todo,...txt.split(/\n+/).map(x=>x.trim()).filter(x=>x&&!r.todo.includes(x))].slice(0,30)});
  else putReport(c,{[k]:[r[k],txt].filter(Boolean).join('\n')},true);
  render();toast('분석 노트 원문은 그대로 두고 리포트에 복사했어요.');break}
 case 'rtodoadd':{const t=$('#rtodo input')?.value.trim();if(!t)break;putReport(c,{todo:[...r.todo.filter(x=>x!==t),t].slice(0,30)});render();$('#rtodo input')?.focus();break}
 case 'rtododel':putReport(c,{todo:r.todo.filter((_,i)=>i!==+value)});render();break;
 case 'rack':putReport(c,{},true);render();break;
 case 'rwhy':$('[data-report="hypothesis"]')?.focus();break;
 case 'rlater':if(!r.todo.includes(value))putReport(c,{todo:[...r.todo,value].slice(0,30)});render();toast('다음에 확인할 지표에 담았어요.');break;
 case 'rcopy':copyText(reportCopy(c),'리포트를 복사했어요.','리포트 복사');break;
 }
}
function reportCopy(c){
 const r=myReport(c),s=assumption(c),v=projection(c,s),alt=opposite(c,s),av=alt&&projection(c,alt.s),need=x=>x.trim()||'확인 필요';
 const stale=r.stamp&&r.stamp!==assumptionKey(s)&&[r.hypothesis,r.changeMind,r.counter].some(x=>x.trim());
 return [`${c.name} · 내 리포트 (초안) · ${new Date().toLocaleDateString('ko-KR')}`,
 ...(stale?[`[주의] 글을 쓴 뒤 가정이 바뀌었어요. 글을 쓸 때 ${r.stampText}, 지금 ${assumptionText(s)}. 아래 글의 숫자를 다시 확인해 주세요.`]:[]),`질문: ${need(r.question)}`,
 '',`[실적에서 확인한 사실 · Finote 계산 · ${dataLabel(c)}]`,...facts(c).map(f=>'- '+f),
 '','[내 가설 · 작성자]',need(r.hypothesis),'','[생각을 바꿀 조건 · 작성자]',need(r.changeMind),
 '','[가정과 주당 계산값 · 내 가정]',valueSentence(c,s,v),
 ...(alt&&!v.error&&!av.error?['',`[반대 시나리오 · ${alt.label}]`,`주당 ${nf(av.p)}원 (내 가정과 ${nf(Math.abs(v.p-av.p))}원 차이)`]:[]),
 '','[반대 근거 · 작성자]',need(r.counter),'','[다음에 확인할 지표]',...(r.todo.length?r.todo.map(t=>'- '+t):['확인 필요']),
 '','주당 계산값은 작성자의 가정에서 나온 값이며 매수·매도 의견이 아닙니다.'].join('\n');
}
async function copyText(text,ok,title){
 try{await navigator.clipboard.writeText(text);toast(ok)}
 catch{popup(title,`<textarea rows="14" readonly>${esc(text)}</textarea><p class="caption">자동 복사가 막힌 화면이에요. 내용을 길게 눌러 전체 선택한 뒤 복사하세요.</p>`);$('textarea',dlg).select()}
}

// First-use intro (review guidance). Shown once per device; '앱 소개' in the footer reopens it.
const introKey='finote-intro-v1';
function introSteps(){
 const bars=[['순이익률 10%',16500,'green'],['순이익률 12%',19800,'blue']].map(([n,p,col])=>`<div><div class="row"><span>${n}</span><b>${nf(p)}원</b></div><div class="scale"><div style="width:${p/198}%;background:var(--${col})"></div></div></div>`).join('');
 return [
 ['Finote에 오신 걸 환영해요','<p>Finote는 내 투자 생각을 숫자로 검산하고 기록하는 노트예요.</p><p><b>종목을 추천하거나 매매 시점을 알려주지 않아요.</b> 화면의 계산값은 모두 내가 정한 가정에서 나와요.</p>'],
 ['세 단계로 써요','<ol class="steps"><li><b>실적 보기</b><span>기업 분석 · 기업 비교</span></li><li><b>가정 세우기</b><span>밸류에이션</span></li><li><b>계산하고 기록하기</b><span>내 리포트 · 분석 노트</span></li></ol>'],
 ['숫자는 세 종류예요','<div class="kinds"><p><span class="tag calc">Finote 계산</span>실적 자료로 Finote가 계산한 값이에요. 지금 들어 있는 실적은 회사 발표 자료에서 옮긴 값이고, DART 원문 대조는 다음 단계예요.</p><p><span class="tag mine">내 가정</span>성장률, 이익률, PER처럼 내가 정한 값이에요.</p><p><span class="tag me">작성자</span>변화의 원인, 전망, 반대 근거처럼 내가 쓴 글이에요.</p></div>'],
 ['직접 해 보기',`<p>계산 예시에서 매출 10% 성장과 PER 15배를 두고 순이익률만 10%에서 12%로 바꾸면 주당 계산값이 <b>16,500원에서 19,800원</b>으로 바뀌어요.</p><div class="pairbars">${bars}</div>`],
 ['기록은 이 브라우저에 저장돼요','<p>가정과 리포트는 쓰는 즉시 이 기기의 브라우저에 자동 저장돼요. 다른 기기와 동기화되지는 않아요.</p><p>화면 아래 <b>백업 및 복원</b>에서 백업 내용을 복사해 두세요. iPad Safari에서는 공유 → 홈 화면에 추가로 열면 저장 공간이 더 오래 유지돼요.</p>'],
 ['어디서 시작할까요?',`<div class="footbtn">${button('introgo','관심 기업 고르기','search','primary','data-value="pick"')}</div>`]];
}
function openIntro(i=0){
 try{localStorage.setItem(introKey,'1')}catch{}
 const steps=introSteps(),[t,body]=steps[i],last=steps.length-1;
 popup(t,`<div class="intro">${body}</div><div class="introfoot"><span>${i+1} / ${steps.length}</span>${i?button('intro','이전','','tiny',`data-value="${i-1}"`):button('close','건너뛰기','','tiny')}${i<last?button('intro','다음','','tiny primary',`data-value="${i+1}"`):''}</div>`);
}
function maybeIntro(){let seen=false;try{seen=localStorage.getItem(introKey)==='1'}catch{}if(!seen)openIntro(0)}
function introGo(){dlg.close();search();}
