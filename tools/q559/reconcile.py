"""Reconcile the local pack against protected source cards, fail closed on changes."""
import json, csv, sys, gzip, tempfile, runpy
from pathlib import Path
from collections import Counter

def read(path):
    return json.loads(path.read_bytes())

def run(root,work,out):
    credits=root/'q552/credits'
    cards=json.loads(gzip.decompress((credits/'questions.json.gz').read_bytes()))
    assert cards['internal'] and cards['releaseApproved'] is False
    tables=read(credits/'meta.json')['tables']
    pack=work/'pack'
    files=pack/'site/engine/studies'
    before='41865161316e11c7'
    after='e83ee9ab94c46765'
    old=read(Path('landing/public/engine/studies')/f'002390-{before}.json')
    new=read(files/f'002390-{after}.json')
    assert old['questions']==new['questions']
    assert old['peerProfile']['peers']==new['peerProfile']['peers']
    assert not (files/f'002390-{before}.json').exists()
    c,=[i for i in cards['companies'] if i['code']=='002390']
    assert c['version']==before and c['methods']['pbr']['count']==1
    c['version']=after
    c['methods']['pbr']['warning']=new['peerProfile']['methods']['pbr']['warning']
    c['methods']['pbr'].update(first='20261030',count=2)
    for card in cards['companies']:
        data=read(files/(card['code']+'-'+card['version']+'.json'))
        for key,item in card['methods'].items():
            m=data['peerProfile']['methods'][key]
            assert (item['count'],item['first'],item['last'])==(m['common'],m['dates'][0],m['dates'][-1])
    with tempfile.TemporaryDirectory() as tmp:
        updated=Path(tmp)/'local.gz'
        updated.write_bytes(gzip.compress(json.dumps(cards).encode()))
        runpy.run_path('tools/q558/rights.py')['run'](updated,pack,out)
    for lang in ('kr','en'):
        meta,=read(work/(lang+'.json'))['StatisticTableList']['row']
        assert meta['STAT_CODE']=='181Y002' and not meta['ORG_NAME']
    with (out/'tables.csv').open(encoding='utf-8-sig') as f:
        rows=list(csv.reader(f))[1:]
    assert len(rows)==19 and {r[0] for r in rows}<=set(tables) and len(tables)==31
    with (out/'sources.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f)
        w.writerow(['ECOS 표','표 이름','작성기관','회사 수','방향 수(중복)','조회일 공란','다음 확인','한국어','영문'])
        for k,n,uses,missing,_ in rows:
            t=tables[k]
            note='작성기관 확인' if k=='181Y002' else '출처 표시와 조회일 대조' if t['owner']=='한국은행' else '원작성기관별 가공 및 재배포 조건 대조'
            w.writerow([k,t['title'],t['owner'],n,uses,missing,note,t['kr'],t.get('en','')])
    with (work/'review480.csv').open(encoding='utf-8-sig') as f:
        months=list(csv.reader(f))[1:]
    assert len(set((r[0],r[3]) for r in months))==len(months)==480
    assert set(Counter(r[0] for r in months).values())=={60}
    assert [(r[0],r[3],r[4],r[5]) for r in months if r[4]!=r[5]]==[('002390','20261030','0','1')]
    for code,method in set((r[0],r[2]) for r in months):
        item,=files.glob(code+'-*.json')
        dates=read(item)['peerProfile']['methods'][method]['dates']
        assert sorted(r[3] for r in months if r[0]==code and r[5]=='1')==dates
    print('480 reviewed periods. 19 active question tables of 31 ECOS metadata records. Release NOT approved.')
if __name__=='__main__':
    if not __debug__:raise SystemExit('Assertions required')
    run(*map(Path,sys.argv[1:]))
