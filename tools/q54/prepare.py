"""Pack derived statistics and proxy references. Contains no private market profiles."""
from pathlib import Path
from extend import extend
import sys,json
HERE=Path(__file__).parent
def read(f):
    return json.loads(f.read_text())
def save(name,x):
    (HERE/name).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def run(out):
    panels={}
    for file in ['prices','matched','sold']:
        rows=read(out/(file+'.json'))
        assert not set(panels).intersection(rows)
        panels.update(rows)
    cat=read(Path('landing/lib/q4-catalog.json'))
    alt=read(Path('landing/lib/study-catalog.json'))
    questions={}
    for k in cat:
        ver=alt[k]['focus'] if k in alt else cat[k]
        d=read(Path('landing/out/engine')/('studies' if k in alt else 'products')/(k+'-'+ver['digest']+'.json'))
        questions.update({q['id']:q for q in d['questions']})
    assert not panels.keys()-questions.keys(),panels.keys()-questions.keys()
    proxies={}
    for group in [v.get('candidates',[]) for v in read(HERE/'short.json').values()]+list(read(HERE/'extra.json').values())+list(read(HERE/'extra2.json').values()):
        for row in group:
            key=row['proxy']
            q=questions[key]
            assert q['axis']==row['axis'] or {q['axis'],row['axis']}=={'price','spend'}
            c=q['calibration']
            assert c['parts']==1 and c['horizon']==24,(key,c)
            proxies[key]=c
    proxies['012330-A28-01-total']=questions['012330-A28-01-total']['calibration']
    save('proxies.json',proxies)
    save('observed.json',extend(out,panels))
if __name__=='__main__':run(Path(sys.argv[1]))
