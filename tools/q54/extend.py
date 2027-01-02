"""Overlap checks for short two-year direction histories and non-standard business units."""
from pathlib import Path
from statistics import median
import csv,gzip,json,sys
from bridge import view,viewer_sections,as_section,read

# Reviewed FY21 row sets match FY22. Check both overlapping cells before appending FY19.
early={
 '000080':('20220317000772',4),'004430':('20220303000087',5),'005160':('20220315001103',2),
 '009460':('20220316000600',2),'009470':('20220317001080',4),'011780':('20220328000826',18),
 '014830':('20220308000942',8),'026910':('20220311000777',5),'036580':('20230228005108',4),
 '044380':('20220317000997',2),'115570':('20220321001350',4)
}
def csvrows(path):
    with path.open(encoding='utf-8-sig') as fh:
        return list(csv.DictReader(fh))

def extend(out,panels):
    from public_sections import fetch
    rows=csvrows(out/'levels.csv')
    cache=out/'history/sections'
    for k,(receipt,num) in early.items():
        def section(suffix,url):
            f=cache/f'{receipt}-{suffix}.html.gz'
            if '--fetch' in sys.argv:
                return fetch(url,f)
            return gzip.decompress(f.read_bytes())
        title,url=viewer_sections(section('index','https://dart.fss.or.kr/dsaf001/main.do?rcpNo='+receipt),receipt)['products']
        tab=view(as_section(section('products',url),title,''))[num]
        for key in sorted({r['id'] for r in rows if r['code']==k}):
            series=panels[key]
            if any(sum(m['rate']*d>0 for m in series['moves'])>=3 for d in (-1,1)):continue
            moves=[]
            for r in rows:
                if r['id']!=key or r['first_year']!='2020': continue
                row=tab[int(r['row'])]
                if row[-1]=='-':row=row[:-1]
                scale=1000 if k=='026910' else 1
                x,y,z=[float(v.replace(',',''))/scale for v in row[-3:]]
                if [x,y]!=[float(r['y1']),float(r['y0'])]:
                    print('overlap held',key,r['label'],row)
                    break
                moves.append(x/z-1)
            else:
                assert moves and len(series['moves'])==4
                series['moves'].insert(0,dict(start='2019',end='2021',rate=median(moves)))
                series['source']+=f' / {receipt} 표{num}'
    units=csvrows(out/'units.csv')
    def add(key,metric,why,limit,denominator=None):
        selected=[x for x in units if x['metric']==metric or (x['metric']=='gas_sales_detail' and x['product']==metric)]
        assert len(selected)>=5,metric
        values={int(x['period']):float(x['value']) for x in selected}
        if denominator:
            counts={int(x['period']):float(x['value']) for x in units if x['metric']==denominator}
            values={y:v/counts[y] for y,v in values.items()}
        ids=sorted({x['receipt'] for x in selected})
        panels[key]=dict(why=why,limit=limit,source='DART Ⅱ.7 '+selected[0]['product']+' 표'+selected[0]['table']+' · '+' / '.join(ids),
            moves=[dict(start=str(y-2),end=str(y),rate=v/values[y-2]-1) for y,v in sorted(values.items()) if y-2 in values])
    add('000120-parcel-volume','parcel_collection','CJ대한통운이 국내에서 모은 택배 상자 수가 2년간 얼마나 바뀌었는지 봤어요.','배송을 끝낸 건수와는 차이가 있어요.')
    add('000120-parcel-price','parcel_income','CJ대한통운 국내 택배 수입을 모은 상자 수로 나눠 건당 수입을 비교했어요.','상자 크기나 대형 고객 비중이 달라져도 건당 수입은 바뀌어요.','parcel_collection')
    add('017670-mobile-buyers','subscribers_end','SK텔레콤의 연말 이동전화 가입자 수를 2년 간격으로 비교했어요.','연말 회선 수로 연중 가입 규모의 변화를 가늠해요. 한 사람이 여러 회선을 쓸 수 있어요.')
    for key,metric,label in [('267290-B28-1-total','산업용','공장'),('267290-B28-3-total','가정용','가정'),('267290-Q54-01','일반용','음식점과 상가')]:
        add(key,metric,f'경동도시가스가 {label}에 판매한 가스의 부피를 2년 간격으로 비교했어요.','날씨와 가동 일수에 따라 달라져요. 붙어 있는 공시 숫자는 합계와 대조해 분리했어요.')
    return panels
