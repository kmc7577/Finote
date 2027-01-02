"""Read back every generated report. Run with PyMuPDF installed."""
import json, sys
from collections import Counter
from pathlib import Path
import fitz

folder = Path(sys.argv[1])
records = json.loads((folder/'checks.json').read_text())
bad, sparse, pages = [], [], 0
def clean(text):
    return ''.join(text.replace('㎥','세제곱미터').split())

for row in records:
    tag = row['tag']
    with fitz.open(folder/(tag+'.pdf')) as doc:
        pages += len(doc)
        texts = [clean(p.get_text()) for p in doc]
        full = ''.join(texts)
        if len(doc) != row['pages'] or any(t in full for t in ('NaN','undefined','Infinity','설문답변','개인메모')):
            bad.append((tag,'data'))
        expected = [row['code'],row['topic'],*row['questions'],'다음 공시에서 확인할 것','자료와 가정을 확인하려면']
        if row.get('source'):
            expected.append('배수 × 비중')
        if not row['answerCount']:
            expected.append('아직 실적 전망을 정하지 않았어요')
        for t in expected:
            if clean(t) not in full: bad.append((tag,'missing',t))
        if row['value'] is not None:
            value = format(int(row['value']+.5),',')+'원'
            if value not in clean(doc[0].get_text()): bad.append((tag,'cover',value))
        markers = ['예상한주가치' if row['value'] is not None else '실적전망','01/사업과고객','02/비용과이익','03/','04/다시생각해보기','부록/계산근거']
        targets = [next((i for i,t in enumerate(texts) if key in t), -1) for key in markers]
        for i,page in enumerate(doc,1):
            jumps=[link for link in page.get_links() if link['kind']==fitz.LINK_GOTO]
            if [j['page'] for j in jumps]!=targets or -1 in targets:
                bad.append((tag,i,'navigation',len(jumps)))
            spans = [s for b in page.get_text('dict')['blocks'] for l in b.get('lines',[]) for s in l['spans'] if s['text'].strip()]
            body=[s for s in spans if 56<s['origin'][1]<800]
            if not body: bad.append((tag,i,'empty'))
            elif max(s['origin'][1] for s in body)<190:sparse.append((tag,i,body[0]['text'][:25]))
            if f'{i}/{len(doc)}' not in clean(page.get_text()):bad.append((tag,i,'footer'))
            for j,s in enumerate(spans):
                x,y,r,b=s['bbox']
                if x<25 or r>page.rect.width-25 or b>page.rect.height-10 or y<9:
                    bad.append((tag,i,'bounds',s['text'][:24]))
                for t in spans[j+1:]:
                    u,v,a,h=t['bbox']
                    if min(r,a)-max(x,u)>2 and abs(s['origin'][1]-t['origin'][1])<min(s['size'],t['size'])*.88:
                        bad.append((tag,i,'overlap',s['text'][:16],t['text'][:16]))
summary=dict(companies=len(set(d['code'] for d in records)),pdf=len(records),pages=pages,
             methods=Counter(d['method'] for d in records),sparse=sparse,errors=bad)
(folder/'audit.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
print('PDF',len(records),'pages',pages,'sparse',len(sparse),'errors',len(bad),bad[:4])
assert not bad
