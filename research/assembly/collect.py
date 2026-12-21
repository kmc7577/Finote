"""Offline join. Keep short filing anchors, never whole disclosures or paths."""
import csv,json,re,sys
from pathlib import Path
from collections import Counter,defaultdict
here=Path(__file__).resolve().parent
def check(ok,label):
    if not ok:raise ValueError(label)
def clean(t): return re.sub('[^0-9a-z가-힣]','',t.lower())
def find(j,term):
    for part in '제품 개요 매출 연구 설비 기타 위험'.split():
        s=clean(j['sections'].get(part,''))
        n=s.find(clean(term))
        if n>=0:return part,n+1
    return '',0
def main(src,parsed):
    def rows(f):
        with open(src/(f+'.csv'),encoding='utf-8-sig') as data:return list(csv.DictReader(data))
    base=rows('status')
    reg={r['종목코드']:r['접수번호'] for r in base}
    check(len(reg)==len(base)==len(set(reg.values()))==300,'sample')
    choices=defaultdict(list)
    for code,receipt,mode,term,name in csv.reader(open(here/'seed.tsv'),delimiter='\t'):
        check(reg.get(code)==receipt,code)
        choices[code].append((mode,term,name))
    tables={}
    for file in ['candidates','business','statements']:
        records=rows(file)
        check(all(reg.get(r['종목코드'])==r['접수번호'] for r in records),file)
        tables[file]=records
    out=[]
    for row in base:
        code=row['종목코드']
        receipt=reg[code]
        j=json.loads((parsed/(receipt+'.json')).read_text())
        check(j['code']==code and j['receipt']==receipt,code)
        selected={f:[r for r in seq if r['종목코드']==code] for f,seq in tables.items()}
        check(len(selected['candidates'])==int(row['후보 수']),code)
        groups=[]
        for mode,word,subject in choices[code]:
            section,pos=find(j,word)
            check(pos>0,(code,word))
            hits=sum(clean(word) in clean(x['항목']) for x in selected['candidates'])
            groups.append(dict(mode=mode,word=word,product=subject,section=section,pos=pos,hits=hits))
        check(len(groups)>0,code)
        out.append(dict(code=code,name=row['기업명'],receipt=receipt,groups=groups,counts=[len(a) for a in selected.values()]))
    with open(here/'sample.jsonl','w') as f:
        for item in out:print(json.dumps(item,ensure_ascii=False,separators=(',',':')),file=f)
    print({key:len(v) for key,v in tables.items()})
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
