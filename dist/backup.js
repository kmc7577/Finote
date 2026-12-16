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
    if (!map('questions', (d) => FinoteQuestions.valid(d))) return false;
    return fields(v, ['savedAt'], Number.isFinite)
      && fields(v, ['ind'], x => record(x) && Object.entries(x).every(([id, code]) => ids.has(id) && string(code)))
      && fields(v, ['recent'], x => Array.isArray(x) && x.every(id => ids.has(id)));
  }
  function decode(text) {
    const v = JSON.parse(text);
    const supported = (v?.version===4 && record(v.samsung)) || [1, 2].includes(v?.version) || (v?.version === 3 && record(v.questions));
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
      ind: v.ind || {}, recent: v.recent || [],
      benchmarks,
      reports,
      scenarios,
      ...(savedAt === undefined ? {} : { savedAt }),
    };
  }
  const encode = (v) => JSON.stringify({ ...v, version: v.samsung ? 4 : Object.keys(v.questions || {}).length ? 3 : 2 });
  return { validate, decode, encode };
})();
