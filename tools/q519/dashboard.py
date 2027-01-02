"""Offline operator view, generated from a grouped CSV only. No submission keys."""
import csv, json, sys
from pathlib import Path
import survey

wide, report, dest = map(Path,sys.argv[1:4])
catalog = survey.catalog(survey.ROOT/'landing/out')
def rows(file):
    with file.open(encoding='utf-8-sig', newline='') as f:
        return list(csv.reader(f))[1:]
groups={}
for (code,digest),(name,qs) in catalog.items():
    for q,question in qs.items():
        groups[code,digest,q]=dict(c=code,n=name,q=q,text=question,gaps=[],votes=0,total=0)
for r in rows(wide):
    item=groups[tuple(r[1:4])]
    assert item['text']==r[4]
    item['gaps'].append(dict(label=r[5],low=float(r[6]),high=float(r[7]),gap=float(r[8]),
                            src=r[13],limit=r[14],note=r[15],cases=int(r[16]),risk=float(r[20]) if r[20] else None))
totals={}
for r in rows(report):
    key=tuple(r[1:4])
    if key not in groups:continue
    groups[key]['votes']=int(r[5])
    totals[key[:2]]=int(r[6])
for key,count in totals.items():
    items=[v for k,v in groups.items() if k[:2]==key]
    assert sum(i['votes'] for i in items)==count
    for i in items:i['total']=count
template=Path(__file__).with_name('dashboard.html').read_text()
data=json.dumps(list(groups.values()),ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
dest.write_text(template.replace('/*ROWS*/',data))
print(len(catalog),'companies',sum(totals.values()),'responses,',sum(len(i['gaps']) for i in groups.values()),'directions')
