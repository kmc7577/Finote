"""Verify the exact offline candidate and reconcile source conditions, not a release sign-off."""
import json,sys,os,hashlib,csv
from pathlib import Path
from collections import Counter
from credits import verified
if not __debug__:raise SystemExit('Assertions required')
p,out=map(lambda x:Path(x).resolve(),sys.argv[1:])
inputs=Path(os.environ['NARU_Q569_INPUTS'])
def read(f):return json.loads((p/f).read_bytes())
def rows(f):
    with f.open(encoding="utf-8-sig",newline="") as fp:return list(csv.DictReader(fp))
def write(f,header,records):
    with (out/f).open('w',encoding='utf-8-sig',newline='') as fp:
        w=csv.writer(fp);w.writerow(header);w.writerows(records)
cfg=read('wrangler.example.json')
m=read('manifest.json')
assert cfg['workers_dev']==cfg['preview_urls']==cfg['observability']['enabled']==False
assert not cfg.get('routes') and not cfg.get('route') and cfg['assets']['run_worker_first']
assert cfg['vars']==dict(STAGE="guest200",RELEASE="closed",SURVEY_ENABLED="0",BUILD_HASH=m['digest'])
assert cfg['d1_databases'][0]['database_id']=='00000000-0000-0000-0000-000000000000'
assert cfg['ratelimits'][0]['simple']==dict(limit=90,period=60)
files={}
for f in p.rglob('*'):
    assert not f.is_symlink()
    if not f.is_file():continue
    key=f.relative_to(p).as_posix()
    if key in ('manifest.json','wrangler.example.json','audit.csv','sources.json'):continue
    data=f.read_bytes()
    files[key]=hashlib.sha256(data).hexdigest()
    if key.startswith("site/"):
        assert len(data)<25*1024*1024
        assert not any(x in data.lower() for x in (b'fred.stlouisfed.org',b'stockanalysis.com',b'stern.nyu.edu',b'local_admin_key',b'cf-access-jwt-assertion',b'cloudflare_api_token',b'private key-----')),key
assert files==m['files'] and hashlib.sha256(json.dumps(files,sort_keys=True).encode()).hexdigest()==m['digest']
assert (p/'entry.mjs').read_text().endswith(','+json.dumps(m['noticeConfigured'])+');\n')
refs={r['자료키']:r for r in rows(inputs/'q546/rights/rights.csv')}
eco={r['ECOS 표']:r for r in rows(inputs/'q559/sources.csv')}
old=eco
eco=verified(old)
write('ecos.csv',list(eco['181Y002']),[x.values() for x in eco.values()])
audit=rows(p/'audit.csv')
assert len(audit)==len(set((r['문항'],r['방향']) for r in audit))==1676
priority=[];extra=[];totals=Counter();unique=set();prior=Counter();tableCounts=Counter();refCounts=Counter()
for r in audit:
    ts=r['표'].split();ks=r['추가 자료'].split()
    unique.add(r['코드'])
    tableCounts.update(ts);refCounts.update(ks)
    agencies={eco[t]['작성기관'] for t in ts}
    prior['미확정' if '181Y002' in ts else 'ECOS 외' if not ts else '한국은행 표만' if agencies=={'한국은행'} else '타기관 포함']+=1
    label='ECOS 외' if not ts else '미확정' if '작성기관 미확정' in agencies else '한국은행 표만' if agencies=={'한국은행'} else '타기관 포함'
    totals[label]+=1
    for k in ks:
        ref=refs[k]
        item=[r[x] for x in ['코드','기업','문항','방향']]+[k,ref['대상'],ref['확인수준'],ref['권장조치'],ref['대표근거URL']]
        extra.append(item)
        if ref['확인수준'] in ('제한','미확인'):priority.append(item)
    for t in ts:
        e=eco[t]
        if t=='181Y002':
            priority.append([r[x] for x in ['코드','기업','문항','방향']]+[t,e['표 이름'],'표본 조건 대조',e['다음 확인'],e['한국어']])
assert len(unique)==200 and tableCounts==read('sources.json')['tables'] and refCounts==read('sources.json')['external']
assert all(sum(int(x[k]) for x in rows(inputs/'q559/rights.csv'))==v for k,v in prior.items())
header=['코드','기업','문항','방향','자료키','대상','점검 분류','다음 확인','대표 출처']
write('rights.csv',header,priority)
write('external.csv',header,extra)
notes=dict(build=m['digest'],fileCount=len(files),siteCount=sum(k.startswith('site/') for k in files),
           noticeConfigured=m['noticeConfigured'],tableClassification=totals,
           companies=len(unique),extraDirections=sum(bool(r['추가 자료']) for r in audit),
           priorityCompanies=len({x[0] for x in priority}),priorityQuestions=len({x[2] for x in priority}),
           priorityDirections=len({(x[2],x[3]) for x in priority}),priorityLinks=len(priority))
print(json.dumps(notes,ensure_ascii=False))
