"""Build the reviewed 471820 override from local, read-only snapshots. Never publish the output."""
from pathlib import Path
import json, gzip, sqlite3, sys, statistics, math
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'monthly'))
from recovery import compare, require

def load(p):
    return json.loads(p.read_bytes())

def run(root):
    code='471820'
    universe=load(root/'naru-q313/source-map.json')
    group=load(root/'naru-q313/selected.json')[code]['peers']
    require(len(universe)==2446 and group==['357230','270870','377220'], 'review company universe')
    for c,receipt in zip([code,*group],['20260629000325','20260323001535','20260320001416','20260323001651']):
        require(universe[c]['receipt']==receipt,'unexpected filing')
    # TTM parent income signs survive a share consolidation. Do not add unlike EPS.
    def income(suffix,rc):
        path=root/f'naru-peer39/dart/detail/377220-{suffix}-CFS.gz'
        with gzip.open(path) as f:
            rows=[r for r in json.load(f)['list'] if r['rcept_no']==rc and
                  r['sj_div'] in ('IS','CIS') and r['account_id']=='ifrs-full_ProfitLossAttributableToOwnersOfParent']
        require(len(rows)==1,'unverified minority allocation')
        return rows[0]
    annual=int(income('2025-11011','20260323001651')['thstrm_amount'])
    for period,receipt in [('11012','20260814002292'),('11014','20261116000530')]:
        interim=income('2026-'+period,receipt)
        ttm=annual+int(interim['thstrm_add_amount'])-int(interim['frmtrm_add_amount'])
        require(ttm<0,'revisit peer suitability')
        print(receipt,'TTM parent income',ttm,file=sys.stderr)
    base=root/'naru-q327'
    old=load(base/'web-profiles.json')[code]
    require(old['peers']==group and old['basisMonth']=='202611','snapshot')
    path=base/'collector/final/full-batch.sqlite'
    with sqlite3.connect(path.resolve().as_uri()+'?mode=ro&immutable=1',uri=True) as db:
        state=json.loads(db.execute('select content from current_state where id=1').fetchone()[0])
        require(db.execute('select count(*) from bundles where version=?',(old['snapshot'],)).fetchone()[0]==1,'bundle')
    members=[code,*group[:2]]
    observations=[r for r in load(base/'audit/months.json') if r[0]==code]
    rows={(r[1],r[3]):r for r in observations}
    require(len(rows)==240 and len(state['calendar'])==60,'calendar')
    out={}
    for method in ('per','pbr'):
        series=[state['series'][c][method].copy() for c in members]
        if method=='per':
            all_firms=compare(series+[state['series'][group[-1]][method]],state['calendar'],None)
            require(all_firms is None,'old group should take priority')
        full=compare(series,state['calendar'],None)
        # Avoid crossing the switch from standalone to consolidated earnings.
        for values in series:
            for t in list(values):
                if t<'20260630': del values[t]
        m=compare(series,state['calendar'],None)
        for c,values in zip(members,series):
            for t in m['dates']:
                row=rows[c,t]
                require(row[7]=='CFS' and row[5][:8]<t,'period/scope')
                if method=='per':
                    require(math.isclose(row[8],values[t]),'PIT ratio')
        medians=[statistics.median(s[t] for t in m['dates']) for s in series]
        require(medians==[m['own'],*m['values']],'multiple median')
        def blend(x): return .4*x['own']+.3*sum(x['values'])
        print(method,'unrestricted',full['common'],blend(full),'aligned',m['common'],blend(m),file=sys.stderr)
        m['warning']+=' 연결 실적을 함께 확인한 시점만 썼어요. 본사 실적을 그룹 전체의 대략적인 기준으로 봤어요.'
        out[method]=m
    require(out['per']['dates']==['20260831','20260930','20261030'],'independent PER window')
    return dict(origin=old['snapshot'],members=members,methods=out)

if __name__=='__main__':
    print(json.dumps(run(Path(sys.argv[1])),ensure_ascii=False))
