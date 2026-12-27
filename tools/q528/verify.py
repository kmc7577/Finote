"""Independent completeness checks against frozen review and live studies. No writes."""
import csv
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

ROOT=Path(__file__).resolve().parents[2]


def read(path):
    return json.loads(path.read_bytes())


def check(ok, note):
    if not ok:
        raise ValueError(note)


def rows(folder,name):
    with (folder/(name+'.csv')).open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))


def verify(engine,folder,reference,current):
    n=839 if current else 836
    stats=read(folder/'summary.json')
    cat=read(ROOT/'landing/lib/active-catalog.json') if current else {
        r['코드']:dict(digest=r['버전'],questions=int(r['실적'])) for r in rows(reference,'issuers')}
    companies=rows(folder,'issuers')
    check(len(companies)==len(cat)==200 and {r['코드'] for r in companies}==cat.keys(),'companies')
    qids=set()
    peer={}
    for r in companies:
        k=r['코드']
        file=engine/'studies'/(k+'-'+cat[k]['digest']+'.json')
        study=read(file)
        check(r['파일해시']==hashlib.sha256(file.read_bytes()).hexdigest() and r['공개']=='보류',k)
        check(study['inputDigest']==r['버전'] and len(study['questions'])==int(r['문항수']),k)
        check(r['기준공시'].split(' | ')==study['engineReceipts'],k)
        for q in study['questions']:
            qids.add((k,q['id']))
        for key,v in study['peerProfile']['methods'].items():
            peer[k,key]=len(v['dates'])
    q=rows(folder,'questions')
    d=rows(folder,'directions')
    check(len(qids)==len(q)==n and qids=={(r['코드'],r['문항ID']) for r in q},'questions')
    check(len(d)==n*2 and {(r['코드'],r['문항ID'],r['방향']) for r in d}==
          {(k,i,s) for k,i in qids for s in ['상승','하락']},'directions')
    methods=rows(folder,'peers')
    check(len(methods)==600 and {(r['코드'],r['평가법']) for r in methods}==
          {(k,f) for k in cat for f in ['per','pbr','per-normal']},'peers')
    check(len(peer)==357 and peer=={(r['코드'],r['평가법']):int(r['공통월수']) for r in methods if r['배수근거']},'peer coverage')
    old={(x['문항ID'],x['방향']):x for x in rows(reference,'directions')}
    refs={x['참조'] for x in rows(folder,'evidence')}
    for r in d:
        k=(r['문항ID'],r['방향'])
        if k in old:
            check(old[k]['출처'].split(' · 반대 방향')[0]==r['근거표시'] and
                  old[k]['채택']==r['채택'],k)
        else:
            check(current and r['변경']=='신규' and r['조건키'] in ['fed','bok'],k)
        check(r['원주소또는표정보'] and r['산정'] and (not r['원장참조'] or r['원장참조'] in refs),k)
        check((r['채택']=='방향별 검토')==bool(r['별도대조']),k)
        check('rcpNo=00000000001287' not in str(r),k)
    check(sum(r['보정47']=='해당' for r in d)==47,'47')
    check(Counter(r['채택']for r in d)=={'기본':len(d)-255,'대체':164,'방향별 검토':91},'branch')
    check(len(rows(folder,'research'))==115,'broker')
    terms={x['조건키'] for x in rows(folder,'rights')}
    for path in folder.glob('*.csv'):
        for r in rows(folder,path.stem):
            for key,v in r.items():
                check(not re.search(r'(^\s*[=+@-]|[?&](?:token|key|api_?key|crtfc_key|serviceKey)=)',v,re.I),key)
                if key.endswith('조건키') and v:
                    check(set(v.split(' | '))<=terms,(key,v))
                for url in re.findall(r'https?://[^\s]+',v):
                    check(bool(urlsplit(url).hostname) and not urlsplit(url).username,url)
    metadata=rows(folder,'sources')
    check(len(metadata)==31 and sum(x['작성기관']=='공란' for x in metadata)==6,'ECOS')
    check(sum('other' in x['조건키'] for x in d)==363 and sum('unknown' in x['조건키'] for x in d)==449,'author')
    check(stats['공개승인']==0 and len(stats['주식수재확인'])==(0 if current else 3),'status')
    print(stats['대상'],len(companies),len(q),len(d),len(peer),'대조 완료 · 외부 제공 보류')


if __name__=='__main__':
    base,new,dest=map(Path,sys.argv[1:])
    reference=dest.parent.parent/'q527/review'
    verify(base,dest,reference,False)
    verify(new,dest/'current',reference,True)
    fonts=rows(dest,'fonts')
    check(len(fonts)==377 and all(x['저작권고지']=='True' and 'OFL' in x['허락주소'] for x in fonts[:-1]),'font names')
    print('웹 글꼴 376개 및 PDF용 파일 1개 고지 필드 점검')
