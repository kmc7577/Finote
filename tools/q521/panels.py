"""Extract just the calendar endpoint changes used by Q5.20. No raw filings."""
from pathlib import Path
import sys,json
from compare import ROOT,read,save
sys.path.insert(0,str(ROOT/'tools/q519'))
from source import sources,windows

def changes(q,folder):
    k=q['id']
    c=q['calibration']
    obs,series,panels=sources(folder)
    if c['version']=='Q5.4':
        return [(int(m['end'][:4]),m['rate']) for m in obs[k]['moves']]
    if c['version']=='Q5.5':
        return list(windows(panels[c['reference']]))
    if c['version']=='Q5.10':
        v=series[k]['price']
        start=2019
    else:
        assert k=='273640-q515-low-volume'
        v=[a/b for a,b in zip([1185712,1304186,1363725,2459817,1493938,2258126],[100,102.19,105.52,106.88,109.21,108.96])]
        start=2020
    return [(y,b/a-1) for y,(a,b) in enumerate(zip(v,v[2:]),start+2)]

def extract(prior,build,market,folder):
    cat=read(ROOT/'landing/lib/q520-catalog.json')
    market=read(market)
    panels={}
    for r in read(prior/'dossier.json'):
        if not r['target'] or r['final']['risk']<=.10:continue
        code=r['code'];k=r['id']; s=r['sign']
        q=next(q for q in read(build/'engine/studies'/f"{code}-{cat[code]['digest']}.json")['questions'] if q['id']==k)
        c=q['calibration']
        series=r.get('series')
        data=panels.setdefault(series or k,dict(horizon=c['horizon'],targets=[],changes=(
            [(t//12-1,x) for t,x in market[series]['observations']] if series else changes(q,folder))))
        data['targets'].append([k,s])
    save(Path(__file__).with_name('panels.json'),panels)

if __name__=='__main__':extract(*map(Path,sys.argv[1:]))
