"""Describe fragility without fitting today’s scale to tomorrow’s data."""
import csv
import json
import statistics
import sys
from pathlib import Path


def pair(values,sign):
    same = [v for v in values if sign*v>0]
    if len(same)<3:
        return None
    a,_,b = statistics.quantiles(same,method='inclusive')
    return [a,b]


def inspect(code,h):
    records = h['moves']
    result = {}
    for axis in ['quantity','price']:
        vals = [m[axis] for m in records]
        for sign in (1,-1):
            full = pair(vals,sign)
            if full is None:
                continue
            loo = [pair(vals[:i]+vals[i+1:],sign) for i in range(len(vals))]
            step = 1 if code=='005930' else 4
            # Forecast origins precede the end of the held-out observation by the full horizon.
            # Count eligible fits only; no release timestamps inferred from file names.
            eligible = []
            for end in records:
                limit = end['quarter']-h['months']//3-step
                available = [m[axis] for m in records if m['quarter']<=limit]
                if pair(available,sign):
                    eligible.append(end['end'])
            item = dict(full=full,dropFirst=loo[0],dropLast=loo[-1],
                        unavailable=loo.count(None),eligibleOrigins=eligible,
                        maxShiftPP=max([abs(a-b)*100 for row in loo if row
                                        for a,b in zip(row,full)],default=None))
            if code=='005930':
                k = int(axis=='price')
                item['directionUnstable']=[r['end'] for r in records if r[axis]*sign>0
                                         and r['rounding'][k][0]<=0<=r['rounding'][k][1]]
                item['constantLabelN']=sum(1 for m in records if m['quarter']-8>=8)
            else:
                item['remove2022']=pair([r[axis] for r in records if r['end'] not in [2022,2024]],sign)
                item['equalWeights']=pair([r['equalWeightPrice'] if axis=='price'
                                           else (1+r['net'])/(1+r['equalWeightPrice'])-1 for r in records],sign)
                if axis=='quantity':
                    item['constantDiscountRatio']=pair([r['grossResidual'] for r in records],sign)
            result[axis+('Up' if sign>0 else 'Down')]=item
    return result


if __name__=='__main__':
    data = json.loads(Path(__file__).with_name('issuer.json').read_text())
    result = {code:inspect(code,h) for code,h in data.items()}
    folder = Path(sys.argv[1])
    def read(prefix):
        with next(folder.glob(prefix+'-*.csv')).open(encoding='utf-8-sig') as f:
            return list(csv.reader(f))[1:]
    mem = read('09')
    def direction(s):
        return 1 if '증가' in s else -1 if '감소' in s and '미채택' not in s else 0
    result['memory']={'quarters':len(mem),'oppositePrice':[r[0] for r in mem if direction(r[2])*direction(r[4])<0],
                      'oppositeBits':[r[0] for r in mem if direction(r[1])*direction(r[3])<0],
                      'yearlyPricePct':{r[0]:float(r[2]) for r in read('01') if r[1]=='메모리' and r[2]},
                      'sources':[dict(period=r[0],page=r[5],url=r[6]) for r in mem]}
    print(json.dumps(result,ensure_ascii=False,indent=2))
