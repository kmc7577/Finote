"""Bank of Korea public sample API. Sequential reads, ten rows per page."""
import hashlib
import json
import time
import sys
from pathlib import Path
from collect import download

ROOT='https://ecos.bok.or.kr/api/'

def retrieve(dest,endpoint,query='',start=1,stop=None):
    path=dest/'ecos.json'
    cache=json.loads(path.read_text()) if path.exists() else {}
    name=endpoint+query
    rows=cache.setdefault(name, {})
    i=start
    while stop is None or i<=stop:
        if str(i) not in rows:
            url=f'{ROOT}{endpoint}/sample/json/kr/{i}/{i+9}'+query
            time.sleep(0.3)
            raw=download(url)
            result=json.loads(raw)
            if endpoint not in result:
                print(url,result,flush=True)
                break
            payload=result[endpoint]
            values=[{k:r[k] for k in ('STAT_CODE','STAT_NAME','ITEM_CODE','ITEM_NAME','CYCLE','START_TIME','END_TIME','TIME','DATA_VALUE','UNIT_NAME','SRCH_YN','ITEM_NAME1','ITEM_CODE1') if k in r} for r in payload['row']]
            rows[str(i)]={'total':payload['list_total_count'],'sha256':hashlib.sha256(raw).hexdigest(),'rows':values}
            temp=path.with_suffix('.part')
            temp.write_text(json.dumps(cache,ensure_ascii=False,separators=(',',':')))
            temp.replace(path)
        page=rows[str(i)]
        yield from page['rows']
        if i+10>page['total']: break
        i+=10

if __name__=='__main__':
    dest=Path(sys.argv[1])
    for endpoint,query in [('StatisticTableList',''),('StatisticItemList','/404Y014')]:
        for row in retrieve(dest,endpoint,query):
            if row.get('CYCLE') in ('A','M') or row.get('SRCH_YN')=='Y':
                print(row.get('ITEM_CODE') or row['STAT_CODE'],row.get('ITEM_NAME') or row['STAT_NAME'],row.get('CYCLE'),flush=True)
