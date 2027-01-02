"""Check the amounts behind brief flows. Inputs are local read-only filing archives."""
import csv
import hashlib
import json
import re
import sys
from collections import Counter
from datetime import date
from decimal import Decimal
from pathlib import Path
from zipfile import ZipFile
import fitz

# Zero-based normalized lines. Preserve units and signs rather than searching for sums.
PARTS={
    ('002960','lube'):(10**6,[(239,51890),(240,275816),(241,16073)]),
    ('019210','절삭공구'):(1000,[(2387,577443514),(2388,33547910)]),
    ('039240','sheet'):(10**6,[(315,269963),(318,81689)]),
    ('044380','pc'):(1000,[(291,18925733),(292,43686041)]),
    ('079980','polyester'):(10**6,[(338,681837),(341,198123)]),
    ('094840','브랜드와 자문'):(1000,[(841,6395612),(1163,-260377)]),
    ('063080','games'):(1000,[(2041,82177687)])
}
def normalize(s,kind=False):
    cells='td|th' if kind else 'TD|TE|TU|TH'
    flags=re.I if kind else 0
    s=re.sub(f'</({cells})>','|',s.replace('\n',''),flags=flags)
    s=re.sub('</(TR|P)>','\n',s,flags=flags)
    return [re.sub(r'\s+','',line) for line in re.sub('<[^>]+>','',s).splitlines() if line.strip()]

def contract(folder,out):
    parts={99:(1094901,70250),120:(1286697,16369)}
    report={}
    for part,(offset,length) in parts.items():
        path=folder/f'il{part}.html'
        report[part]={'url':f'https://dart.fss.or.kr/report/viewer.do?rcpNo=20261112000046&dcmNo=11650412&eleId={part}&offset={offset}&length={length}&dtd=dart4.xsd',
                      'hash':hashlib.sha256(path.read_bytes()).hexdigest()}
    t=normalize((folder/'il99.html').read_text(),True)
    i=next(i for i,s in enumerate(t) if '수주계약현황(개별)' in s)
    assert '단위:천원' in t[i+1]
    items=[r.split('|') for r in t[i:] if '원자력|발주처F|2025년08월25일|2027년01월21일|' in r]
    assert len(items)==2
    values=[(int(r[5].replace(',',''))*1000,Decimal(r[6])) for r in items]
    rest=sum(amt*(1-pct/100) for amt,pct in values)
    assert rest==21983057925
    # XI states the whole supply contract. Neither its billing nor its payments are extra revenue.
    extra=normalize((folder/'il120.html').read_text(),True)
    single,=[r for r in extra if 'CernavodaTRF' in r and '2025-08-25~2027-01-21' in r]
    assert '단위:백만원' in extra[7]
    total=int(single.split('|')[2].replace(',',''))*10**6
    end=date(2027,1,21)
    days=(end-date(2026,9,30)).days
    jan=(end-date(2026,12,31)).days
    base=round(rest*jan/days)
    report.update(components=[(a,str(p)) for a,p in values],contractXI=total,
                  difference=sum(a for a,_ in values)-total,remaining=int(rest),january=jan,
                  days=days,base=base,assumption='계약일과 납기가 같은 두 행을 한 계약으로 추정. 총액 차이의 원인은 미확정. 표 간 합산 없이 개별 수주잔액에 균등 진행을 가정.')
    (out/'contract.json').write_text(json.dumps(report,indent=2,ensure_ascii=False))
    return base

def match(root,c,g,v,rows,contract_base):
    if (c,g) in PARTS:
        unit,parts=PARTS[c,g]
        for i,n in parts:
            assert re.search(r'(?<![\d,])'+f'{abs(n):,}'+r'(?![\d,])',rows[i]),(c,g,i)
        return ('단일' if len(parts)==1 else '합산·차감',sum(n for i,n in parts)*unit,unit,
                ' '.join(f'{i}행({n:+})' for i,n in parts))
    if c=='051390':
        a,b={'wholesale':(1345,858),'leaseInterest':(1348,861)}[g]
        raw=(root/'outputs/q291/yw/yt.html').read_bytes()
        s=normalize(raw.decode().replace(chr(13),' '),True)
        annual=rows[a].split('|')
        interim=s[b].split('|')
        assert annual[0]==interim[0]
        amt=lambda val:int(val.replace(',',''))
        return ('최근 4분기',(amt(annual[1])+amt(interim[1])-amt(interim[3]))*1000,1000,
                f'{a}행 + KIND 20261116000201 {b}행 당기 누적 − 전기 누적 SHA256 '+hashlib.sha256(raw).hexdigest())
    if (c,g)==('094820','원전 설비 제작'):
        return ('계약 추정',contract_base,1,
                '20261112000046 Ⅲ.8 개별 발주처 F 두 행 대조. Ⅺ 계약 총액과 차이 있음. 일별 균등 진행 가정')
    for u in (1000,10**6,1,10**8):
        if v%u or v//u<=1000: continue
        for i,row in enumerate(rows):
            for j,cell in enumerate(row.split('|')):
                if cell==f'{v//u:,}':
                    return ('단일',int(cell.replace(',',''))*u,u,f'{i}행 {j}열')
    raise ValueError((c,g,v))

def run(root,out,pdf,folder):
    contract_base=contract(folder,out)
    read=lambda p:json.loads(Path(p).read_bytes())
    cat=read('landing/lib/active-catalog.json')
    notes=read('tools/q527/notes.json')['질문']
    focus=re.findall(r'"(\d{6})": \["(\w+)", "([^"]+)"\]',Path('landing/lib/analysis-focus.ts').read_text())
    assert len(focus)==41 and {c for c,_,_ in focus}=={c for c,d in cat.items() if d['questions']<4}
    summary,groups=[],[]
    for c,digest,line in focus:
        assert cat[c]['digest']==digest
        doc=read(f'landing/public/engine/studies/{c}-{digest}.json')
        with fitz.open(pdf/(c+'.pdf')) as f:
            assert re.sub(r'\s','',line) in re.sub(r'\s','',''.join(page.get_text() for page in f)),c
        receipt=doc['receipt']
        with ZipFile(root/'work/expand/recheck300'/(receipt+'.zip')) as z:
            xml=z.read(receipt+'.xml')
        rows=normalize(xml.decode())
        seen={}
        for q in doc['questions']:
            g,v=q['group'],q['base_won']
            assert q['active'] and v>0
            if g in seen:
                assert seen[g]==v
                continue
            seen[g]=v
            kind,got,u,location=match(root,c,g,v,rows,contract_base)
            assert got==v,(c,g,got,v)
            groups.append([c,doc['name'],g,v,kind,u,receipt,location,q['source'],hashlib.sha256(xml).hexdigest()])
        assert doc['scale']==1
        ratio=100*sum(seen.values())/doc['engineSalesWon']
        summary.append([c,doc['name'],len(doc['questions']),len(seen),round(ratio,2),line,notes[c],
                        ' / '.join(q['id']+' '+q['question'] for q in doc['questions'])])
    assert sum(row[2] for row in summary)==87 and len(groups)==47
    for file,header,records in [
        ('focus','코드 회사 문항 상품군 계산대상비율(%) 화면과PDF 추가문항검토 기존문항',summary),
        ('amount','코드 회사 적용범위 기준원 대조유형 원단위 사업보고서 접수자료위치 기존근거 XML_SHA256',groups)]:
        with (out/(file+'.csv')).open('w',encoding='utf-8-sig',newline='') as f:
            csv.writer(f).writerows([header.split(),*records])
    print(len(summary),sum(row[2] for row in summary),len(groups),Counter(r[4] for r in groups),min(r[4] for r in summary))
if __name__=='__main__':
    if not __debug__:raise SystemExit("Enable assertions")
    run(*map(Path,sys.argv[1:]))
