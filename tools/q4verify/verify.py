"""Offline Q4 oracle. No imports from the worker or the application.

Amounts are KRW throughout. Catalog annual figures in 1e8 KRW have a
10,000 KRW reconciliation bound, separate from arithmetic comparisons.
JS floating point errors in statements must stay below 1 KRW. Per-share
errors must be <1e-6 KRW, final values <1e-4 KRW (valuation input lists
round to 5 decimals, NAV assets to 6; comparisons precede display rounding).
"""
import argparse
import json
import math
import statistics
from collections import Counter
from pathlib import Path

E = 100_000_000
TOL = dict.fromkeys(('salesWon', 'opWon', 'pretaxWon', 'netWon', 'parentWon', 'commonWon'), 1)
TOL.update(pct=1e-10, eps=1e-6, bps=1e-6, value=1e-4)


def embedded(source, name):
    # Read JSON literals only. Never execute an input JS file.
    return json.JSONDecoder().raw_decode(source.split('const '+name+'=', 1)[1].lstrip())[0]


def close(a, b, tolerance):
    if a is None or b is None:
        return a is b
    return math.isfinite(a) and math.isfinite(b) and abs(a-b) < tolerance


def check(condition, message):
    if not condition:
        raise ValueError(message)


def delta(rule, sales, op, amount):
    check(rule.get('ok'), 'cost assumption on hold')
    if rule['rule'] == 'margin' and 'variableWon' not in rule:
        return amount * op / sales
    check(rule['rule'] in ('margin', 'fixedDep', 'linked'), 'unknown cost type')
    linked = rule['variableWon']
    basis = rule.get('variableBaseWon')
    if basis is None:
        basis = sales
    check(linked >= 0 and basis > 0, 'cost basis')
    return amount - linked * (amount / basis)


def bank_cost(group):
    # KakaoBank 2025 OFS, notes 21–23. All source amounts in KRW millions.
    # Funding and loss allowances follow only outstanding loans.
    sales, direct, credit = {
        '자체 대출': (2025637, 2025637 * 1138216 / 2456860, 243814),
        '결제 수수료': (172964, 111241, 0),
        '타사 대출 연결': (43690, 43690 * 286154 / 310459, 0)
    }[group]
    overhead = (sales-direct)*517478/(517478+649371+243814)
    return sales*10**6, round((direct + credit + overhead)*10**6)


def protection_products(d):
    """20260323000631 consolidated income statement and notes 23.2, 32.3."""
    check(d['receipt']=='20260323000631' and d['engineScope']=='CFS', 'protection filing')
    sales = 19_276_312_943
    operating = sales - 11_535_513_097 - 5_602_073_764
    pretax = operating + 89_173_758 - 192_586_047 + 553_701_841 - 119_535_334
    tax = 467_391_640
    # Notes use KRW thousands; internal sales have already been eliminated.
    product = 18_324_635 * 1000
    check(abs(sales - product - 383_504_000 - 568_174_000)<1000, 'product subtotal')
    check(all(q['base_won']==product for q in d['questions']) and d['scale']==1,
          'consolidated product basis')
    check(d['parentWon']==pretax-tax, 'consolidated net income')
    check(close(delta(d['cost'],sales,operating,sales),operating,1), 'consolidated cost margin')
    return sales, operating, pretax, tax


def reconcile_products(d):
    """Cross-foot revised product totals before using prepared question bases."""
    code = d['code']
    if code == '005930':
        # Product and operating segment notes. Prior FY - comparative 9M + current 9M.
        expected = {
            '스마트폰': 126474386 - 98179494 + 107084352,
            '메모리': 104081179 - 66937858 + 336314110,
            'TV·모니터': 30860880 - 22082407 + 22675828,
        }
        sales = {'DX': 187967346 - 143662466 + 152731608,
                 'DS': 130128162 - 86122879 + 356335814}
        op = {'DX': 12852650 - 11516884 + 1323661,
              'DS': 24858075 - 8446981 + 249395770}
        for name in expected:
            key = 'DS' if name == '메모리' else 'DX'
            rule = d['cost']['groups'][name]
            check(rule['variableWon'] == (sales[key]-op[key])*10**6 and
                  rule['variableBaseWon'] == sales[key]*10**6, 'segment cost')
    elif code == '000660':
        expected = {'작업용 메모리': 74904134 - 50244776 + 175870204,
                    '저장용 메모리': 20690084 - 12945826 + 59531515}
    elif code == '271560':
        expected = {'과자': 3327818352/1000}
    else:
        return
    check(d['scale']==1, 'do not rescale an updated product basis')
    check(set(expected)=={q['group'] for q in d['questions']}, 'product scope')
    for q in d['questions']:
        check(close(expected[q['group']]*10**6,q['base_won'],1),'product basis')


def cash_periods(first, last, rate, change, model):
    """Working capital moves once, in the period of the sales change."""
    early = first - max(0,first)*rate
    late = last - max(0,last)*rate
    # Q3 sampled the period boundary, a year earlier than operations.
    if model is None:
        return early-change, late, late
    check(model == 'Q4.9', 'unknown working-capital timing')
    return early, late-change, late


def build(engine, d, latest):
    code = d['code']
    if d.get('modelVersion')=='Q4.9':
        reconcile_products(d)
    src = (engine/'company'/f'{code}.js').read_text()
    row, = embedded(src, 'FinoteDartArchive')['dart']['companies']
    check(row[0] == code and row[7] == d['receipt'], 'issuer or receipt mismatch')
    facts = embedded(src, 'FinoteAuditStatements')['companies'].get(code, {})
    balance = facts.get('parentEquity')
    if balance is None and facts.get('nci') is not None:
        balance = facts['equity'] - facts['nci']
    history = row[-1]
    sales, op, net = (v*E for v in history[-1][1:4])
    pre, tax = facts.get('pretax'), facts.get('tax')
    raw_dividend = facts.get('dividendParent')
    dividend_parent = facts.get('parentNI')
    annual_parent = dividend_parent if dividend_parent is not None else net
    shares = facts.get('shares') or facts.get('weightedCommon')
    if not shares and row[5] and abs(row[5]) >= 10 and annual_parent / row[5] > 0:
        shares = round(annual_parent / row[5])
    if not shares:
        shares = embedded(src, 'FinoteShareTotals').get(code, [None])[-1]
    ordinary = 1 if facts.get('shareBasis') == 'common-confirmed' else None
    common_den = None
    known, extra, interim = 0, 0, 1
    v = d.get('verifiedStatement', {})
    roll = d.get('rollForward')
    if roll:
        v = roll
        annual, recent, previous = (roll[key] for key in ('annual','recent','previous'))
        sales, op, pre, tax, net, owner = [a+b-c for a,b,c in zip(annual,recent,previous)]
        check(owner == roll['parentWon'], 'rolling owner income')
        interim = .25
        balance = roll['equityWon'] + roll['additionalCommon']*roll['issuePriceWon'] - (roll.get('issueFeesWon') or 0)
    elif d['engineEnd'] == '2026-09-30':
        record = latest[code]
        last = record['latest']
        check(last['rcept'] in d['engineReceipts'], 'quarterly receipt mismatch')
        sales,op,net = [(record['annual']['cum'][key]+last['cum'][key]-last['prevCum'][key])*E
                        for key in ('sales','op','net')]
        balance = last['equity']['equityParent']*E
        pre, tax, interim = None, None, .25
    if code == '413630' and d.get('modelVersion')=='Q4.9':
        sales, op, pre, tax = protection_products(d)
        net = pre - tax
    if code == '005930':
        # Samsung Q3 statements in millions; this income allocation uses
        # the weighted common count, the balance uses both ending classes.
        pre = (49481471 + 251800461 - 28453268)*10**6
        tax = (4274666 + 57814590 - 2888208)*10**6
        shares = 5718607814 + 802371203
        ordinary, common_den = 169961497/193578792, 5784810000
        known, raw_dividend = 30003024457217, 98000*E
    elif code == '035420':
        shares, ordinary = 156852638 - 7272861, 1
    elif code == '005380':
        shares = 204757766 - 1648558 + 60632342 - 1089278
    elif code == '323410':
        pre, tax = 640033000000, 159753000000
    if 'commonEvidence' in d:
        count = d['commonEvidence']
        shares = count['issued'] - count['own']
        check(shares == count['end'], 'common count')
        ordinary = 1
    if v.get('common') or v.get('observedCommon'):
        if v.get('common'):
            check(v['issued'] - v['own'] == v['common'], 'verified common count')
        common_den = (v.get('observedCommon') or (v['common'] + v.get('additionalCommon',0))*v.get('splitFactor',1))
        preferred = v.get('preferred', 0)
        shares = common_den + preferred
        ordinary = common_den/shares
        extra = preferred*v.get('preferredExtra',0)
    if not roll:
        balance = v.get('equityWon', balance)
    if 'netWon' in v:
        check(abs(net-v['netWon'])<=10000, 'net statement input precision')
    net = v.get('netWon', net)
    owner = v.get('parentWon', d.get('parentWon', net))
    if 'dividendWon' in v:
        raw_dividend, dividend_parent = v['dividendWon'], owner
    if raw_dividend is None:
        payout = .35
    elif (dividend_parent or 0) > 0 and raw_dividend <= dividend_parent and code not in ('005930','005380'):
        payout = raw_dividend/dividend_parent
    else:
        payout = None
    fixed = d['allocation'] == 'fixedMinority'
    ratio = owner/net if not fixed else None
    check(shares and shares > 0 and balance is not None, 'missing shares or book')
    check(d['align'] and abs(sales-d['engineSalesWon'])<1 and abs(op-d['engineOpWon'])<1,'statement basis')
    operating = op
    planning = d.get('planning')
    if planning:
        operating = planning['operatingWon']+planning['expenseWon']
        pre = planning['pretaxWon']+planning['expenseWon']
        net = pre - planning['currentTaxWon']
        owner = net*ratio
    if 'bridge' in v:
        bridge = v['bridge']
        pre, tax = bridge['pretaxWon'], bridge['taxWon']
        check(abs(pre-tax+bridge['discontinuedWon']-net)<1,'continuing activities')
    tax_rate = None
    if not (planning or (roll and roll.get('additionalCommon'))):
        if pre and pre>0 and tax is not None and 0<=tax<=.6*pre:
            if 'bridge' in v or abs(pre-tax-net)<=max(10000,abs(pre-tax)*1e-7):
                tax_rate = tax/pre
    groups = {}
    for q in d['questions']:
        if not q['active']:
            continue
        peers = groups.setdefault(q['group'], [])
        check(all(x['base_won']==q['base_won'] and x['driver_key']!=q['driver_key'] for x in peers), 'duplicate factor or inconsistent basis')
        peers.append(q)
    if code == '323410':
        for group in groups:
            policy = d['cost']['groups'][group]
            check(bank_cost(group)==(policy['variableBaseWon'],policy['variableWon']), 'bank cost mismatch')
    method = d['recommended']
    multiples = d['peerProfile']['methods'].get(method)
    if multiples:
        check(multiples['weight']==.4 and len(multiples['values'])==len(d['peerProfile']['peers']), 'peer definition')
        multiplier = (.4*multiples['own']+.6*statistics.mean(multiples['values']))

    def dividend(income):
        return raw_dividend if payout is None else payout*max(0,income)

    def predict(changes):
        ds, profit = [], []
        for name, group in groups.items():
            base = group[0]['base_won']*d['scale']
            movement = math.prod(1+changes.get(q['id'],0) for q in group)
            amt = base*movement - base
            if amt:
                ds.append(amt)
                rule = d['cost'].get('groups',{}).get(name, d['cost'])
                profit.append(delta(rule,sales,op,amt))
        revenue, increase = sales+sum(ds), sum(profit)
        target = operating+increase
        before_tax = None if pre is None else pre+increase
        if tax_rate is not None:
            income = before_tax - max(0,before_tax)*tax_rate
        elif abs(net-operating)>.35*sales and not d.get('holdExceptionalBridge') and -.35<=net/sales<=.65:
            income = revenue*(net/sales)
        else:
            income = net+increase
        parent = income+owner-net if fixed else income*ratio
        common = None if ordinary is None else (parent-min(max(parent,0),extra))*ordinary
        if common_den:
            eps = common/common_den
        elif 'commonEvidence' not in d and interim==1 and owner>0 and (row[5] or 0)>0:
            eps = row[5]*parent/owner
        else:
            eps = parent/shares
        prior_div = 0 if known else dividend(owner)*interim
        distributed = known+prior_div+dividend(parent)
        change = interim*owner + parent - distributed
        bps = (balance+change)/shares
        if method in ('pbr','per','per-normal'):
            metric = bps if method == 'pbr' else eps
            if method == 'per-normal':
                margins = [n/s for _,s,_,n,*_ in history[-5:] if s>0 and abs(n)<=s]
                normalized = [round(revenue/E*m*ratio,5) for m in margins]
                metric = statistics.median(normalized)*E/shares
            value = metric*multiplier if multiples and metric>0 else None
        elif method == 'nav':
            if roll:
                value = round((balance+change)/E,6)*E/shares
            else:
                gross = round((facts['assets']+change)/E,6)*E
                value = (gross - facts['liabilities'] - (facts.get('nci') or 0))/shares
        elif method == 'rim':
            check(interim==1,'RIM needs whole-year intervals')
            book = balance/shares
            y1 = round(owner/shares,5)
            y2 = round(parent/shares,5)
            middle = book+y1-round(prior_div/shares,5)
            # PV of the first year's residual plus a level perpetuity from year 2.
            value = book + ((y1-.10*book) + (y2-.10*middle)/.10)/1.10
        elif method == 'ddm':
            check(interim==1 and payout is not None,'DDM requires payout ratio')
            dps = max(eps,0)*payout
            value = round(max(owner/shares,0)*payout,5)/1.1 + (round(dps,5)+10*dps)/1.21 if dps>0 else None
        elif method == 'dcf':
            check(interim==1 and facts.get('capexPpe') is None,'DCF reinvestment policy changed')
            rate = .25 if tax_rate is None else tax_rate
            # Current Q4 companies use replacement investment = depreciation.
            # Q4 moves working capital when target-year operations change.
            industry, = json.JSONDecoder().raw_decode(src.split('self.naruIndustry=new Map(')[1])[0]
            wc = (industry[1]['wc'] or 0)*sales
            if all(facts.get(k) is not None for k in ('inventory','receivables','payables')):
                wc = facts['inventory'] + facts['receivables'] - facts['payables']
            t1, t2, recurring = cash_periods(operating,target,rate,wc*(revenue/sales-1),d.get('modelVersion'))
            firm = (round(t1/E,5)*E/1.09 + (round(t2/E,5)*E + recurring/.09)/1.09**2)
            if 'debtTotal' in facts and 'leaseTotal' in facts:
                debt = facts['debtTotal']+facts['leaseTotal']
            else:
                debt = facts['liabilities'] - (facts.get('payables') or 0)
                lower = facts.get('debtFloor') or 0
                low_value = firm+facts['cash']-debt-(facts.get('nci') or 0)
                if low_value <= 0 or (debt-lower)/low_value > .05:
                    recurring = 0
            value = (firm+facts['cash']-debt-(facts.get('nci') or 0))/shares if recurring>0 else None
        else:
            raise ValueError('unsupported recommendation '+method)
        return dict(salesWon=revenue, opWon=target, pretaxWon=before_tax, netWon=income,
                    parentWon=parent, commonWon=common, eps=eps, bps=bps,
                    value=value if value is not None and value>0 else None)
    return predict


def load_latest(engine):
    data = embedded((engine/'data/latest-data.js').read_text(),'FinoteLatestData')['companies']
    return {k:data[v] for k,v in [('005930','ss'),('035420','nv'),('000660','sk')]}


def checked_rates(q, horizon):
    c = q['calibration']
    rates = c['rates']
    check(all(c.get(k) for k in ('why','source','method','version')), 'missing rate evidence')
    check(c['horizon']==horizon, 'mismatched horizon')
    check(len(rates)==7 and all(type(x) in (int,float) and math.isfinite(x) for x in rates), 'rate types')
    check(-1<rates[0]<rates[1]<0<rates[3]<rates[4] and rates[2]==rates[5]==rates[6]==0, 'direction or ordering')
    return rates


def check_observations(calibration, series):
    """Reconstruct selected windows and magnitude from archived growth observations."""
    horizon = calibration['horizon']
    check(series['source']==calibration['source'] and series['horizon']==horizon,
          'calibration source or horizon')
    limit = math.inf
    sample = []
    for end, change in sorted(series['observations'], reverse=True):
        if end <= limit:
            sample.insert(0,[end,change])
            limit = end-(12+horizon)
    check(sample==series['nonoverlap'] and len(sample)>=3, 'non-overlap selection')
    check([(end-1)//12 for end,_ in sample]==calibration['years'], 'calibration years')
    nonzero = [r for _,r in sample if r]
    check(len(nonzero)==calibration['n'], 'nonzero sample size')
    parts = calibration['parts']
    def quartiles(values):
        a, _, b = statistics.quantiles(values, n=4, method='inclusive')
        return a,b
    rates = [0.0]*7
    pooled = []
    for sign, label, little, much in [(-1,'down',1,0),(1,'up',3,4)]:
        side = [abs(r) for r in nonzero if sign*r>0]
        check(len(side)==calibration[label], 'directional sample count')
        if len(side)>=3 and len(set(quartiles(side)))==2:
            multipliers = [1 + sign*m for m in quartiles(side)]
        else:
            pooled.append(sign)
            sizes = [abs(math.log(1+r)) for r in nonzero]
            multipliers = [math.exp(sign*m) for m in quartiles(sizes)]
        for idx, factor in zip((little,much),multipliers):
            rates[idx] = factor**(1/parts)-1
    check(calibration['pooled']==pooled, 'pooled side mismatch')
    check(all(close(x,y,5.000001e-8) for x,y in zip(rates,calibration['rates'])),
          'calibration quartile mismatch')


def check_schedule(question):
    # Contract timing is a transfer between periods, not an observed growth rate.
    c = question['calibration']
    check(c['n']==c['down']==c['up']==0 and c['years']==[], 'contract sample size')
    ratio = (7/21,14/21) if question['id']=='094820-Y29-5' else (1/12,3/12)
    little, much = ratio
    check(c['rates']==[-much,-little,0,little,much,0,0], 'contract timing')


def verify(engine, scenarios, legacy=False, evidence=None, joint=None):
    latest = load_latest(engine)
    together = {}
    if joint is not None:
        for row in joint:
            key = (row['code'],row['index'])
            check(key not in together, 'duplicate joint case')
            together[key] = row
    actual = {}
    for row in scenarios:
        key = (row['code'], row['id'], row['index'])
        check(key not in actual, f'duplicate case {key}')
        actual[key] = row
    summary = Counter()
    methods = Counter()
    errors = []
    maxima = Counter()
    companies = {}
    ids = set()
    for file in sorted((engine/'products').glob('*.json')):
        d = json.loads(file.read_text())
        code = d['code']
        check(code not in companies, 'duplicate company')
        check((not d.get('modelVersion')) if legacy else d.get('modelVersion')=='Q4.9', 'wrong model')
        predict = build(engine,d,latest)
        baseline = predict({})
        counts = Counter()
        companies[code] = counts
        for q in d['questions']:
            if not q['active']:
                continue
            question = q['id']
            check(question not in ids, 'duplicate question')
            ids.add(question)
            rates = [-.1,-.05,0,.05,.1,0,0] if legacy else checked_rates(q,15 if d['engineEnd']=='2026-09-30' else 24)
            if evidence is not None and not legacy:
                c = q['calibration']
                if c.get('series')=='schedule':
                    check_schedule(q)
                    counts['scheduleChecked'] += 1
                elif c.get('series'):
                    m = 6 if '6월' in d['target_period'] else 12
                    check_observations(c, evidence[f"{c['series']}-{c['horizon']}-{m}"])
                    counts['calibrationChecked'] += 1
                else:
                    counts['noComparableSeries'] += 1
            for index, rate in enumerate(rates):
                key = code, question, index
                got = actual.pop(key)
                expected = predict({question:rate}) if rate else baseline
                wanted = {**expected,'pct':100*rate}
                check(got['method']==d['recommended'], 'recommendation mismatch')
                fields = {}
                if 'status' in got:
                    status = ('선택','선택','유지','선택','선택','모름','건너뛰기')[index]
                    if got['status']!=status:
                        fields['status'] = [status,got['status']]
                for field, target in wanted.items():
                    obs = got[field]
                    if not close(target,obs,TOL[field]):
                        fields[field] = [target,obs]
                    elif obs is not None:
                        maxima[field] = max(maxima[field],abs(obs-target))
                if bool(got['blocked']) != (expected['value'] is None):
                    fields['blocked'] = [expected['value'] is None,got['blocked']]
                if fields:
                    errors.append({'code':code,'id':question,'index':index,'expected_actual':fields})
                counts['matched' if not fields else 'mismatch'] += 1
                counts['held' if expected['value'] is None else 'priced'] += 1
                methods[d['recommended']] += 1
        if joint is not None:
            for index in (0,1,3,4):
                got = together.pop((code,index))
                changes = {q['id']:q['calibration']['rates'][index]
                           for q in d['questions'] if q['active']}
                expected = predict(changes)
                fields = {k:[v,got[k]] for k,v in expected.items() if not close(v,got[k],TOL[k])}
                if bool(got['blocked']) != (expected['value'] is None):
                    fields['blocked'] = [expected['value'] is None,got['blocked']]
                if fields:
                    errors.append({'code':code,'id':'joint','index':index,'expected_actual':fields})
                counts['jointMatched' if not fields else 'jointMismatch'] += 1
        summary.update(counts)
    check(not together, 'extra joint cases')
    check(len(companies)==200 and not actual, 'unexpected company count or extra cases')
    return dict(model='Q3.28' if legacy else 'Q4.9', companyCount=len(companies),
                questionCount=len(ids), cases=len(scenarios), summary=summary, methods=methods,
                tolerance=TOL, maximumMatchedError=maxima, companies=companies, errors=errors)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('engine', type=Path)
    parser.add_argument('scenarios', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--legacy', action='store_true', help='Explicit regression replay only')
    parser.add_argument('--evidence', type=Path, help='Archived interval observations')
    parser.add_argument('--joint', type=Path, help='All answers changed together')
    args = parser.parse_args()
    joint = json.loads(args.joint.read_text()) if args.joint else None
    evidence = json.loads(args.evidence.read_text()) if args.evidence else None
    result = verify(args.engine,json.loads(args.scenarios.read_text()),args.legacy,evidence,joint)
    args.output.write_text(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
    print(json.dumps({k:v for k,v in result.items() if k not in ('companies','errors')}))
    raise SystemExit(1 if result['errors'] else 0)
