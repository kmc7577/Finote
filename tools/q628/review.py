"""Recheck every missing direction. Estimates from shifted samples are diagnostics only."""
import csv
import json
import statistics as st
import sys
from collections import Counter
from pathlib import Path

from handsets import HERE, ROOT, check, prior, assemble

# Related US factory prices are a scope check only. For volume questions
# use output instead of prices. No extra series is pooled with Korean data.
FACTORY = {
    '333515': [4], '312140': [8,101], '311821': [12], '311919': [12,63],
    '337110': [15], '337122': [16,40,126], '337121': [16,40,126],
    '337910': [16], '517312': [21,32,41,49], '488320': [26,35],
    '336211': [27], '336350': [66,88,99], '331511': [68], '336360': [73,95],
    '336320': [82,104,119,120], '336340': [94], '336330': [98],
    '336390': [113], '336110': [123,124], '336120': [123,124],
    '311941': [38], '311991': [57], '518210': [39,47,53,72,78,127],
    '541330': [59,85,89,97,100,106,121], '333922': [61],
    '481111': [87], 'G3344': [37,43,52,93], 'G22112': [79,90],
    'N221114T8': [108]
}


def factory(inputs):
    series=prior.read(inputs/'q49/B/series.json')
    result={}
    for k,ranks in FACTORY.items():
        identifier='PCU'+k*2 if k.isdigit() else k
        values=series['data'][identifier]
        label,url=series['meta'][identifier]
        check(url in series['sources'],identifier)
        years={}
        for y in range(1999,2026):
            months=[values.get(str(y*12+i)) for i in range(1,13)]
            if all(n and n>0 for n in months):
                years[y]=st.mean(months)
        points=prior.annual_levels(years)
        for rank in ranks:
            sign=1 if rank in [21,32,41,49] else -1
            same=[(t,x) for t,x in points if x*sign>0]
            distinct=prior.disjoint(same,24)
            result.setdefault(rank,[]).append(dict(key=identifier,label=label,url=url,
                sourceSHA256=series['sources'][url],n=len(points),same=len(same),
                distinct=len(distinct),last=same[-1][0]//12-1 if same else None))
    return result


def stress(inputs,folder):
    patches=assemble(inputs,folder)
    us=factory(inputs)
    db=prior.load(inputs)
    replay={r['id']:r for r in prior.read(folder/'replay.json')['rows']}
    index=prior.read(folder/'q626-index.json')
    study=inputs/'q574/site/q626/engine/studies'
    with (ROOT/'tools/q621/decisions.csv').open(encoding='utf-8-sig') as stream:
        targets={r[3]:(int(r[0]),r[1],r[5],float(r[7])) for r in list(csv.reader(stream))[1:] if r[8]=='유지'}
    check(len(targets)==len(replay)==123 and set(targets)==set(replay),'검토 분모')
    rows=[]
    for ident,(rank,code,side,impact) in targets.items():
        d=prior.read(study/f"{code}-{index[code]['digest']}.json")
        q,=[q for q in d['questions'] if q['active'] and q['id']==ident]
        direction='down' if side=='감소' else 'up'
        sign=prior.SIDES[direction]
        active=q['calibration']
        c=prior.select(active,direction)
        h=c['horizon']
        fitted=prior.fit(db,code,q,c,{},direction,not q.get('segments'))
        applied=[sign*active['rates'][2+sign*j] for j in (1,2)]
        check(fitted['same']==0 and c[direction]==0 and
              max(abs(a-b) for a,b in zip(applied,fitted['pair']))<2e-7,ident)
        row=replay[ident]
        check(row['code']==code and row['sign']==direction and
              abs(max(map(abs,row['impacts']))-impact)<=0.000051,ident)
        key=f"{c.get('series')}-{h}-{6 if code=='189690' else 12}"
        panel=db['market'][key]['observations'] if key in db['market'] else prior.panel(db,code,q,c,{})
        # Shift the cutoff by 1 and 2 years at a constant horizon and phase
        # spacing. Retain only opposite-direction points for this sensitivity.
        alternates=[]
        if key in db['market']:
            for offset in [12,24]:
                subset=[(m,x) for m,x in panel if m<=panel[-1][0]-offset]
                if c['version']!='Q5.1-pilot':
                    subset=prior.disjoint(subset,h)
                opposite=[(m,x) for m,x in subset if x*sign<0]
                if len(opposite)<3:
                    continue
                pair=prior.spaced(prior.band(opposite,fitted['mode'],sign))
                alternates.append(dict(monthsEarlier=offset,used=len(opposite),
                    same=sum(x*sign>0 for _,x in subset),
                    changePP=[100*abs(a-b) for a,b in zip(pair,fitted['pair'])]))
        for item in us.get(rank,[]):
            check(h==24,ident)
        # Compare use of contrary moves, regardless of cutoff, with any
        # same-direction observation left out by the original phase.
        same=[(m,x) for m,x in panel if sign*x>0]
        rows.append(dict(rank=rank,code=code,id=ident,direction=direction,months=h,source=c['source'],
                         method=fitted['mode'],n=fitted['n'],used=fitted['used'],observed=fitted['same'],
                         rates=applied,omitOnePP=fitted['omitOnePP'],omitYearPP=fitted['omitYearPP'],
                         rolling=len(panel),rollingSame=len(same),nonoverlap=len(prior.disjoint(same,h)),
                         alternatives=alternates,us=us.get(rank,[]),replaced=ident in patches))
    prior.dump(folder/'audit.json',rows)
    comparable=[r for r in rows if r['alternatives']]
    risks=[max(v for a in r['alternatives'] for v in a['changePP']) for r in comparable]
    urls={u['key']:u['url'] for r in rows for u in r['us']}
    summary=dict(questions=len(rows),companyCount=len({r['code'] for r in rows}),
                 sides=dict(Counter(r['direction'] for r in rows)),sources=len({r['source'] for r in rows}),
                 totalRollingSame=sum(r['rollingSame']>0 for r in rows),
                 phaseComparisons=len(comparable),shiftOverFivePP=sum(x>5 for x in risks),
                 maxShiftPP=max(risks),medianShiftPP=st.median(risks),
                 usSeries=len(urls),usQuestions=len(us),usPairs=sum(map(len,us.values())))
    with (folder/'review.csv').open('w',encoding='utf-8-sig',newline='') as out:
        writer=csv.writer(out,lineterminator='\n')
        writer.writerow(['Q6.21 순위','코드','문항','방향','개월','기존 구간','연도별 비교 구간',
                         '같은 방향','그중 비중복','종료 시점에 따른 최대 차이(%p)',
                         '미국 참고 계열(전체/같은 방향/비중복)','결정'])
        for row in rows:
            deltas=[x for v in row['alternatives'] for x in v['changePP']]
            labels=[f"{r['key']} ({r['n']}/{r['same']}/{r['distinct']})" for r in row['us']]
            writer.writerow([row['rank'],row['code'],row['id'],row['direction'],row['months'],
                             row['n'],row['rolling'],row['rollingSame'],row['nonoverlap'],
                             f'{max(deltas):.4f}' if deltas else '비교 불가',' · '.join(labels),
                             '회사 IR로 변경' if row['replaced'] else '기존 가정 유지'])
    print(json.dumps(summary,ensure_ascii=False))
    prior.dump(folder/'summary.json',summary)


if __name__=='__main__':
    stress(*map(Path,sys.argv[1:]))
