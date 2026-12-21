'use strict';
// Use schema 3 for question drafts so that older clients cannot silently drop them.
const webBackup = (() => {
  const record = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const string = (x) => typeof x === 'string';
  const fields = (o, names, check) => names.every((k) => !(k in o) || check(o[k]));
  const catalog = () => companies.concat(typeof pubCompanies === 'function' ? pubCompanies() : []);
  function validate(v) {
    if (!record(v) || !Array.isArray(v.custom) || !record(v.notes)) return false;
    const ids = new Set(catalog().map((c) => c.id));
    for (const c of v.custom) {
      if (
        !record(c) ||
        !string(c.id) ||
        !/^u[A-Za-z0-9-]+$/.test(c.id) ||
        ids.has(c.id) ||
        !string(c.name) ||
        !c.name.trim() ||
        !string(c.code) ||
        !string(c.industry) ||
        !(c.eps === null || Number.isFinite(c.eps)) ||
        !validateRows(c.rows)
      )
        return false;
      ids.add(c.id);
    }
    const map = (key, check) =>
      !(key in v) ||
      (record(v[key]) &&
        Object.entries(v[key]).every(([id, x]) => ids.has(id) && record(x) && check(x)));
    if (
      !map(
        'notes',
        (n) =>
          ['idea', 'risk', 'todo', 'assumption', 'date'].every((k) => string(n[k])) &&
          fields(n, ['year'], Number.isInteger),
      )
    )
      return false;
    if (
      !map(
        'reports',
        (r) =>
          fields(
            r,
            ['focus', 'question', 'hypothesis', 'changeMind', 'counter', 'stamp', 'stampText'],
            string,
          ) &&
          fields(r, ['savedAt'], Number.isFinite) &&
          fields(r, ['todo'], (a) => Array.isArray(a) && a.length <= 30 && a.every(string)),
      )
    )
      return false;
    if (
      !map(
        'scenarios',
        (s) =>
          ['direct', 'sales', 'growth'].includes(s.mode) &&
          fields(
            s,
            ['eps', 'g', 'sales', 'margin', 'direct', 'pe', 'quote'],
            (n) => n === '' || Number.isFinite(n),
          ) &&
          fields(s, ['sector'], string) &&
          fields(s, ['example'], (b) => typeof b === 'boolean'),
      )
    )
      return false;
    if (
      !map('benchmarks', (b) => {
        if (
          !string(b.name) ||
          !string(b.date) ||
          !Array.isArray(b.values) ||
          !b.values.every(Number.isFinite)
        )
          return false;
        try {
          makeReference(b.name, b.raw ?? b.values.join(','), b.date, b.basis);
          return true;
        } catch {
          return false;
        }
      })
    )
      return false;
    if ('samsung' in v && !SamsungSimple.validStore(v.samsung)) return false;
    if (!map('business', d=>Number.isInteger(d.at)&&d.at>=0&&d.at<=10&&(d.method==null||['PER','PBR'].includes(d.method))&&
      (!('change' in d)||string(d.change)&&d.change.length<=160)&&record(d.answers)&&
      Object.entries(d.answers).every(([k,v])=>/^(V[12]|[0-9]-[A-Za-z0-9-]{1,16})$/.test(k)&&[-2,-1,0,1,2,'unknown','skip'].includes(v))))return false;
    if (!map('questions', (d) => FinoteQuestions.valid(d))) return false;
    if ('visualReports' in v&&(!Array.isArray(v.visualReports)||v.visualReports.length>80||!v.visualReports.every(x=>
       /^vr-[a-z0-9-]{6,90}$/.test(x?.id??'')&&Number.isSafeInteger(x?.time)&&x.time>0&&typeof x?.companyId==='string'&&x.companyId.length<75&&
       record(x.model)&&['company','date','method','headline'].every(k=>typeof x.model[k]==='string'&&x.model[k].length<=300)&&
       Array.isArray(x.model.sections)&&x.model.sections.length<=30&&x.model.sections.every(s=>typeof s.title==='string'&&s.title.length<=300&&
        Array.isArray(s.rows)&&s.rows.length<=120&&s.rows.every(r=>typeof r==='string'?r.length<=2000:record(r)&&typeof r.text==='string'&&r.text.length<=2000&&
        (r.url===null||typeof r.url==='string'&&/^https:\/\//.test(r.url)&&r.url.length<=1500))))))return false;
    if ('questionHistory' in v&&(!record(v.questionHistory)||!Object.entries(v.questionHistory).every(([id,items])=>
      ids.has(id)&&Array.isArray(items)&&new Set(items.map(x=>x?.id)).size===items.length&&
      items.every(x=>typeof FinoteScenarioBook!=='undefined'&&FinoteScenarioBook.valid(FinoteQuestions,x)))))return false;
    return fields(v, ['savedAt'], Number.isFinite)
      && fields(v, ['ind'], x => record(x) && Object.entries(x).every(([id, code]) => ids.has(id) && string(code)))
      && fields(v, ['recent'], x => Array.isArray(x) && x.every(id => ids.has(id)));
  }
  function decode(text) {
    const v = JSON.parse(text);
    const supported = (v?.version===5&&record(v.questionHistory)) || (v?.version===4 && record(v.samsung)) || [1, 2].includes(v?.version) || (v?.version === 3 && record(v.questions));
    if (!supported || !validate(v))
      throw Error('백업 형식 또는 값을 확인해 주세요.');
    const { custom, notes, benchmarks = {}, reports = {}, scenarios = {}, savedAt } = v;
    const current = catalog().concat(custom).some((c) => c.id === v.current) ? v.current : 'ss';
    return {
      custom,
      notes,
      current,
      ...(v.samsung ? { samsung:v.samsung } : {}),
      questions: v.questions || {},
      ...(v.business?{business:v.business}:{}),
      ...(v.questionHistory?{questionHistory:v.questionHistory}:{}),
      ...(v.visualReports?{visualReports:v.visualReports}:{}),
      ind: v.ind || {}, recent: v.recent || [],
      benchmarks,
      reports,
      scenarios,
      ...(savedAt === undefined ? {} : { savedAt }),
    };
  }
  const encode = (v) => JSON.stringify({ ...v, version: Object.keys(v.questionHistory||{}).length ? 5 : v.samsung ? 4 : Object.keys(v.questions || {}).length ? 3 : 2 });
  function mergeMissing(current,old) {
    if(!validate(current)||!validate(old))return null;
    const data=structuredClone(current), existing=new Map(data.custom.map(c=>[c.id,c]));
    const conflicts=new Set();
    let added=0;
    for(const c of old.custom){
      if(!existing.has(c.id)){data.custom.push(structuredClone(c));added++;}
      else if(JSON.stringify(c)!==JSON.stringify(existing.get(c.id)))conflicts.add(c.id);
    }
    for(const key of ['notes','reports','scenarios','benchmarks','questions','business','ind']){
      if(!old[key])continue;
      data[key]??={};
      for(const [id,record] of Object.entries(old[key])){
        if(conflicts.has(id)||Object.hasOwn(data[key],id))continue;
        data[key][id]=structuredClone(record);added++;
      }
    }
    for(const [id,items] of Object.entries(old.questionHistory||{})){
      if(conflicts.has(id))continue;
      const before=data.questionHistory?.[id]??[],ids=new Set(before.map(x=>x.id)),more=items.filter(x=>!ids.has(x.id));
      if(more.length){data.questionHistory??={};data.questionHistory[id]=[...before,...structuredClone(more)];added+=more.length;}
    }
    return validate(data)?{data,added,conflicts:Array.from(conflicts)}:null;
  }
  return { validate, decode, encode, mergeMissing };
})();
