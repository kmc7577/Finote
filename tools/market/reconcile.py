"""Period-safe reconciliation of Korean DART share schedules and FSC observations.

Inputs contain public filing figures only. No network, credentials or stored prices.
The caller must check the chosen receipt against the as-of filing history.
"""
import math
import re
from decimal import Decimal


def number(s):
    s = str(s).replace(',', '').strip()
    if s == '-':
        return 0  # only permitted inside a reconciled table
    if not s.isdecimal():
        raise ValueError('missing share count')
    return int(s)


def share_table(rows):
    lines = [a for a in rows if re.sub(r'\s', '', a['se']) != '비고']
    if len(lines) != 3 or len({a['rcept_no'] for a in lines}) != 1:
        return None
    labels = [re.sub(r'\s', '', a['se']) for a in lines]
    if not (re.fullmatch(r'보통주식?(?:\(의결권있는주식\))?|의결권있는주식수?', labels[0])
            and re.fullmatch(r'우선주식?(?:\(의결권없는주식\))?|의결권없는주식수?', labels[1])
            and labels[-1] == '합계'):
        return None
    try:
        normal, other, total = [[number(a.get(k)) for k in ('istc_totqy','tesstk_co','distb_stock_co')] for a in lines]
    except ValueError:
        return None
    if any(i - j != n for i,j,n in (normal, other, total)) or normal[2] <= 0:
        return None
    if [x+y for x,y in zip(normal, other)] != total:
        return None
    return dict(receipt=lines[0]['rcept_no'], issued=normal[0], outstanding=normal[2],
                preferred=other[0], preferred_outstanding=other[2])


def capital_event(before, after, kind, ratio=None, cash=None, new_treasury=None):
    """Only use confirmed events. Paid proceeds must be net, in KRW."""
    if not all(isinstance(n, int) and n > 0 for n in (before, after)):
        return None
    if before == after and kind == 'unchanged':
        return 1, 0
    if kind in ('split', 'consolidation', 'bonus') and ratio and math.isclose(before*ratio, after, abs_tol=.01, rel_tol=0):
        return ratio, 0
    if kind == 'paid' and after > before and isinstance(cash, int) and cash > 0 and new_treasury == 0:
        return 1, cash
    return None  # mergers, conversion, cancellation and unexplained changes need evidence


def book_ratio(day, receipt, shares, listed, close, equity, cap, *, other_claim=None):
    if not shares or not (receipt[:8] < day and shares['receipt'][:8] < day):
        return None
    if shares['issued'] != listed or close <= 0 or listed*close != cap or equity <= 0:
        return None
    if shares['preferred_outstanding'] and other_claim is None:
        return None
    if other_claim is not None and not 0 <= other_claim < equity:
        return None
    available = equity - (other_claim or 0)
    result = close / (available / shares['outstanding'])
    second = Decimal(shares['outstanding'])*close / Decimal(str(available))
    if not math.isclose(result, float(second), rel_tol=1e-11):
        raise ArithmeticError('book value reconciliation')
    return result


def debt_with_leases(items, lease, total, *, included=False):
    if not items or len(set(k for k,_ in items)) != len(items):
        return None
    if any(not isinstance(v,int) or v < 0 for _,v in items) or not isinstance(lease,int) or lease < 0:
        return None
    amount = sum(v for _,v in items) + (0 if included else lease)
    if amount > total or amount < lease:
        return None
    return amount


def trailing_amortization(annual, current, prior):
    if not annual or not set(annual) == set(current) == set(prior):
        return None
    if any(not isinstance(v,int) or v < 0 for d in (annual,current,prior) for v in d.values()):
        return None
    by_kind = {k:annual[k] + current[k] - prior[k] for k in annual}
    return None if min(by_kind.values()) < 0 else sum(by_kind.values())
