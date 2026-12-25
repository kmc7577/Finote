"""Fetch only missing historical product sections identified in the offline pass."""
from pathlib import Path
import csv,sqlite3,sys,json,shutil
from urllib.error import HTTPError,URLError
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'q4data'))
from public_sections import receive,etree

def read(file):
    with open(file,encoding='utf-8-sig') as f:
        return list(csv.DictReader(f))
if __name__=='__main__':
    old,db,out=map(Path,sys.argv[1:4])
    cache=out/'sections'
    cache.mkdir(exist_ok=True,parents=True)
    prior=read(old/'candidates.csv')
    selected={r['code'] for r in prior if 'selling_price' in r['kinds']}-{ '005930','271560'}
    review={r['code'] for r in read(old/'calibration.csv') if r['metric']=='price'}
    codes={k for k,v in json.loads(Path('landing/lib/study-catalog.json').read_text()).items() if v['focus']['questions']<4}
    db=sqlite3.connect(db.resolve().as_uri()+'?mode=ro',uri=True)
    jobs={}
    for row in db.execute("""SELECT code,receipt,filed_date,period_ym,revision FROM filings
         WHERE period_ym in ('2022-12','2021-12') and filed_date<='2026-12-22'
         AND report_type='사업보고서' ORDER BY filed_date, receipt"""):
        if row[0] in selected:
            jobs[row[0]]=row
    db.close()
    for src in old.glob('public-*/public-cache/*.gz'):
        if not (cache/src.name).exists():shutil.copyfile(src,cache/src.name)
    for code in sorted(jobs,key=lambda k:(k not in codes,k not in review,k)):
        row=jobs[code]
        if shutil.disk_usage(out).free < 40000000:break
        try:
            facts,candidates=receive(*row,cache,['products'], '--offline' in sys.argv)
            result={'status':'ok','facts':facts,'candidates':candidates}
        except (HTTPError,URLError,TimeoutError,ValueError,etree.XMLSyntaxError) as exc:
            result={'status':getattr(exc,'code',type(exc).__name__)}
        (out/(code+'.json')).write_text(json.dumps(dict(result,filing=row),ensure_ascii=False,default=str))
        print(code,row[1],result['status'],len(result.get('candidates',[])),flush=True)
        if result['status'] in (401,403,429,503):break
