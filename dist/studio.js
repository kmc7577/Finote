
'use strict';
const fv=(n,d=2)=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:d});
const ratio=n=>`${fv(n,4)}배`;
const sectorLink='https://pages.stern.nyu.edu/adamodar/New_Home_Page/datafile/';
function assumption(c){
 if(!scenarios[c.id]){
 const owned=savedRef(c),base={...newEstimate(c),...(owned?{own:owned,sector:'own'}:{})};
 scenarios[c.id]=c.quick?base:restoreScenario(base,state.scenarios?.[c.id]);
 }
 return scenarios[c.id]
}
// Review P0-2 · assumptions survive a reload. Stored values are checked field by field before use.
const keepFields=['mode','eps','g','sales','margin','direct','pe','quote','sector','example'];
function restoreScenario(base,x){
 if(!x||typeof x!=='object')return base;
 const s={...base};
 for(const k of ['eps','g','sales','margin','direct','pe','quote'])if(x[k]===''||Number.isFinite(x[k]))s[k]=x[k];
 if(['growth','sales','direct'].includes(x.mode))s.mode=x.mode;
 if(x.sector===''||referenceData.some(r=>r.key===x.sector)||x.sector==='own'&&s.own)s.sector=x.sector;
 if(typeof x.example==='boolean')s.example=x.example;
 return s;
}
let keptKey=null,saveOk=true,pending=null;
function keepScenarios(){
 const data={...(state.scenarios||{})};
 for(const [id,s] of Object.entries(scenarios))if(id!=='tmp'&&get(id))data[id]=Object.fromEntries(keepFields.map(k=>[k,s[k]]));
 const k=JSON.stringify(data);
 if(keptKey===null)keptKey=JSON.stringify(state.scenarios||{});
 if(k===keptKey&&saveOk)return;
 keptKey=k;state.scenarios=data;state.savedAt=Date.now();saveOk=quietSave();
}
const saveLabel=()=>!saveOk?'이 브라우저에 저장할 수 없어요 · 백업을 이용하세요':state.savedAt?`자동 저장 · ${new Date(state.savedAt).toLocaleTimeString('ko-KR',{hour:'numeric',minute:'2-digit'})}`:'바꾸면 자동 저장돼요';
const gapShort=d=>Math.abs(d)<.05?'같음':`${nf(Math.abs(d),1)}% ${d>0?'높음':'낮음'}`;
const modeLabels={growth:'EPS 성장률',sales:'매출·순이익률',direct:'예상 EPS'};
function fieldVal(s,id,label,unit,min,max,step,info='',ph=''){
 const v=s[id],lim=id==='pe'?500:id==='margin'?100:id==='g'||id==='sales'?5000:id==='quote'?1e10:1e9;
 return `<div class="vcontrol"><div class="row"><label for="val-${id}">${label}</label><div class="numbox"><input type="number" inputmode="${min<0?'text':'decimal'}" step="any" id="val-${id}" data-model="${id}" value="${esc(v)}" min="${min}" max="${lim}" placeholder="${ph}">${unit}</div></div>
 ${step?`<input aria-label="${label} 조절" type="range" min="${min}" max="${max}" step="${step}" value="${v===''?min:v}" data-range="${id}">`:''}
 ${info?`<div class="vhelp">${info}</div>`:''}</div>`;
}
function valuation(c){
 const s=assumption(c),r=c.rows.at(-1),ref=getRef(s),yr=r[0],isPersonal=ref?.key==='own',opts=referenceData.map(o=>[o.key,o.name]);
 if(s.own)opts.unshift(['own',s.own.name]);
 if(!ref)opts.unshift(['','업종 선택']);
 const examples=['EPS 20% 성장, PER 12배','업종 평균보다 20% 할인','매출 10% 성장, 순이익률 15%'];
 let modeInputs='';
 if(s.mode!=='direct')modeInputs=fieldVal(s,'eps',yr+'년 기본 EPS','원',.01,null,0,'','입력');
 if(s.mode==='direct'){
 modeInputs=fieldVal(s,'direct','예상 주당순이익','원',.01,null,0,'추정한 연간 주당순이익을 원 단위로 넣어 주세요.','직접 입력')
 }else if(s.mode==='growth'){
 modeInputs+=fieldVal(s,'g','EPS 성장률','%',-99,Math.max(100,Math.ceil(s.g/100)*100),1,'','0')
 }else{
 modeInputs+=fieldVal(s,'sales','매출 성장률','%',-99,Math.max(100,Math.ceil(s.sales/100)*100),1,`${yr}년 매출 ${krw(r[1])}`)+fieldVal(s,'margin','예상 순이익률','%',0,Math.min(100,Math.max(50,Math.ceil(s.margin/25)*25)),.1,`${yr}년 ${fv(netMargin(r))}%${ref?.net!=null?' · 미국 업종 '+fv(ref.net)+'%':''}`)
 }
 return `<div class="studio">${companyTitle(c,c.quick?button('savevalue','결과 보기','doc','primary'):button('savevalue','노트에 담기','pen','primary'))}
 <section class="promptbox"><form id="quickVal" class="quick"><span class="qicon">${icon('calc',23)}</span><input id="sentence" aria-label="한 줄로 가정 입력" placeholder="EPS가 20% 늘고 PER이 12배라면?" maxlength="125" autocomplete="off"><button class="btn primary" type="submit">계산하기</button></form>
 <div id="quickmsg" role="status"></div><div id="sentencecheck"></div>
 <div class="examples"><span>예시</span>${examples.filter((v,i)=>!c.quick||i!==2).map((v,i)=>`<button type="button" data-action="phrase" data-value="${v}" ${!ref&&i===1?'disabled':''}>${v}</button>`).join('')}<button class="how" data-action="how">${icon('info',16)}입력 방법</button></div></section>
 <div class="workspace">
 <section class="card assumptions">
 <div class="row"><h2>내 가정</h2><span id="savestate" class="savestate" role="status"></span><button data-action="resetmodel" class="link">${icon('restore',16)}초기화</button></div>
 <div class="seg modetabs">${Object.entries(modeLabels).filter(([id])=>!c.quick||id!=='sales').map(([m,title])=>`<button data-action="mode" data-value="${m}" aria-pressed="${s.mode===m}">${title}</button>`).join('')}</div>
 ${modeInputs}
 ${fieldVal(s,'pe','적용 PER','배',.01,Math.max(50,Math.ceil(Math.max(s.pe,ref?.pe||0)/25)*25),.01,'','입력')}
 <div id="pehelp" class="vhelp"></div>
 <div class="vref">
 <div class="row"><b>비교 기준</b><span class="vlinks"><button data-action="theory" class="link">${icon('calc',15)}이론 PER</button><button data-action="peers" class="link">${icon('pen',15)}직접 설정</button></span></div>
 <div class="refline">${dropdown('sector',opts,s.sector,'','비교 업종')}<strong>${ref?ratio(ref.pe):'–'}</strong></div>
 <div class="refmeta">${ref?`${esc(ref.date)} · ${isPersonal?(ref.count===1?'직접 입력':ref.count+'개사 중앙값')+(ref.excluded?` · 제외 ${ref.excluded}개`:'')+(ref.basis==='trailing'?' · 실적 PER':' · 선행 PER'):'미국 '+ref.count+'개사 표본 · 선행 PER'}`:'비교할 산업을 고르거나 국내 배수를 넣어 보세요.'}
 ${ref?`<button aria-label="업종 통계 설명" class="infolink" data-action="sourceinfo">${icon('info',16)}</button>`:''}</div>
 ${ref?`<div class="usebench">${[-20,0,20].map((v,i)=>`<button data-action="usebench" data-value="${v}" ${ref.pe*(1+v/100)>500?'disabled':''}>${['20% 할인',isPersonal?'기준 적용':'업종 평균 적용','20% 할증'][i]}</button>`).join('')}</div>`:''}${marketLine()}${sectorLine(c)}</div>
 ${fieldVal(s,'quote','비교 주가 (선택)','원',.01,null,0,'','직접 입력')}
 </section>
 <div class="vright">
 <section class="card valueview" id="modelresult" aria-live="polite"></section>
 <section class="card gridcard" id="gridcard"></section>
 </div>
 </div>
 <section class="card methods" id="methods"></section>
 <div class="phonevalue" aria-hidden="true"></div>
 <section class="card vsources"><details><summary>계산 방법과 자료 출처</summary>
 <p>가정 주가는 1년치 예상 EPS에 적용 PER을 곱한 금액이에요. 현재 주가나 목표주가를 제공하지 않아요. 주가는 마지막 단계에서 원 단위로 반올림해요.</p>
 <p>EPS 성장률 방식은 ${yr}년 기본 EPS에 (1 + 성장률)을 곱해요. 매출 방식은 매출에 예상 순이익률을 곱하고, 순이익이 늘어난 비율만큼 EPS가 변한다고 가정해요. 보통주에 귀속되는 이익 비중과 가중평균 주식 수가 일정하다는 가정이에요.</p>
 <p>예상 EPS를 직접 입력하면 그 값을 그대로 사용해요. 비교 주가를 넣으면 가정 주가와의 차이, 같은 PER에서 비교 주가에 해당하는 EPS도 계산해요. 적자 기업의 PER은 계산하지 않아요.</p>
 <p>미국 업종별 자료는 Aswath Damodaran이 2026년 1월 공개한 <a href="${sectorLink}pedata.html" target="_blank" rel="noopener noreferrer">업종별 선행 PER</a>과 <a href="${sectorLink}margin.html" target="_blank" rel="noopener noreferrer">순이익률</a>을 사용했어요. 국가, 사업 구성과 추정 기간이 다를 수 있어요. 직접 설정할 때는 같은 기간의 선행 PER을 사용하세요.</p>
 <p>문장 입력은 정해진 숫자 표현을 이 브라우저에서 인식해요. 입력하지 않은 항목은 직전 설정을 유지해요. 노트에 저장한 값은 이 브라우저에만 남아요.</p>
 ${c.quick?'<p>간편 계산의 기업명과 EPS는 직접 입력한 값이에요. 다른 화면으로 넘어가면 임시 계산은 종료돼요.</p>':sources(c)}</details></section></div>`;
}
function fastInfo(c,s,v){
 if(s.mode==='growth')return `기준 EPS ${fv(s.eps)}원 · 성장률 ${signed(s.g,2)}`;
 if(s.mode==='sales')return `매출 성장률 ${signed(s.sales,2)} · 순이익률 ${fv(s.margin,4)}% · 예상 매출 ${krw(v.rev)} · 순이익 ${krw(v.net)}`;
 return `예상 EPS ${fv(s.direct)}원 직접 입력`
}
function kosisValue(c,s){
 if(c.demo||c.quick||typeof FinoteMultiples==='undefined'||typeof industryMultipleFor!=='function')return null;
 const t=traits(c);
 // A separate common-earnings path is available in the Samsung simplified research flow.
 if(t.fin||t.cyc||t.loss)return null;
 const p=projection(c,{...s,pe:1,example:false});
 return FinoteMultiples.value(p.projected,industryMultipleFor(c,'PER'));
}
function kosisValueCard(c,s){
 const market=kosisValue(c,s);
 if(!market)return '';
 return `<p class="vhelp" id="kosis-value"><b>KOSIS 업종 PER 참고 · ${nf(market.won)}원</b><br>
  예상 EPS ${fv(market.metric)}원 × ${fv(market.multiple,4)}배 · ${esc(market.market)} ${esc(market.sector)} · ${prdText(market.period)}
  <a href="${esc(market.url)}" target="_blank" rel="noopener noreferrer">KOSIS 원표</a><br>
  ${esc(market.source)}. 시장 참고 자료를 적용한 추정치로 실제 주가는 아니에요.</p>`;
}
function valuationNote(c,s,v){
 const ref=getRef(s),yr=c.rows.at(-1)[0]+1,market=kosisValue(c,s);
 return [`${yr}년 가정 · ${fastInfo(c,s,v)}`,`예상 EPS ${fv(v.projected)}원 × ${ratio(s.pe)}${s.example?' (예시)':''} = ${nf(v.p)}원`,ref?`${ref.name} ${ratio(ref.pe)} 적용 시 ${nf(v.refPrice)}원 (${ref.date}${ref.key==='own'?`, 직접 설정 ${ref.values.join(' / ')}배`:', NYU Stern 선행 PER'})`:'',market?`KOSIS ${market.market} ${market.sector} ${prdText(market.period)} · 예상 EPS ${fv(market.metric)}원 × ${fv(market.multiple,4)}배 = ${nf(market.won)}원 · ${market.url}`:'',v.delta!=null?`가정 주가가 비교 주가 ${fv(s.quote)}원보다 ${gapShort(v.delta)}`:''].filter(Boolean).join('\n');
}
function updateModel(){
 const c=active(),s=assumption(c),yr=c.rows.at(-1)[0]+1,v=projection(c,s),ref=getRef(s),el=$('#modelresult'),grid=$('#gridcard');
 $('[data-action="savevalue"]').disabled=!!v.error;
 keepScenarios();$('#savestate').textContent=saveLabel();
 $('#pehelp').innerHTML=[s.example?'15배는 계산 예시예요.':'',ref&&s.pe>0?`${ref.key==='own'?'직접 설정값':'미국 업종 PER'} 대비 ${signed(growth(s.pe,ref.pe))}`:'',ref?.basis==='trailing'?'<span class="warntext">직접 설정한 PER이 실적 기준이에요. 예상 EPS에는 선행 PER을 짝지어야 기준 차이만으로 값이 높아지지 않아요.</span>':''].filter(Boolean).join(' ');
 $('#methods').innerHTML=methodCard(c,s,v);
 for(const slider of $$('[data-range]')){
 const min=+slider.min,max=+slider.max;slider.style.setProperty('--filled',((slider.value-min)/(max-min)*100)+'%');
 }
 $('.phonevalue').innerHTML=`<span>${yr}년 가정 주가</span><b>${v.error?'–':nf(v.p)+'원'}</b>`;
 if(v.error){
 el.innerHTML=`<h2>${yr}년 가정 주가</h2><strong class="bigvalue">–</strong><p class="caption">${v.error}</p>${kosisValueCard(c,s)}`;grid.hidden=true;return
 }
 const rows=[['내 가정',s.pe,v.p,'blue'],...(ref?[[ref.name,ref.pe,v.refPrice,'green']]:[])],top=Math.max(...rows.map(r=>r[2]));
 grid.hidden=false;
 el.innerHTML=`<div class="row restitle"><h2>${yr}년 가정 주가</h2><small>시뮬레이션</small></div>
 <strong class="bigvalue">${nf(v.p)}<small>원</small></strong>
 <div class="calcinfo">예상 EPS <b>${fv(v.projected)}원</b> <span>×</span> PER <b>${ratio(s.pe)}</b></div>
 ${s.mode==='sales'?`<div class="vhelp">예상 매출 ${krw(v.rev)} · 순이익 ${krw(v.net)}</div>`:''}
 ${kosisValueCard(c,s)}${ref?`<div class="pairbars">${rows.map(([name,p,n,color])=>`<div><div class="row"><span>${esc(name)} <em>${ratio(p)}</em></span><b>${nf(n)}원</b></div><div class="scale"><div style="width:${n/top*100}%;background:var(--${color})"></div></div></div>`).join('')}</div>`:'<p class="caption">업종을 선택하면 같은 EPS로 비교할 수 있어요.</p>'}
 ${v.delta!==null?`<div class="quoteLine"><span>비교 주가 ${fv(s.quote)}원과 비교</span><b>${gapShort(v.delta)}</b></div><div class="vhelp">가정 주가가 비교 주가보다 ${gapShort(v.delta).replace('같음','같아요').replace('높음','높아요').replace('낮음','낮아요')}. 같은 PER에서 ${fv(s.quote)}원에 해당하는 EPS는 ${fv(v.req)}원이에요.</div>`:ref?`<p class="barhint">${ref.key==='own'?'입력한 비교 기준':'미국 업종의 선행 PER'}을 같은 예상 EPS에 적용한 값이에요.</p>`:''}`;
 const pes=[s.pe*.8,s.pe,s.pe*1.2],epses=[v.projected*.9,v.projected,v.projected*1.1];
 grid.innerHTML=`<div class="row"><h2>가정별 주가</h2><small>단위 원</small></div>
 <div class="scrolltable"><table class="sensitivity"><thead><tr><th>예상 EPS</th>${pes.map(pe=>`<th>${fv(pe,4)}배</th>`).join('')}</tr></thead><tbody>${epses.map((eps,i)=>`<tr><th>${fv(eps,1)}</th>${pes.map((pe,j)=>`<td ${i===1&&j===1?'class="selected"':''}>${nf(price(eps,0,pe))}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="vhelp">내 가정에서 EPS를 ±10%, PER을 ±20% 바꾼 결과예요.</p>`;
}
function openPeers(c,s){
 const x=s.own;
 popup('내 비교 기준',`<form id="peers"><p class="caption">국내 업종 평균을 알고 있다면 한 값만 넣어도 돼요. 비교기업을 고른 경우 같은 시점의 선행 PER을 여러 개 입력하세요.</p>
 ${field('업종 또는 비교군','group',x?.name||c.industry,'예) 국내 메모리 반도체','required maxlength="35"')}
 ${field('자료 기준일 (선택)','date',x?.date==='기준일 미입력'?'':x?.date,'','type="date"')}
 <label class="field">PER 기준<select name="basis" class="plainselect"><option value="forward" ${x?.basis!=='trailing'?'selected':''}>선행 PER · 다음 해 예상 이익 기준</option><option value="trailing" ${x?.basis==='trailing'?'selected':''}>실적 PER · 지난 해 이익 기준</option></select></label>
 <label class="field">PER (배)<textarea name="multiples" required rows="2" placeholder="예) 10, 12, 14, -5" maxlength="600">${esc(x?.raw??x?.values.join(', '))}</textarea></label>
 <div id="peerresult"></div><p class="caption">여러 값은 중앙값을 기본으로 써요. 적자 기업은 음수로 넣으면 제외하고 제외 수를 보여줘요. 평균과 조화평균은 참고로만 보여줘요. 선택한 비교기업의 값은 산업 전체와 다를 수 있어요.</p>
 <div class="submitrow">${button('close','취소')}<button class="btn primary">비교 기준으로 설정</button></div></form>`);
 const form=$('#peers'),review=()=>{
 try{let d=new FormData(form);const val=makeReference(d.get('group'),d.get('multiples'),d.get('date'),d.get('basis'));
 $('#peerresult').textContent=`${val.count===1?'입력한 기준':val.count+'개사 중앙값'} · ${ratio(val.pe)}${val.excluded?` · 제외 ${val.excluded}개`:''}${val.count>1?` (평균 ${ratio(val.mean)} · 조화평균 ${ratio(val.harmonic)})`:''}`;return val
 }catch(e){$('#peerresult').textContent=form.elements.multiples.value?e.message:'양수인 PER을 입력하세요.';return null}
 };
 form.oninput=review;review();form.onsubmit=e=>{e.preventDefault();const val=review();if(!val)return;s.sector='own';s.own=val;if(!c.quick){state.benchmarks={...state.benchmarks,[c.id]:val};save()}dlg.close();render();toast('비교 기준을 바꿨어요. 내 가정에 쓰려면 기준 적용을 눌러 주세요.')}
}
function benchmarkInfo(s){
 const ref=getRef(s);if(!ref)return;
 popup(ref.name,`<div class="math"><b>${ref.key==='own'?'직접 설정한 PER':'업종 선행 PER'} ${ratio(ref.pe)}</b>${ref.net==null?'':`<p>업종 순이익률 ${fv(ref.net)}%</p>`}</div>
 ${ref.key==='own'?`<p>${esc(ref.date)} · ${ref.count===1?'입력한 배수':ref.count+'개 비교기업의 중앙값'}${ref.excluded?` · 제외 ${ref.excluded}개(적자·산출 불가)`:''} · ${ref.basis==='trailing'?'실적 PER':'선행 PER'}</p><p>${ref.values.map(ratio).join(' / ')}</p>${ref.count>1?`<p>참고 · 평균 ${ratio(ref.mean)} · 조화평균 ${ratio(ref.harmonic)}</p>`:''}`:`<p>2026년 1월 기준 미국 ${ref.industry} 업종이에요. 업종 표본은 ${ref.count}개사이며 선행 PER을 계산할 수 있는 회사 수는 다를 수 있어요.</p>
 <p>국가, 경기와 사업 구성이 다른 기업을 비교할 때는 배수를 직접 조정하세요. 삼성전자는 반도체 외에도 가전과 스마트폰 실적이 포함돼요.</p>
 <p>NYU Stern · Aswath Damodaran</p><div class="source"><a href="${sectorLink}pedata.html" target="_blank" rel="noopener noreferrer">선행 PER 원자료</a><a href="${sectorLink}margin.html" target="_blank" rel="noopener noreferrer">순이익률 원자료</a></div>`}`);
}
function applySentence(phrase){
 const input=$('#sentence');input.value=phrase;
 const current=active();
 let text=phrase.trim();
 const names=(current.quick?[current,...list()]:list()).flatMap(c=>[c.name,c.code,...({ss:['삼전','삼성 전자'],nv:['네이버'],sk:['하이닉스','SK 하이닉스']}[c.id]||[])].filter(Boolean).map(name=>({name,c}))).sort((a,b)=>b.name.length-a.name.length);
 const hit=names.find(x=>text.toLowerCase().startsWith(x.name.toLowerCase()));
 const c=hit?.c||current;if(hit)text=text.slice(hit.name.length).replace(/^(을|를|은|는|이|가|의|에|:)\s*/,'');
 try{
  if(!hit&&!/^(?:예상|내년|다음|지금|가정|내 |현재|비교|기준|현주가|매출|주당|eps|per|멀티플|순익|순이익|이익|영업|세전|순마진|피이알|피어|업종|산업|\d)/i.test(text))throw Error('먼저 등록된 기업을 선택해 주세요. 현재 선택한 기업은 '+c.name+'입니다.');
  const {s,items}=readSentence(text,assumption(c)),cal=projection(c,s);if(cal.error)throw Error(cal.error);
  const before=projection(c,assumption(c));pending={c,s,phrase};
  $('#quickmsg').textContent='';$('#quickmsg').classList.remove('warn');
  $('#sentencecheck').innerHTML=`<div class="checkcard"><b>이렇게 읽었어요. 맞으면 적용을 눌러 주세요.</b>
  <div class="chips">${c.id!==current.id?`<span>기업<b>${esc(c.name)}</b></span>`:''}<span>계산 방식<b>${modeLabels[s.mode]}</b></span>${items.map(readChip).join('')}</div>
  <p>적용하면 가정 주가 ${before.error||c.id!==current.id?'':nf(before.p)+'원 → '}<b>${nf(cal.p)}원</b></p>
  <div class="submitrow">${button('cancelsentence','취소')}${button('applysentence','적용','check','primary')}</div></div>`;
 }catch(e){pending=null;$('#sentencecheck').innerHTML='';$('#quickmsg').textContent=e.message;$('#quickmsg').classList.add('warn')}
}
const readNames={g:'EPS 성장률',sales:'매출 성장률',margin:'순이익률',direct:'예상 EPS',quote:'비교 주가',pe:'적용 PER'};
function readChip({k,v,raw}){
 const val=k==='pe'?ratio(v):k==='direct'||k==='quote'?fv(v)+'원':k==='margin'?fv(v,4)+'%':signed(v,2);
 const unit=(raw.match(/(\d+(?:\.\d+)?)(천원|만원)/)||[])[0],dir=v<0&&(raw.match(/하락|감소|하향|줄면|줄어|내리면|줄고|떨어|줄었|축소|둔화|후퇴/)||[])[0];
 return `<span>${readNames[k]}<b>${val}</b>${unit?`<small>${esc(unit)} → ${fv(v)}원</small>`:''}${dir?`<small>‘${esc(dir)}’를 감소로 읽음</small>`:''}</span>`;
}
// Review P1-5 · R4 P03 · methods for this company, computed where the data allows.
function methodCard(c,s,v){
 const rec=recommend(c,s),t=rec.traits,n=normalizedEps(c,s.mode==='direct'?c.eps:s.eps);
 const tags=[t.fin&&'금융업',t.cyc&&'경기민감',t.cyc&&t.swing>=15&&`영업이익률 변동 폭 ${fv(t.swing,1)}%p`,t.loss&&'최근 연도 순손실',t.pastLoss&&'과거 손실 연도 있음',t.steady&&'이익이 꾸준한 흑자'].filter(Boolean);
 const value=m=>{
  if(m.skip)return `<span class="need">${m.skip}</span>`;
  if(m.need)return `<span class="need">필요한 자료 · ${m.need}</span>`;
  if(m.name==='PER')return v.error?'<span class="need">지금 가정으로는 계산할 수 없어요</span>':`<b>${nf(v.p)}원</b>지금 내 가정`;
  if(m.name==='정상화 이익 PER')return n&&s.pe>0?`<b>${nf(price(n.eps,0,s.pe))}원</b>${n.from}~${n.to}년 평균 순이익 기준 EPS ${fv(n.eps,0)}원 × ${ratio(s.pe)} · 주식 수 일정 가정`:'<span class="need">평균 순이익이 0 이하라 계산하지 않아요</span>';
  if(m.name==='PEG')return `<b>${fv(s.pe/s.g,2)}</b>PER ${ratio(s.pe)} ÷ EPS 성장률 ${fv(s.g,2)}`;
  if(m.name==='흑자전환 가정 PER')return s.mode==='direct'&&!v.error?`<b>${nf(v.p)}원</b>예상 EPS 직접 입력 기준`:'<span class="need">예상 EPS 탭에서 흑자전환 EPS를 직접 입력하세요</span>';
  return '';
 };
 const col=(title,items,cls)=>`<div class="mcol ${cls}"><h3>${title}</h3>${items.length?items.map(m=>`<div class="method"><b>${m.name}</b><p>${m.why}</p><div class="mval">${value(m)}</div></div>`).join(''):'<p class="caption">해당 없음</p>'}</div>`;
 return `<div class="row"><h2>평가법 추천</h2><small>기업 특성 기준</small></div>
 ${tags.length?`<div class="mtags">${tags.map(x=>`<span>${x}</span>`).join('')}</div>`:''}${rec.note?`<p class="caption">${rec.note}</p>`:''}
 <div class="mgrid">${col('먼저 볼 방법',rec.first,'first')}${col('교차검증할 방법',rec.cross,'cross')}${col('지금 쓰기 어려운 방법',rec.hard,'hard')}</div>
 <p class="caption">기업 특성은 금융업 → 경기민감 → 적자 → 기타 순서로 판정해요. 추천은 분석 방법을 고른 결과이며 가격 예측의 정확도를 뜻하지 않아요. 여러 결과를 평균해 결론으로 삼지 않아요.</p>`;
}
// Theoretical PER (review guidance): a baseline when market multiples are missing.
function theoryPopup(c,s){
 popup('이론 PER 계산',`<form id="theory"><p class="caption">시장 배수가 없거나 비교기업이 적을 때 기준선으로 써요. 회사가 자본으로 버는 수익률(ROE), 기대 성장률(g), 내가 요구하는 수익률(r)로 계산해요.</p>
 <div class="quickFields three">${field('ROE (%)','roe','10','','inputmode="decimal"')}${field('요구수익률 r (%)','r','9','','inputmode="decimal"')}${field('성장률 g (%)','g','3','','inputmode="decimal"')}</div>
 <p class="caption">예시 값이에요. r은 무위험이자율 + 베타 × 주식위험프리미엄으로 정해요.</p>${typeof rateRef==='function'?rateRef():''}${industryRoe(c)}
 <div id="theoryout" class="math" role="status"></div>
 <div class="submitrow">${button('close','닫기')}<button class="btn primary" id="usetheory">적용 PER로 쓰기</button></div></form>`);
 const form=$('#theory');let res=null;
 const calc=()=>{
  const d=new FormData(form),roe=parseNum(d.get('roe')),r=parseNum(d.get('r'));res=justified(roe,r,parseNum(d.get('g')));
  const out=$('#theoryout');$('#usetheory').disabled=!!res.error;
  if(res.error){out.innerHTML=`<p>${res.error}</p>`;return}
  out.innerHTML=`<b>이론 PER ${ratio(res.pe)} · 이론 PBR ${ratio(res.pbr)}</b><p>배당성향 = 1 − g ÷ ROE = ${fv(res.payout,2)}%</p><p>선행 PER = 배당성향 ÷ (r − g) · PBR = (ROE − g) ÷ (r − g)</p>${res.narrow?`<p class="warntext">r과 g의 차이가 2%p보다 작아 값이 크게 흔들려요. 성장률이 0.5%p만 달라도 PER이 ${res.low?ratio(res.low):'계산 불가'}에서 ${res.high?ratio(res.high):'계산 불가'} 사이로 바뀌어요.</p>`:''}${roe<r?'<p>ROE가 요구수익률보다 낮아 이론 PBR이 1배 미만이에요. 자본비용을 못 버는 회사는 장부가치보다 낮게 거래될 수 있어요.</p>':''}<p class="caption">시장 배수와 다르면 어느 쪽이 맞다고 판정하지 않아요. 차이를 만드는 가정을 확인하세요.</p>`;
 };
 form.oninput=calc;calc();
 form.onsubmit=e=>{e.preventDefault();if(!res||res.error)return;s.pe=res.pe;s.example=false;dlg.close();render();toast(`이론 PER ${ratio(res.pe)}를 적용했어요.`)};
}
function studioAction(action,c,value){
 const s=assumption(c);
 switch(action){
 case 'mode':s.mode=value;render();break;
 case 'usebench':s.pe=roundTo(getRef(s).pe*(1+Number(value)/100),4);s.example=false;render();break;
 case 'peers':openPeers(c,s);break;
 case 'phrase':applySentence(value);break;
 case 'sourceinfo':benchmarkInfo(s);break;
 case 'theory':theoryPopup(c,s);break;
 case 'applysentence':{if(!pending)break;const {c:pc,s:ps,phrase}=pending,cur=active();pending=null;
  scenarios[pc.id]=ps;if(pc.id!==cur.id){fastCo=null;state.current=pc.id;year=null;cmpYear=null;save()}
  render();$('#sentence').value=phrase;$('#quickmsg').textContent=`적용했어요 · ${pc.name} · ${fastInfo(pc,ps,projection(pc,ps))} · PER ${ratio(ps.pe)}`;break}
 case 'cancelsentence':pending=null;$('#sentencecheck').innerHTML='';$('#quickmsg').classList.remove('warn');$('#quickmsg').textContent='취소했어요. 가정은 그대로예요.';break;
 case 'how':popup('한 줄로 계산하기',`<p>선택한 기업의 가정을 한 줄로 바꿀 수 있어요. 등록된 기업명을 맨 앞에 쓰면 그 기업으로 바뀌어요.</p><div class="math"><b>EPS 성장률로 계산</b><p>삼성전자 EPS 20% 성장, PER 12배</p><b>매출로 계산</b><p>매출 15% 증가, 순이익률 10%, PER 20배</p><b>예상 EPS로 계산</b><p>예상 EPS 8,000원, 비교 주가 100,000원</p><b>배수 변경</b><p>업종 평균보다 20% 할인</p></div><p>읽은 내용을 먼저 보여주고, 적용을 눌러야 가정이 바뀌어요. 나머지 값은 유지해요. 플러스·마이너스 기호로 증감을 표시할 수 있어요. ‘8천원’, ‘1.2만원’처럼 천원·만원 단위도 읽어요. 입력된 숫자와 단위를 읽는 기능이라 자유로운 대화나 자료 검색은 지원하지 않아요.</p>`);break;
 case 'resetmodel':scenarios[c.id]=newEstimate(c);scenarios[c.id].own=s.own;render();break;
 case 'savevalue':{const v=projection(c,s);if(v.error)break;
 if(c.quick){popup('간편 계산 결과',`<textarea rows="7" readonly>${esc(c.name+'\n'+valuationNote(c,s,v))}</textarea><p class="caption">다른 화면으로 이동하기 전에 결과를 복사하세요.</p>`);$('textarea',dlg).select()}
 else editNote(c,valuationNote(c,s,v));break}
 }
}


function quickCompany(){
 const last=new Date().getFullYear()-1;
 popup('새 기업 간편 계산',`<form id="quickCompany"><p class="caption">기업명과 기준 EPS만으로 계산해 보세요. 정식 등록 없이 이 화면에서만 사용할 수 있어요.</p>
 ${field('기업명','name','','예) 한국제약','required maxlength="35"')}
 <div class="quickFields">${field('기준 연도','yr',last,'','inputmode="numeric" required')}${field('기본 EPS (원)','eps','','예) 5,000','inputmode="decimal" required')}</div>
 <label class="field">비교할 업종 ${dropdown('qsec',[['','나중에 설정'],...referenceData.map(r=>[r.key,r.name])],'','','간편 계산 업종')}</label>
 <p class="error" role="alert"></p>
 <div class="submitrow">${button('register','재무제표로 등록','','soft')}<button class="btn primary">간편 계산</button></div></form>`);
 const form=$('#quickCompany');
 form.onsubmit=e=>{e.preventDefault();
 const data=new FormData(form),name=data.get('name').trim(),yr=+data.get('yr'),eps=parseNum(data.get('eps'));
 if(!name||!Number.isInteger(yr)||yr<1900||yr>2100||!allowed(eps,.01,1e9)){
  $('.error',form).textContent='기업명과 연도, 양수인 EPS(최대 10억 원)를 입력하세요.';return
 }
 const sec=$('#qsec').value;fastCo={id:'tmp',custom:true,quick:true,rows:[[yr]],name,industry:'간편 계산',code:'',eps};
 scenarios.tmp={...newEstimate(fastCo),sector:sec};navigate(2)
 }
}
function savedRef(c){
 const d=state.benchmarks?.[c.id];
 if(!d||c.quick||typeof d.name!=='string'||typeof d.date!=='string'||!Array.isArray(d.values))return null;
 try{return makeReference(d.name,typeof d.raw==='string'?d.raw:d.values.join(','),d.date,d.basis)}catch{return null}
}

