"""Create a portable, offline evidence review. Keep arithmetic and archives outside the site."""
import json,html,csv,re,sys
from pathlib import Path
from collections import Counter
root=Path(__file__).resolve().parents[2]
out=Path(sys.argv[1])
read=lambda p:json.loads(p.read_bytes())
dossier=read(out/'dossier.json')
checks={(r['id'],r['sign']):r for r in read(out/'checked.json')}
before,after=({(r['id'],r['index']):r for r in read(o/'auto/scenarios.json')} for o in (Path(sys.argv[2]),out))
assert before.keys()==after.keys() and len(after)==5852
nr=0
for k,r in after.items():
    if r['pct']==before[k]['pct']:
        for field in ('salesWon','opWon','commonWon','value'):assert before[k][field]==r[field],(k,field)
    else:nr+=1
assert nr==86
def link(url,name):
    return '<a target="_blank" rel="noopener noreferrer" href="'+html.escape(url,quote=True)+'">'+html.escape(name)+'</a>'
def text(s):return html.escape(str(s))
def pair(r,x):
    return ' / '.join(f"{100*r['sign']*v:+.2f}%" for v in r[x])
def pp(t):return '미산출' if t is None else f"{t*100:.2f}%p"
def amt(x):
    return f'{x/1e12:+,.2f}조 원' if abs(x)>1e12 else f'{x/1e8:+,.2f}억 원'
def csvwrite(filename,rows):
    with (out/filename).open('w',encoding='utf-8-sig',newline='') as f:
        csv.writer(f).writerows(rows)
table=[['기업','코드','문항 ID','질문','방향','종전 두 보기','현재 두 보기','종전 민감도 %p','현재 민감도 %p','연도 제외 %p','처리','비교 개월','사용 구간','동방향 비중첩 구간','양쪽 사용','수치 자료','근거 수준','별도 대조','한계','확인 위치']]
impact=[['기업','코드','문항 ID','선택 번호(0부터)','기존 변화 %','새 변화 %','기존 매출 효과 원','새 매출 효과 원','기존 영업이익 효과 원','새 영업이익 효과 원','기존 한 주 효과 원','새 한 주 효과 원']]
cards=[]
for x in sorted(dossier,key=lambda x:(not x['target'],x['name'],x['id'],-x['sign'])):
    r=checks[x['id'],x['sign']]; proof=x['proof']; info=x['final']
    sign=x['sign']; k=x['id']; direction='상승' if sign==1 else '하락'
    t=[x['name'],x['code'],k,x['question'],direction,pair(r,'old'),pair(r,'pair'),
       *[round(r[v]*100,4) if r[v]!=None else '' for v in ['was','risk','block']],
       x['why'],info['horizon'],info['n'],info['ind'],'예' if info['pooled'] else '아니요',
       info['source'],proof['kind'],proof['finding'],info['limit'],proof['source']]
    table.append(t)
    links=[link('https://dart.fss.or.kr/dsaf001/main.do?rcpNo='+n,'DART '+n) for n in dict.fromkeys(re.findall(r'(?<!\d)\d{14}(?!\d)',proof['source']))]
    links += [link(u,'원문 '+str(i+1)) for i,u in enumerate(re.findall('https://[^\\s]+',proof['source']))]
    pairs=[]
    for i in (2+sign,2+2*sign):
        a,b=before[k,i],after[k,i]
        effects=[row[field]-after[k,2][field] for field in ['salesWon','opWon','value'] for row in (a,b)]
        impact.append([x['name'],x['code'],k,i,a['pct'],b['pct'],*effects])
        pairs.append(f"<tr><td>{b['pct']:+.2f}%</td><td>{amt(effects[1])}</td><td>{amt(effects[3])}</td><td>{effects[5]:+,.0f}원</td></tr>")
    cls=('changed ' if r['revised'] else '')+('risk ' if r['risk']>.1 else '')+('stress ' if (r['block'] or 0)>.1 else '')+('target' if r['target'] else 'ss')
    notice=('숫자 변경' if r['revised'] else '숫자 유지')+' · '+direction
    was=f"<s>{t[5]}</s> → " if r['revised'] else ""
    cite=re.sub(r'https://[^\s]+','',proof['source']).rstrip(' ·')
    cards.append(f''' <details class="{cls}"><summary>
    <span><b>{text(x['name'])}</b>　{notice}</span><span>{text(x['question'])}</span>
    <span class="numbers">{was}<b>{t[6]}</b></span>
    <span class="weak">한 건 제외　{pp(r['was'])} → <strong>{pp(r['risk'])}</strong>　한 해 제외　{pp(r['block'])}</span></summary>
    <section><small>{x['code']}　{text(k)}</small>
    <h3>어떤 숫자를 썼나요?</h3>{text(info['label'])} · {info['horizon']}개월 · {info['n']}구간 · {text(x['why'])}
    <p>{text(info['source'])}</p><h3>따로 확인한 사실 · {proof['kind']}</h3>{text(proof['finding'])}
    <p>{text(info['limit'])}</p><p class="weak">{text(cite)}</p>{' '.join(links)}
    <h3>이 답만 바꾼 경우</h3><div class="flow"><table><thead><tr><th>변화 폭</th><th>매출 등</th><th>영업이익</th><th>예상 한 주 가치</th></tr></thead><tbody>{''.join(pairs)}</tbody></table></div>
    <small>다른 답은 유지한 상태에서 기존 수준과 비교한 차이예요. 다른 답까지 바꾸면 효과가 달라져요.</small>
    </section></details>''')
csvwrite('comparison.csv',table)
csvwrite('effects.csv',impact)
content='''<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>나루 · Q5.20 변화 폭 대조표</title><style>
*{box-sizing:border-box}body{max-width:900px;margin:auto;font-family:system-ui,sans-serif;padding:24px 16px 60px;background:#f6f8fd;color:#11213a;line-height:1.65;word-break:keep-all;overflow-wrap:anywhere}h1{font-size:clamp(24px,4vw,36px);line-height:1.3;margin:12px 0}b,a,label{color:#194ec8}details,header{background:white;padding:18px;border-radius:16px;margin-bottom:10px;border:1px solid #dde4f3}strong{color:#215d54}.risk strong{color:#a73b06}span{display:block}summary{cursor:pointer;list-style:none}summary:before{content:'＋';float:right;font-weight:bold}details[open] summary:before{content:'−'}section{border-top:1px solid #dce3ef;margin-top:16px}p,.weak,small,s{color:#53637d}.weak,small{font-size:14px}h3{font-size:16px;margin-bottom:7px}nav{display:flex;gap:8px;flex-wrap:wrap}input,select{background:white;border:1px solid #bdcbe5;padding:11px;font:inherit;border-radius:12px;min-width:0;flex:1;color:inherit}input{flex:2;flex-basis:175px}select{flex-basis:154px}.numbers{margin:10px 0 4px;font-variant-numeric:tabular-nums}.flow{overflow:auto}table{width:100%;text-align:right;border-collapse:collapse;white-space:nowrap;font-size:14px}td,th{padding:7px;border-bottom:1px solid #dfe5ef}a{display:inline-block;margin-right:12px}#count{margin:12px 0;font-size:14px}@media(max-width:550px){table,tbody,td,tr{display:block}thead{position:absolute;clip-path:inset(100%);height:1px;overflow:hidden}tr{margin:10px 0}td{padding:3px}td:before{float:left;color:#516786}td:nth-child(1):before{content:"변화 폭"}td:nth-child(2):before{content:"매출 등"}td:nth-child(3):before{content:"영업이익"}td:nth-child(4):before{content:"예상 한 주 가치"}}.numbers s{display:inline-block}.numbers b{display:inline-block}</style>
<header><b>나루　/　Q5.20</b><h1>‘조금’과 ‘많이’ 사이</h1>
57개사 84문항에서 다시 확인한 상승·하락 87개 방향 중 43개의 숫자를 바꿨어요. 삼성전자 메모리 4개 방향은 별도예요.
<p>과거 사례를 하나씩 뺀 뒤 ‘많이’가 가장 크게 달라진 정도를 비교했어요. 10%p를 넘는 방향은 87개에서 47개로 줄었어요. 같은 해가 들어간 구간을 통째로 빼면 수정한 43개 중 27개는 여전히 10%p를 넘어요.</p>
<p>아래 두 숫자는 각각 작은 변화와 큰 변화예요. 회사 실적과 별도로 대조한 자료를 구분했어요. 시장 지표는 회사의 실제 가격이나 판매량과 다를 수 있어요. 항목을 누르면 근거와 계산이 열려요.</p>
<small>사업 확인은 제품이나 사업의 범위만 확인한 경우예요. 부분 근거는 기간·제품·단위 중 일부가 다르고, 직접 관측은 회사의 해당 항목을 확인한 경우예요. 이 구분은 별도 대조 자료에만 해당해요. 미산출은 연도 정보나 남는 구간이 부족한 경우예요.</small></header>
<nav><input id="q" type="search" placeholder="회사명, 제품, 종목코드" aria-label="문항 검색"><select id="filter" aria-label="선별 기준"><option value="target">중점 검토 87건</option><option value="changed">숫자 변경 43건</option><option value="risk">한 건 제외 시 10%p 초과</option><option value="stress">한 해 제외 시 10%p 초과</option><option value="ss">삼성전자 4건</option><option value="">전체</option></select></nav>
<div id="count" aria-live="polite"></div>'''+''.join(cards)+'''<script>
const search=document.getElementById("q"),sel=document.getElementById("filter");
function run(){let n=0;for(const el of document.querySelectorAll('details')){
el.hidden=!!((sel.value&&!el.classList.contains(sel.value))||!el.textContent.toLowerCase().includes(search.value.trim().toLowerCase()));if(!el.hidden)n++;}
document.getElementById('count').textContent=n+'건';}
search.oninput=()=>{sel.value='';run()};sel.onchange=run;run()
</script></html>'''
(out/'NARU-Q520.html').write_text(content)
print('scenario matches',len(before)-nr,'revised rates',nr,'sides',len(cards))
