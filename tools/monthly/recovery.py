"""Offline, additive recovery for monthly observations. No credentials or network."""
import datetime as dt
import gzip
import hashlib
import json
import math
import re
import sqlite3
from decimal import Decimal
from pathlib import Path
from statistics import median


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def day(value):
    require(isinstance(value, str) and bool(re.fullmatch(r'[0-9]{8}', value)), 'date')
    return dt.datetime.strptime(value, '%Y%m%d').date()


class Receipts:
    """Append-only snapshots. Incorporate each collector response before replacing a cache.
    Same receipt with different payloads stays ambiguous until reviewed.
    """

    def __init__(self, path):
        self.db = sqlite3.connect(path)
        self.db.execute('''create table if not exists snapshots (
            code text, period text, kind text, receipt text, digest text, source text,
            compressed blob, primary key(code,period,kind,receipt,digest))''')

    def store(self, code, period, kind, compressed, source):
        require(re.fullmatch('[0-9A-Z]{6}', code) and kind in ('CFS','OFS','S'), 'identity')
        dt.datetime.strptime(period, '%Y-%m')
        raw = json.loads(gzip.decompress(compressed))
        rows = raw.get('list')
        require(raw.get('status') == '000' and rows, 'empty response')
        receipts = {r.get('rcept_no') for r in rows}
        require(len(receipts) == 1 and re.fullmatch('[0-9]{14}', next(iter(receipts)) or ''), 'receipt')
        require(all(not r.get('stock_code') or r['stock_code']==code for r in rows), 'wrong code')
        digest = hashlib.sha256(json.dumps(rows, sort_keys=True).encode()).hexdigest()
        self.db.execute('insert or ignore into snapshots values(?,?,?,?,?,?,?)',
                        (code, period, kind, receipts.pop(), digest, str(source), compressed))

    def exact(self, code, period, kind, receipt, filed, asof):
        # Caller resolves the selected filing from the publication history, never by latest year.
        if day(filed) >= day(asof) or day(receipt[:8]) >= day(asof):
            return None
        match = self.db.execute('''select compressed from snapshots where
            code=? and period=? and kind=? and receipt=?''',(code,period,kind,receipt)).fetchall()
        return json.loads(gzip.decompress(match[0][0])) if len(match)==1 else None


def equity_after_hybrid(parent, components, hybrid):
    require(isinstance(parent,int) and isinstance(hybrid,int) and 0 < hybrid < parent, 'hybrid')
    require(len(components)==3 and all(type(x) is int for x in components), 'equity components')
    require(sum(components)+hybrid==parent, 'hybrid not included or duplicated')
    return parent-hybrid


def verify(row, original, quote, filing):
    """Recompute the ratio from the quoted capitalisation and the disclosed denominator."""
    t, rc, method = row['day'],row['receipt'],row['method']
    require(method in ('per','pbr') and original['x'][int(method=='pbr')] is None, 'overwrite')
    require(rc==original['receipt'] and row['source'] and row['reason'], 'evidence')
    code, filed, period = filing
    require(code==row['code'] and period==original['period'] and day(filed)<day(t), 'as-of')
    for field in ('receipt','rightsReceipt','shareReceipt','annualReceipt','priorReceipt'):
        if row.get(field):
            require(day(row[field][:8])<day(t), 'lookahead')
    price, listed, cap, volume=quote
    require(price==row['price'] and min(price,listed,volume)>0 and price*listed==cap, 'quote')
    if method=='pbr':
        require(row['shares']>0 and row['parent']>0, 'book')
        require(row.get('listed',listed)==listed, 'listed')
        if 'issued' in row:
            require(row['issued']==listed and row['shares']==listed-row['treasury']+(0 if row.get('preferredLiability',0)>0 else row.get('preferred',0)), 'stock')
        if 'common' in row:
            require(row['common']+row['preferred']==row['shares'] and row['common']+row['treasury']==listed,'classes')
        result=Decimal(cap)*row['shares']/listed/Decimal(str(row['parent']))
    else:
        require(row['eps']>0 and row['annualEps']+row['currentEps']-row['priorEps']==row['eps'], 'ttm')
        result=Decimal(cap)/listed/Decimal(str(row['eps']))
    require(math.isfinite(row['value']) and math.isclose(row['value'],float(result),rel_tol=1e-11), 'ratio')
    return float(result)


def compare(series, calendar, years=None):
    require(len(series) in (3,4), 'peer count')
    require(len(set(t[:6] for t in calendar))==len(calendar)<=60, 'calendar')
    common=sorted(set(calendar).intersection(*series))
    if not common:
        return None
    for t in common:
        day(t)
        require(all(math.isfinite(s[t]) and s[t]>0 for s in series), 'invalid multiple')
    vals=[median(s[t] for t in common) for s in series]
    n=len(common)
    grade=next(g for threshold,g in [(36,'A'),(24,'B'),(12,'C'),(6,'D'),(1,'E')] if n>=threshold)
    warning=[]
    if n<36:
        warning.append(f'다 같이 비교할 수 있는 달이 최근 60개월 중 {n}개월이라 시기에 따라 결과가 크게 달라질 수 있어요.')
    if common[-1] not in sorted(calendar)[-3:]:
        warning.append('최근 3개월 자료가 없어요.')
    recent=[t for t in common if t in sorted(calendar)[-12:]]
    if len(recent)<6:
        warning.append('최근 1년 중 비교할 수 있는 달이 6개월 미만이에요.')
    elif any(abs(median(s[t] for t in recent)/v-1)>.5 for s,v in zip(series,vals)):
        warning.append('최근 1년 중앙값이 전체 중앙값과 50% 넘게 차이 나는 회사가 있어요.')
    if max(vals[1:])>min(vals[1:])*3:
        warning.append('비교기업 사이에 배수 차이가 세 배를 넘어요.')
    if any(max(s[t] for t in common)>10*min(s[t] for t in common) for s in series):
        warning.append('최대 배수가 최소 배수의 10배를 넘는 회사가 있어요.')
    return dict(own=vals[0],values=vals[1:],weight=.4,dates=common,grade=grade,years=years,
                common=n,warning=' '.join(warning))


def weighted(row, selected=None):
    if not row:
        return None
    v=row['values']
    require(selected is None or selected in range(len(v)), 'choice')
    extra=[] if selected is None else [v[selected]]
    return .4*row['own']+.6*sum(v+extra)/len(v+extra)
