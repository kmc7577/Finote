"""Scenario widths for matched time intervals, separate from the financial model."""
from math import log1p, expm1
from statistics import median

VERSION = 'Q4.4-v1'
P_KEYS = {'price','D램 동일 제품 가격','낸드 동일 제품 가격','광고주당 광고비',
          'spend_per_order','spend_per_night'}

def observations(levels, horizon, month=12, step=1, first=2001):
    result = []
    for end in range(first*12+month, 2025*12+month+1, 12):
        def total(i):
            a = [levels.get(j) for j in range(i-12+step,i+1,step)]
            return sum(a) if all(v and v>0 for v in a) else None
        old, new = total(end-horizon),total(end)
        if old and new:
            result.append((end,new/old-1))
    return result

def nonoverlap(obs,h):
    # Reserve the full base and destination years of every selected observation.
    selected=[]
    for end,r in sorted(obs,reverse=True):
        if not selected or selected[-1][0]-end >= h+12:
            selected.append((end,r))
    return selected[::-1]

def quantile(xs,p):
    xs = sorted(xs)
    pos=(len(xs)-1)*p
    i=int(pos)
    return xs[i]+(xs[min(i+1,len(xs)-1)]-xs[i])*(pos-i)

def pair(xs,method):
    if len(xs)<2: return None
    if method=='halves':
        xs=sorted(xs)
        k=len(xs)//2
        a,b=median(xs[:k]),median(xs[-k:])
    elif method=='quartiles':
        a,b=quantile(xs,.25),quantile(xs,.75)
    elif method=='terciles':
        a,b=quantile(xs,1/3),quantile(xs,2/3)
    elif method=='legacy':
        a,b=.05,.1
    else: raise ValueError(method)
    return (a,b) if 0<a<b else None

def widths(obs, h, method='quartiles', threshold=3):
    independent=nonoverlap(obs,h)
    counts=[sum(s*r>0 for _,r in independent) for s in [-1,1]]
    values=[]
    pooled=[]
    for s,n in zip([-1,1],counts):
        direct=pair([abs(r) for _,r in independent if r*s>0],method)
        if n>=threshold and direct:
            a,b=(s*x for x in direct)
        else:
            # When a sign is rare, use observed absolute log moves and
            # invert the multiplier for a decline. Do not invent observations.
            magnitude=pair([abs(log1p(r)) for _,r in independent if r],method)
            if not magnitude or len(independent)<threshold: return None
            a,b=(expm1(s*x) for x in magnitude)
            pooled.append(s)
        values.extend([b,a] if s<0 else [0,a,b,0,0])
    return values,counts,pooled
