"""Reconstruct the wide pairs before spacing. Company and market series may differ by sign."""
from pathlib import Path
import json
import statistics
import sys
from functools import lru_cache

root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/'tools/q55'))
from verify import windows

def load(path):
    return json.loads(path.read_bytes())

@lru_cache
def sources(folder):
    movements=load(root/'tools/q54/observed.json')
    products={r['id']:r for r in load(root/'tools/q512/series.json')}
    panels={r['id']:r for p in ['main','quarter','a/series','b/series','c/series'] for r in load(folder/(p+'.json'))}
    return movements,products,panels

def reconstruct(folder,q,sign,source):
    c=q['calibration']
    obs,series,panels=sources(folder)
    if source.get('series') and source['series']!='schedule':
        return None
    if c['version']=='Q5.4':
        moves=[m['rate'] for m in obs[q['id']]['moves']]
    elif c['version']=='Q5.5':
        moves=[x for _,x in windows(panels[c['reference']])]
    elif c['version']=='Q5.10':
        r=series[q['id']]
        assert r['axis']=='price'
        v=r['price']
        moves=[b/a-1 for a,b in zip(v,v[2:])]
    elif c['version']=='Q5.15':
        # Same six disclosed revenue and producer index inputs as tools/q517/four.cjs.
        assert q['id']=='273640-q515-low-volume'
        v=[a/b for a,b in zip([1185712,1304186,1363725,2459817,1493938,2258126],[100,102.19,105.52,106.88,109.21,108.96])]
        moves=[b/a-1 for a,b in zip(v,v[2:])]
    else:
        assert q['id']=='094820-Y29-5'
        return (7/21,14/21),[]
    side=[abs(x) for x in moves if x*sign>0]
    assert len(moves)==c['n'] and len(side)==c['up' if sign>0 else 'down']
    selected=side if sign not in c.get('pooled',[]) else [abs(x) for x in moves]
    a,_,b=statistics.quantiles(selected,method='inclusive')
    return (a,b),selected
