// Classic worker. No DOM, network requests for projections, or access to localStorage.
let session, data, baseline;
self.onmessage = ({data: request}) => {
  const {input, answers, method, id, sensitivity} = request;
  try {
    if (input) {
      const row = pubCompanies().find(c => c.code === input.code);
      const company = companies.find(c => c.code === input.code && !c.demo) || row;
      if (!row || row.dart.rcept !== input.receipt || company.name !== input.name)
        throw Error("기업과 공시 정보를 확인해 주세요.");
      data = input;
      session = NaruQ28.open(company, data);
      baseline = session.project();
    }
    if (sensitivity) {
      // 상세 PDF의 표: 질문 하나의 답만 다섯 보기로 바꿔 본 한 주의 가치
      const rows = data.questions.filter(q => q.active).map(q => ({id:q.id,
        values:[0,1,2,3,4].map(i => {
          const step = session.project({...answers,[q.id]:i});
          return step.projection ? session.evaluate(step, method).value ?? null : null;
        })}));
      self.postMessage({id, sensitivity:rows});
      return;
    }
    const result = session.project(answers);
    if (!result.projection) throw Error(result.reason);
    const methods = session.methods(result);
    const usable = m => m.ready && m.unit === "원" && !m.referenceOnly &&
      ["추천", "사용 가능"].includes(m.state);
    const chosen = methods.find(m => m.id === method && usable(m)) ||
      methods.find(m => m.state === "추천" && usable(m));
    if (!chosen) throw Error("이 답변으로 계산 가능한 추천 방법이 없어요.");
    const report = session.report(result, chosen.id);
    const effects = data.questions.filter(q => q.active).map(q => session.effect(result,q.id,chosen.id));
    // 질문을 순서대로 하나씩 더했을 때의 중간 결과. 화면의 항로 그림에만 쓴다.
    const active = data.questions.filter(q => q.active), prefix = {};
    const path = active.map(q => {
      if (answers && answers[q.id] !== undefined) prefix[q.id] = answers[q.id];
      const step = session.project(prefix);
      return {op: step.opWon, value: session.evaluate(step, chosen.id).value};
    });
    self.postMessage({id, report, effects, path, methods:methods.map(m=>({...m, usable:usable(m)})),
      base:session.report(baseline,chosen.id)});
  } catch (e) {
    self.postMessage({id, error:e.message});
  }
};
