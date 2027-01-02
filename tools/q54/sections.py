"""Prepare private table coordinates for sold.py. Default: offline. Only use existing FY25 archives."""
from pathlib import Path
import json,gzip,re,sys
from bridge import read_archive,read,selected_sections,section_tables,compact,as_section,viewer_sections
from public_sections import fetch,DART

SALES='20230525000309 20230331000177 20230323001562 20230316000818 20230315000988 20230316001213 20230308000675 20240327001206 20240321000705 20230323000970 20230314000085'.split()
def view(doc):
    for t,h in selected_sections(doc):
        if not re.search(r'주요\s*제품|매출\s*및\s*수주',h):
            continue
        for tb in section_tables(t,h):
            title=('P' if '주요' in h else 'Q')+str(tb.index)
            yield title,[tb.caption[-85:],*['|'.join(compact(z) for z,n in row) for row in tb.grid]]

def prepare(archive,out):
    cache=out/'history/sections'
    for rc in SALES:
        index=fetch(DART+rc,cache/f'{rc}-index.html.gz','--fetch' not in sys.argv)
        _,url=viewer_sections(index,rc)['sales']
        fetch(url,cache/f'{rc}-sales.html.gz','--fetch' not in sys.argv)
    latest={}
    past={}
    for k in read(Path('landing/lib/q4-catalog.json')):
        rec=read(Path('landing/q31',k+'.json'))['receipt']
        _,doc=read_archive(archive/(rec+'.zip'),k,rec)
        latest[k]=dict(view(doc))
    for file in (out/'history').glob('*.json'):
        row=read(file)
        k,rc=row['filing'][:2]
        if row['status']!='ok':continue
        def get(post):
            return gzip.decompress((cache/(rc+'-'+post+'.html.gz')).read_bytes())
        t,_=viewer_sections(get('index'),rc)['products']
        past[k]=dict(view(as_section(get('products'),t,'')))
    for name,obj in [('tables',latest),('past',past)]:
        (out/(name+'.json')).write_text(json.dumps(obj,ensure_ascii=False))

if __name__=='__main__':
    prepare(Path(sys.argv[1]),Path(sys.argv[2]))
