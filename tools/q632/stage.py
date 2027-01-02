"""Read archived DART and monthly checkpoints. Build private, immutable review candidates."""
import argparse
import calendar
import collections
import contextlib
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/monthly"))
from dart_archive import RULES, encoded
from update import calculate
from recovery import require

REQUIRED = ("sales", "operating_income", "net_income")
OTHER = ("parent_net_income", "pretax_income", "operating_cash_flow")
FIELDS = REQUIRED + OTHER


def key(data):
    return hashlib.sha256(encoded(data)).hexdigest()


@contextlib.contextmanager
def snapshot(path):
    with contextlib.closing(sqlite3.connect(path.resolve(strict=True).as_uri() + "?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA query_only=1")
        db.execute("BEGIN")
        yield db


def last(ym):
    y, m = map(int, ym.split("-"))
    return dt.date(y, m, calendar.monthrange(y, m)[1])


def prior(day):
    return last(f"{day.year-1}-{day.month:02d}")


def filings(db, asof):
    # Filing date is not the first date the filing could be used.
    query = """SELECT * FROM filings WHERE filed_date < ? AND eligible_calendar_date <= ?
               ORDER BY filed_date,receipt"""
    recent = collections.defaultdict(dict)
    for row in db.execute(query, (asof, asof)):
        require(row['filed_date'] < row['eligible_calendar_date'], 'invalid availability')
        code, ym = row['code'], row['period_ym']
        require(last(ym) <= dt.date.fromisoformat(asof), 'future period')
        recent[code][ym] = dict(row)
    return recent


def block(db, row, scope, basis, start, end, role="current"):
    by_field = collections.defaultdict(set)
    sql = """SELECT field,amount,currency,period_start,period_end FROM facts WHERE receipt=?
             AND scope=? AND basis=? AND role=?"""
    for fact in db.execute(sql, (row['receipt'], scope, basis, role)):
        if fact['field'] not in FIELDS:
            continue
        if (fact['currency'], fact['period_start'], fact['period_end']) != ('KRW', str(start), str(end)):
            raise ValueError('기간 또는 통화 불일치 ' + row['receipt'] + ' ' + fact['field'])
        amount=fact['amount']
        require(isinstance(amount,int) or isinstance(amount,str) and amount.removeprefix('-').isdecimal(),
                '원 단위 정수 금액 미확인 '+row['receipt'])
        by_field[fact['field']].add(int(amount))
    if any(len(v) != 1 for v in by_field.values()):
        raise ValueError("동일 계정 금액 불일치 " + row['receipt'])
    return {field: next(iter(v)) for field,v in by_field.items()}


def candidate(db, history, scope):
    require(scope in ('CFS', 'OFS'), '연결 범위 미확인')
    require(bool(history), '신규 공시 없음')
    current = history[max(history)]
    end = last(current['period_ym'])
    annual = [ym for ym,r in history.items() if r['report_type']=='사업보고서']
    require(bool(annual), '직전 연간 보고서 미확인')
    fy = history[max(annual)]
    fy_end = last(fy['period_ym'])
    first = prior(fy_end)+dt.timedelta(days=1)
    total = block(db, fy, scope, "fiscal_year", first, fy_end)
    def require_core(row, values, label):
        missing = sorted(set(REQUIRED)-values.keys())
        require(not missing,f"{row['period_ym']} {label} {scope} {row['receipt']} {row['revision']} 누락 "+','.join(missing))
    require_core(fy,total,'연간')
    receipts = [fy]
    restated = []
    if current != fy:
        require((end.year-fy_end.year)*12+end.month-fy_end.month in (3,6,9), '결산기 변경 또는 직전 연간 자료 누락')
        then = prior(end)
        now = block(db, current, scope, "year_to_date", fy_end+dt.timedelta(days=1), end)
        require_core(current,now,'누적')
        other = block(db, current, scope, "year_to_date", first, then, "comparative")
        earlier = history.get(then.isoformat()[:7])
        receipts.append(current)
        old = {}
        if earlier:
            old = block(db, earlier, scope, "year_to_date", first, then)
            receipts.append(earlier)
        restated = sorted(k for k in old.keys() & other.keys() if old[k]!=other[k])
        # Use the comparative as published with the current filing, never substitute
        # zero for missing facts. A conflicting restatement requires a fresh FY bridge.
        comparison = {**old, **other}
        require_core(current,comparison,'전년 동기')
        total = {f: total[f]-comparison[f]+now[f]
                 for f in FIELDS if f in total and f in now and f in comparison}
    require(total['sales']>0, '매출 분모 미확인')
    return dict(end=str(end), scope=scope, won=total,
                sources=[{k:r[k] for k in ('period_ym','receipt','filed_date','eligible_calendar_date','revision')} for r in receipts],
                restated=restated)


def monthly(db, asof):
    s = json.loads(db.execute("SELECT content FROM current_state WHERE id=1").fetchone()[0])
    b, = db.execute("SELECT content FROM bundles WHERE version=?", (s['version'],)).fetchone()
    bundle = json.loads(b)
    require(bundle.pop('version')==s['version']==key(bundle), 'monthly digest')
    require(bundle['rules']==RULES and bundle['schema']==1, 'monthly rules')
    dates=s['calendar']
    require(dates==sorted(set(dates)) and 0<len(dates)<=60, '월말 순서')
    require(bundle['basisMonth']==dates[-1][:6] and dates[-1]<=s['processedThrough']<=asof.replace('-',''), '월말 기준일')
    require(bundle['members']=={c:g['peers'] for c,g in s['groups'].items()},'월말 비교 대상 불일치')
    result=calculate(s['groups'],s['series'],dates,s['groups'])
    require(result==bundle['groups']==s['results'], '월말 배수 재계산 불일치')
    return {**bundle, 'version':s['version'], 'through':s['processedThrough']}


def peer_status(code, profile, bundle):
    if bundle['basisMonth'] < profile['basisMonth']:
        return '과거 버전'
    if bundle['members'].get(code)!=profile['peers']:
        return '비교기업 변경 검토'
    old, new=profile['methods'], bundle['groups'][code]
    def comparable(methods):
        return {k:{f:v for f,v in row.items() if f!='warning'} for k,row in methods.items()}
    if comparable(old)!=comparable(new):
        return '비교 기간·배수 검토'
    return '설명 보존' if old!=new else '일치'


def inspect(db, company, history):
    end=company['engineEnd']
    base=dict(name=company['name'],code=company['code'],digest=company['inputDigest'],
              baseEnd=end,latest=max(history,default=None),scope=company['engineScope'])
    try:
        row=candidate(db, history, company['engineScope'])
    except (ValueError,TypeError) as exc:
        return {**base,'status':'자료 확인','reason':str(exc)}
    changed=[k for k,attr in [('sales','engineSalesWon'),('operating_income','engineOpWon')]
             if abs(row['won'][k]-company[attr])>0.5]
    if changed and row['end']==end:
        base['different']=changed
    if row['restated']:
        status='전기 비교액 변경'
    elif row['end']<end:
        status='과거 자료'
    elif row['end']>end:
        status='새 기간 후보'
    elif changed:
        status='기준 금액 대조'
    elif any(r['receipt'] not in company['engineReceipts'] and r['revision']!='initial' for r in row['sources']):
        status='정정 대조'
    else:
        status='기준 금액 일치'
    return {**base,'status':status,'financial':row}


def run(archive, checkpoint, engine, catalog, asof, previous=None):
    require(asof==dt.date.fromisoformat(asof).isoformat(), 'as-of')
    require(len(catalog)==200,'카탈로그 누락')
    with snapshot(checkpoint) as month:
        bundle=monthly(month,asof)
    require(set(bundle['groups'])==set(catalog), '월말 대상 불일치')
    rows={}
    with snapshot(archive) as db:
        eligible=filings(db,asof)
        for code,version in catalog.items():
            source=json.loads((engine/'studies'/f"{code}-{version['digest']}.json").read_bytes())
            require(source['code']==code and source['inputDigest']==version['digest'], '기준 버전')
            questions=[q for q in source['questions'] if q['active']]
            require(len(set(q['id'] for q in questions))==len(questions)==version['questions'],'문항 수')
            row=inspect(db,source,eligible.get(code,{}))
            row['multiples']=peer_status(code,source['peerProfile'],bundle)
            row['peerVersion']=key([bundle['members'][code],bundle['groups'][code]])
            row['review']=[]
            if row['status']!='기준 금액 일치':
                row['review']=['제품 매출·내부거래','비용률·주식 수','전망 기간·변화 폭','평가 입력·저장본']
            if row['multiples'] not in ('일치','설명 보존'):
                row['review'].append('기존 비교기업 예외·월말 범위')
            rows[code]=row
    payload=dict(schema=1, mode='review-only',asof=asof,month=bundle['basisMonth'],monthVersion=bundle['version'],
                 processedThrough=bundle['through'],companies=rows)
    result={**payload,'version':key(payload)}
    if previous is not None:
        require(previous['asof']<=asof and previous['mode']=='review-only' and
                previous['version']==key({k:v for k,v in previous.items() if k!='version'}),'이전 버전 검증 실패')
    changed=[c for c,r in rows.items() if not previous or previous['companies'].get(c)!=r]
    return result,changed


def persist(output,result):
    output=output.resolve()
    require(ROOT!=output and ROOT not in output.parents,'비공개 출력 폴더를 저장소 밖에 지정하세요.')
    output.mkdir(parents=True,exist_ok=True,mode=0o700)
    dest=output/(result['version']+'.json')
    with tempfile.NamedTemporaryFile(dir=output) as temp:
        temp.write(encoded(result));temp.flush();os.fsync(temp.fileno())
        try:
            os.link(temp.name,dest)
        except FileExistsError:
            pass
    require(dest.read_bytes()==encoded(result),'저장 결과 불일치')
    return dest


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for opt in ('archive','checkpoint','engine','output'):
        parser.add_argument('--'+opt,required=True,type=Path)
    parser.add_argument('--asof',required=True)
    parser.add_argument('--previous',type=Path)
    parser.add_argument('--watch-seconds',type=int,default=0)
    args=parser.parse_args()
    require(not args.watch_seconds or args.watch_seconds>=30,'minimum interval 30s')
    catalog=json.loads((ROOT/'landing/lib/active-catalog.json').read_bytes())
    last_run=json.loads(args.previous.read_bytes()) if args.previous else None
    latest=None
    while True:
        files=[p for f in (args.archive,args.checkpoint) for p in (f,Path(str(f)+'-wal')) if p.exists()]
        marker=[(p,p.stat().st_mtime_ns,p.stat().st_size) for p in files]
        if latest!=marker:
            result,changed=run(args.archive,args.checkpoint,args.engine,catalog,args.asof,last_run)
            file=persist(args.output,result)
            rows=result['companies'].values()
            print(json.dumps(dict(file=file.name,changed=len(changed),companies=len(rows),
                  financial=collections.Counter(x['status'] for x in rows),
                  peer=collections.Counter(x['multiples'] for x in rows)),ensure_ascii=False),flush=True)
            last_run,latest=result,marker
        if not args.watch_seconds:
            break
        time.sleep(args.watch_seconds)


if __name__=='__main__':
    main()
