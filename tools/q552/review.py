"""Private comparison. Uses locally reviewed product/financial records only."""
from pathlib import Path
from html import escape as esc
import csv,json,math,sys

root=Path(sys.argv[1])
read=lambda f:json.loads((root/f).read_bytes())
items=read('evidence/candidates.json')
old={(r['id'],r['direction']):r for r in csv.DictReader((root/'evidence/comparison.csv').open(encoding='utf-8-sig'))}
moves={(r['id'],r['index']):r for r in json.loads(Path(sys.argv[2]).read_bytes())}
assert __debug__ and len(items)==38 and len(old)==20 and len(moves)==40
out=['''<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'">
<title>나루 · 26문항 근거와 실적 비교</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;max-width:850px;padding:30px 5% 60px;color:#152443;background:#f4f7fc;font:16px/1.62 system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere}
b,a{color:#194ec9} h1,h2{letter-spacing:-.045em;line-height:1.3}h1{font-size:1.8rem}h2{margin-top:2em;font-size:1.27rem}
details{background:#fff;border-radius:15px;padding:1rem;margin:.75rem 0}summary{cursor:pointer;font-weight:700} summary span{color:#1551c2;font-size:.9em}summary small{display:block;font-weight:500;margin-top:.4rem}p{margin:.72em 0}
aside{background:#eaf0ff;padding:.8rem;border-radius:12px;margin:.6rem 0}small{color:#485773;font-size:.9em}.hold span{color:#93470b}a{margin-right:1em}nav{display:flex;flex-wrap:wrap;gap:.2em}
@media print{body{padding:0}details{break-inside:avoid}}
</style>
<b>나루　/　내부 검토　·　Q5.47–52</b><h1>같은 답을 새 근거로 계산하면?</h1>
<p>16개사 26문항에서 교체 검토가 필요한 38개 방향을 살펴봤어요. 상승과 하락을 따로 봤고, 원래 질문과 계산값은 유지했어요.</p>
<aside><b>20방향은 계산 후보</b>　직접 근거 2개, 대리 지표 18개예요. 12개는 기간이 겹치지 않는 관측이 세 건 미만이라 특히 주의해야 해요.<br><b>18방향은 보류</b>　근거가 부족한 부분은 비워 뒀어요.</aside>
<p>질문을 펼치면 기존 폭과 후보 폭을 비교할 수 있어요. 다른 답은 모두 기준 상태로 두었어요. 매출과 영업이익은 기준 대비 변화액, 예상 한 주 가치는 계산 결과예요. 후보의 적합성이나 외부 이용 허가를 뜻하지 않아요.</p>''']
site=Path(__file__).resolve().parents[2]/"landing"
catalog=json.loads((site/"lib/active-catalog.json").read_bytes())
names=dict.fromkeys(r['name'] for r in items)
assert len(names)==16 and len({r['id'] for r in items})==26
out+=['<nav>'+''.join(f'<a href="#c{i}">{esc(name)}</a>' for i,name in enumerate(names))+'</nav>']
for no,name in enumerate(names):
    out.append(f'<h2 id="c{no}">{esc(name)}</h2>')
    for r in (r for r in items if r['name']==name):
        active=r['status']=='candidate'
        o=old.pop((r['id'],r['direction']),None)
        assert bool(o)==active
        code=r['code']
        study=json.loads((site/'public/engine/studies'/(code+'-'+catalog[code]['digest']+'.json')).read_bytes())
        rates=next(q['calibration']['rates'] for q in study['questions'] if q['id']==r['id'])
        up=r['direction']=='up'
        flag='상승' if up else '하락'
        status='후보 · '+r['strength'] if active else '보류'
        out.append(f"""<details class="{'trial' if active else 'hold'}"><summary><span>{flag}　{esc(status)}</span><br>{esc(r['question'])}
        <small>{esc(r['driver'])} · {esc(r['base'])} → {esc(r['target'])}</small></summary>""")
        out.append(f"<p>{esc(r['reason'])}</p><small>{esc(r['scope'])}</small>")
        if active:
            out.append(f"<p>같은 방향 {r['directionCount']}건 중 기간이 겹치지 않는 관측 {r['nonoverlapCount']}건</p>")
        for k,i,label in zip(('Small','Large'),(3,4) if up else (1,0),('조금','많이')):
            prev=rates[i]*100
            if active:assert math.isclose(prev,float(o['current'+k+'Pct']))
            if not active:
                out.append(f'<p>{label}　기존 {prev:+.2f}% · 후보 미산정</p>')
                continue
            x=moves.pop((r['id'],i))
            assert math.isclose(prev,x['oldPct']) and math.isclose(x['pct'],r[k.lower()+'Pct'])
            delta=lambda col,v:(x[col][v]-x['base'][v])/1e8
            assert abs(delta('now','salesWon')-r[k.lower()+'DeltaEok'])<1e-6
            out.append(f"""<aside><b>{label}　{prev:+.2f}% → {x['pct']:+.2f}%</b><br>
            매출　{delta('old','salesWon'):+,.2f} → {delta('now','salesWon'):+,.2f}억 원<br>
            영업이익　{delta('old','opWon'):+,.2f} → {delta('now','opWon'):+,.2f}억 원<br>
            예상 한 주 가치　{x['old']['value']:,.0f} → {x['now']['value']:,.0f}원</aside>""")
        out.append('<p>'+esc(r['limit'] or '')+'</p><small>'+esc(r['id'])+' · '+esc(r['source'] or '')+'<br>'+esc(r['rights'] or '')+'</small><p>')
        for n,link in enumerate(r['links'],1):
            assert link.startswith(('https://','http://'))
            out.append(f'<a href="{esc(link)}" target="_blank" rel="noreferrer noopener">근거 {n}</a>')
        out.append('</p></details>')
assert not old and not moves
with Path(sys.argv[3]).open('x') as f:f.write('\n'.join(out)+'</html>')
