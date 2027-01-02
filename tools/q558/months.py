"""Cross-check the retained exclusions against the current product. No imputation."""
import csv
import json
import sys
from collections import Counter
from pathlib import Path

def run(months,out):
    def rows(src):
        with src.open(encoding="utf-8-sig") as f:return list(csv.reader(f))[1:]
    peer={r[0]:r for r in rows(out/'peer.csv')}
    roster=json.loads(Path("landing/lib/active-catalog.json").read_bytes())
    reasons=[r for r in rows(months) if r[0] in peer]
    assert len(peer)==8 and len({(r[0],r[3]) for r in reasons})==len(reasons)==480
    details=[]
    for c,record in peer.items():
        doc=json.loads(Path("landing/public/engine/studies",c+'-'+roster[c]['digest']+'.json').read_bytes())
        p=doc['peerProfile']
        names=dict(zip([c,*p['peers']],[doc['name'],*p['names']],strict=True))
        counts,sole=Counter(),Counter()
        dates=[]
        for issuer,_,method,dt,old,recheck,reason in reasons:
            if issuer!=c:continue
            assert method==doc['recommended'] and old==recheck
            if recheck=='1':
                assert not reason
                dates.append(dt)
                continue
            if c=='471820' and dt<'20260630':
                reason='대상 기간 밖'
            causes=reason.split(' / ')
            for entry in causes:
                who,why=entry.split(' ',1) if entry!='대상 기간 밖' else (c,entry)
                assert who in names
                counts[who,why]+=1
                if len(causes)==1:sole[who,why]+=1
        assert dates==record[5].split() and sum(1 for r in reasons if r[0]==c)==60
        for (who,why),value in counts.most_common():
            details.append([c,doc['name'],len(dates),who,names[who],why,value,sole[who,why]])
    for dest,header,items in [
        ('months','코드 회사 방식 일자 기존 재검사 기존제외기록',reasons),
        ('causes','코드 회사 공통월수 관련코드 관련회사 제외사유 해당월수(중복) 단독사유월수',details)]:
        with (out/(dest+'.csv')).open('w',encoding='utf-8-sig',newline='') as f:
            csv.writer(f).writerows([header.split(),*items])
    print('Checked',len(reasons),'months. Most frequent sole exclusions:')
    for row in sorted(details,key=lambda r:-r[-1])[:8]:print(*row)
if __name__=='__main__':
    if not __debug__:raise SystemExit('Enable assertions')
    run(*map(Path,sys.argv[1:]))
