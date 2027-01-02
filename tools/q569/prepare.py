"""Build only. Never create a route or publish. Requires protected local inputs."""
import json,csv,gzip,html,sys,os,re,shutil,hashlib,subprocess
from pathlib import Path
from collections import Counter
from credits import verified,BOK_URL
if not __debug__:raise SystemExit("Assertions required")
out=Path(sys.argv[1]).resolve()
inputs=Path(os.environ['NARU_Q569_INPUTS']).resolve()
assert os.environ.get("NEXT_PUBLIC_NARU_BETA")=="1"
private=sys.argv[2:]==['--pages-private']
assert (os.environ.get("NEXT_PUBLIC_NARU_PRIVATE")=="1")==private
assert os.environ.get("NEXT_PUBLIC_NARU_CONTACT")
assert not out.exists()
subprocess.run(["node","tools/q557/prepare.mjs",str(out)],check=True)
site=out/'site'
local=sys.argv[2:]==['--local']
assert local or private or len(sys.argv)==2
cfg=json.loads((out/'wrangler.json').read_bytes())
(out/'wrangler.json').unlink()
def dump(p,data):p.write_text(json.dumps(data,ensure_ascii=False,indent=2))
def read(p):return json.loads(p.read_bytes())
def rows(p):
    with (inputs/p).open(encoding='utf-8-sig') as f:return list(csv.DictReader(f))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def copy(a,b):shutil.copyfile(a,b)
privacy=(site/'privacy/index.html').read_text()
assert "개인정보 처리방침" in privacy and os.environ["NEXT_PUBLIC_NARU_CONTACT"] in privacy
assert ("비공개 테스트에는" in privacy)==private
assert ("로그인이나 설문" in privacy)!=private
assert ("로그인 없이" in (site/'index.html').read_text())!=private
catalog=read(Path("landing/lib/active-catalog.json"))
cards=json.loads(gzip.decompress((inputs/'q552/credits/questions.json.gz').read_bytes()))
meta={v["ECOS 표"]:v for v in rows("q559/sources.csv")}
meta=verified(meta)
refs={v["자료키"]:v for v in rows("q546/rights/rights.csv")}
assert len(meta)==19 and len(catalog)==200 and len(cards['companies'])==200
dst=site/'sources'
dst.mkdir()
copy('tools/q569/plex-ofl.txt',dst/'plex-ofl.txt')
copy('dist/report-assets/FONT-LICENSE.txt',dst/'pdf-license.txt')
esc=html.escape
content=['''<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>나루 · 자료 출처</title>
<style>body{color:#192339;max-width:46rem;margin:auto;padding:1.2rem 5% 3rem;font:1rem/1.65 system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere}
a{color:#1248cc;text-underline-offset:4px}summary{padding:.8rem 0;font-weight:650;cursor:pointer}details{border-bottom:1px solid #dee4ed}h1{font-size:1.7rem}h2{font-size:1.22rem;margin-top:2rem}p{margin:.6rem 0}ul{padding-left:1.2rem}small{color:#4a596e}</style>
<main><a href="/analyze/">기업분석으로</a><h1>어떤 자료를 참고했나요?</h1>
<p>실적은 <a rel="noreferrer" href="https://opendart.fss.or.kr/">금융감독원 OpenDART</a>의 기업 공시를 사용해요. 비교 배수에는 <a rel="noreferrer" href="https://www.data.go.kr/data/15094808/openapi.do">금융위원회 주식시세정보</a>의 한국거래소 자료와 공시를 활용해요. 나루가 과거 월말 자료를 가공한 값이에요.</p>
<p>판매량과 가격을 직접 확인하기 어려울 때는 <a rel="noreferrer" href="https://ecos.bok.or.kr/">한국은행 ECOS</a> 등의 시장 통계도 참고해요. 나루가 추정한 변화 폭은 개별 회사의 실측치나 통계 작성기관의 전망과 다를 수 있어요.</p>
<p>한 주 가치는 내 답에 따른 연습 결과예요. 나루는 종목 매매를 권하거나 개인별 투자 상담을 하지 않아요.</p>
<h2>기업별 근거</h2><p>브라우저의 ‘페이지에서 찾기’로 이름이나 종목코드를 검색하세요.</p>''']
audit=[];uses=Counter();other=Counter();n=0;missing=0;seen=set()
for c in sorted(cards['companies'],key=lambda x:x['name']):
    code=c['code']
    assert code not in seen and code in catalog
    seen.add(code)
    version=catalog[code]['digest']
    study=read(site/'engine/studies'/f'{code}-{version}.json')
    assert study['name']==c['name'] and study['code']==code and study['inputDigest']==version
    qs={q['id']:q for q in study['questions'] if q['active']}
    assert set(qs)==set(q['id'] for q in c['questions'])
    ids=set();external=set();dates=set();miss=0
    for q in c['questions']:
        original=qs[q['id']]
        assert original['question']==q['question']
        for d,indices in [('up',(3,4)),('down',(1,0))]:
            side=q[d];n+=1
            assert side['pct']==[original['calibration']['rates'][i]*100 for i in indices]
            ids.update(side['tables']);external.update(side['external'])
            uses.update(set(side['tables']));other.update(set(side['external']))
            if side['retrieved']:dates.add(side['retrieved'])
            else:miss+=1
            audit.append([code,c['name'],q['id'],d,' '.join(side['tables']),' '.join(side['external']),side['retrieved'] or '미확인'])
    actual=set(re.findall(r'\b\d{3}Y\d{3}\b',json.dumps([q['calibration'] for q in qs.values()],ensure_ascii=False)))
    assert actual==ids and ids<=meta.keys() and external<=refs.keys()
    missing+=miss
    content.append(f'<details id="c{code}"><summary>{esc(c["name"])} · {code}</summary>')
    receipts=sorted(set(c['receipts']+[study['receipt']]))
    assert all(re.fullmatch(r'\d{14}',x) for x in receipts)
    content.append('<p>공시 '+', '.join(f'<a rel="noreferrer" href="https://dart.fss.or.kr/dsaf001/main.do?rcpNo={x}">{x}</a>' for x in receipts)+'</p><ul>')
    for k in sorted(ids):content.append(f'<li>{esc(meta[k]["작성기관"])} · {esc(meta[k]["표 이름"])} (ECOS {k})</li>')
    if '181Y002' in ids:
        content.append(f'<li><a href="{esc(BOK_URL)}" rel="noreferrer">한국은행 차주별 가계부채 통계</a>는 NICE 표본을 바탕으로 해요. 전체 시장 통계라서 카카오뱅크 고객만의 변화와 다를 수 있어요.</li>')
    for k in sorted(external):
        if k!='wdi.terms':content.append('<li>'+esc(refs[k]['대상'])+'</li>')
    if "wdi.terms" in external:content.append('<li>World Bank · World Development Indicators · <a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer">CC BY 4.0</a> · 나루 가공</li>')
    content.append('</ul><small>'+('확인된 자료 조회일 '+', '.join(sorted(dates)) if dates else '')+(' · 일부 조회일 미확인' if dates and miss else '원자료 조회일 미확인' if miss else '')+'</small></details>')
assert n==1676 and len(uses)==19
content.append('''<h2>글꼴과 이용 조건</h2><a href="plex-ofl.txt">IBM Plex Sans KR</a> · <a href="pdf-license.txt">PDF 글꼴과 변경 내역</a>
<p>원자료의 권리는 각 제공자에게 있어요. <a href="/privacy/">개인정보 처리방침</a></p></main></html>''')
(dst/'index.html').write_text('\n'.join(content))
with (out/'audit.csv').open('w',encoding='utf-8-sig',newline='') as f:
    w=csv.writer(f);w.writerow(['코드','기업','문항','방향','표','추가 자료','원조회일']);w.writerows(audit)
dump(out/'sources.json',dict(companies=len(seen),directions=n,missing=missing,tables=uses,external=other))
copy('tools/q569/beta.mjs',out/'beta.mjs')
entry=out/'entry.mjs'
data=entry.read_text().split('export default buildWorker(')[1][:-3]
assert len(json.loads(data))==200
reviewed=bool(os.getenv('NEXT_PUBLIC_NARU_EFFECTIVE_DATE') and os.getenv('NEXT_PUBLIC_NARU_TRANSFER_NOTICE'))
# Never allow runtime flags to attest to a different static notice.
if os.getenv('NEXT_PUBLIC_NARU_ANALYSIS_ONLY')=="1":
    from datetime import date
    assert not reviewed and not private and not os.getenv("NEXT_PUBLIC_NARU_PREVIEW_SHEETS")
    assert "이 버전에서는 설문을 받지 않아요" in privacy
    assert date.fromisoformat(os.environ["NEXT_PUBLIC_NARU_EFFECTIVE_DATE"]).isoformat() in privacy
    assert not (site/'images/company-marks').exists()
elif reviewed:
    if not private:
        assert not (site/"images/company-marks").exists() and not os.getenv("NEXT_PUBLIC_NARU_PREVIEW_SHEETS")
    from datetime import date
    date.fromisoformat(os.environ["NEXT_PUBLIC_NARU_EFFECTIVE_DATE"])
    for k in ("NEXT_PUBLIC_NARU_EFFECTIVE_DATE","NEXT_PUBLIC_NARU_TRANSFER_NOTICE"):
        literal=os.environ[k].strip()
        assert literal and literal in html.unescape(privacy)
    assert "출시 전 검토 중" not in privacy and "공개 전 검토본이에요" not in privacy
else:
    assert "공개 전 검토본이에요" in privacy or "출시 전 검토 중" in privacy
entry.write_text('import {beta} from "./beta.mjs";export default beta('+data+','+json.dumps(reviewed)+');\n')
files={str(p.relative_to(out)):sha(p) for p in sorted(out.rglob('*')) if p.is_file() and (site in p.parents or p.suffix in ['.mjs','.sql'])}
assert not any(p.endswith(('.map','.pdf','.sqlite','.zip','.env')) for p in files)
assert not any((out/f).is_symlink() for f in files)
digest=hashlib.sha256(json.dumps(files,sort_keys=True).encode()).hexdigest()
dump(out/'manifest.json',dict(digest=digest,files=files,noticeConfigured=reviewed))
cfg['name']='naru-local-569' if local else 'naru-offline-example'
cfg['vars']=dict(SURVEY_ENABLED='1',STAGE='rehearsal',RELEASE='local') if local else dict(SURVEY_ENABLED='0',STAGE='guest200',RELEASE='closed',BUILD_HASH=digest)
if not local:cfg['ratelimits']=[dict(name='BUDGET',namespace_id='569',simple=dict(limit=90,period=60))]
dump(out/('wrangler.json' if local else 'wrangler.example.json'),cfg)
print('local' if local else 'offline',len(files),len(uses),n,missing,digest[:12])
