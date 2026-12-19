"""Finote • OpenDART 사업보고서 원문 수집과 검토용 제품 후보 생성."""
import argparse,csv,io,json,os,re,sys,time,zipfile
from contextlib import contextmanager
from html.parser import HTMLParser
from pathlib import Path
from urllib import request,parse,error
from finote_classify import classify
import bulk
from bulk import Bad, Stop, atomic
PILOT='005930 005380 035420 323410 000020 330590'.split()
ENDPOINT='https://opendart.fss.or.kr/api/document.xml'
LIMIT=64*1024*1024
class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self,*a):return None
def fetch(rcpt,key):
    url=ENDPOINT+'?'+parse.urlencode(dict(crtfc_key=key,rcept_no=rcpt))
    client=request.build_opener(NoRedirect())
    for n in range(3):
        try:
            bulk.before_request()
            with client.open(url,timeout=120) as f:data=f.read(LIMIT+1)
            if len(data)>LIMIT:raise Bad('zip_size')
            if data.startswith(b'PK'):return data
            status=re.search(rb'<status>\s*(\d{3})',data,re.I)
            code=status[1].decode() if status else 'unexpected_response'
            if code in ('013','014'):raise Bad('dart_'+code)
            raise Stop('dart_'+code)
        except error.HTTPError as e:
            if e.code<500:raise Stop('http_'+str(e.code)) from None
        except (OSError,error.URLError):pass
        if n<2:time.sleep(2**(n+1))
    raise Stop('network_or_server')
def compact(s):return re.sub(r'\s+','',s)
def norm(s):return ' '.join(s.split())
def decode(raw):
    for enc in ('utf-8-sig','cp949'):
        try:return raw.decode(enc)
        except UnicodeDecodeError:pass
    raise Bad('encoding')
def read_zip(blob,rcpt,expected="사업보고서"):
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        files=[f for f in z.infolist() if f.filename.lower().endswith('.xml') and not f.is_dir()]
        exact=[f for f in files if Path(f.filename).stem==rcpt]
        if len(exact)!=1:raise Bad('main_xml_missing_or_ambiguous')
        f=exact[0]
        if f.file_size>LIMIT or f.flag_bits&1:raise Bad('unsafe_xml')
        xml=decode(z.read(f))
        title=re.search(r'<DOCUMENT-NAME\b[^>]*>(.*?)</DOCUMENT-NAME>',xml,re.I|re.S)
        if expected and title and expected not in compact(title[1]):raise Bad('wrong_report')
        return xml
TOPICS={'개요':'사업의개요|영업의개황','제품':'주요제품|주요상품|주요서비스|영업의현황|영업의내용','설비':'원재료|생산설비|영업설비','매출':'매출|수주','위험':'위험관리|파생거래|파생상품거래','연구':'연구개발|주요계약','기타':'기타참고'}
class Sections(HTMLParser):
    def __init__(self):
        super().__init__()
        self.active=False;self.heading=None;self.parts={};self.order=[];self.current='개요'
        self.tables=[];self.table=None;self.cell=None;self.row=None;self.span=1
    def handle_starttag(self,t,attrs):
        if t=='title':self.heading=[]
        if not self.active:return
        if t=='table':self.table=[];self.covered={}
        if self.table is not None:
            if t=='tr':self.row=[]
            if t in ('th','td','te') and self.row is not None:
                self.skip_covered()
                self.cell=[]
                height=dict(attrs).get('rowspan') or '1'
                self.height=int(height) if re.fullmatch('[1-9][0-9]{0,3}',height) else 1
                s=dict(attrs).get('colspan') or '1'
                self.span=int(s) if re.fullmatch('[1-9][0-9]?',s) else 1
    def skip_covered(self):
        # Offsets occupied by previous rows contain no new source text.
        while self.covered.get(len(self.row),0)>len(self.table):
            self.row.append('')

    def handle_data(self,s):
        if self.heading is not None:self.heading.append(s);return
        if not self.active or not s.strip():return
        if not self.order or self.order[-1][0]!=self.current:
            self.order.append([self.current,len(self.parts.get(self.current,[]))])
        self.parts.setdefault(self.current,[]).append(norm(s))
        if self.cell is not None:self.cell.append(s)
    def handle_endtag(self,t):
        if t=='section-1':self.active=False
        if t=='title' and self.heading is not None:
            h=compact(''.join(self.heading)).upper().replace('Ⅱ','II').replace('Ⅲ','III')
            self.heading=None
            if re.match(r'^(?:II[.．]?|2[.．])?사업의내용',h):
                self.active=True;self.current='개요'
            elif re.match(r'^(?:III[.．]?|3[.．])?재무에관한사항',h) or re.match(r'^(?:III|IV|V|Ⅳ|Ⅴ)[.．]',h):self.active=False
            elif self.active:
                for key,pat in TOPICS.items():
                    if re.search(pat,h):self.current=key;break
        if t in ('td','te','th') and self.cell is not None:
            if self.height>1:
                for col in range(len(self.row),len(self.row)+self.span):
                    self.covered[col]=len(self.table)+self.height
            self.row.extend([norm(' '.join(self.cell))]+['']*(self.span-1));self.cell=None
        if t=='tr' and self.row is not None and self.table is not None:
            self.skip_covered()
            if self.row:self.table.append(self.row)
            self.row=None
        if t=='table' and self.table is not None:
            if self.active and self.table and self.current in ('제품','매출','개요'):self.tables.append((self.current,self.table))
            self.table=None
def extract(xml, industry="", order=None):
    p=Sections();p.feed(re.sub(r'<(?=[A-Z][a-z])','&lt;',xml));p.close()
    parts={k:'\n'.join(v) for k,v in p.parts.items() if v}
    if order is not None:order.extend(p.order)
    if not parts:raise Bad('section_missing')
    found={}
    seen=set()

    def add(value, row_no, column):
        key=compact(value)
        if not 2 <= len(value) <= 90 or not re.search('[가-힣a-zA-Z]',value):
            return
        if value[0] in '=+-@' or key in seen or key == compact(column):
            return
        if re.fullmatch('기타.*|합계|계|소계|총계|국내|해외|내수|수출|제품|상품|용역|서비스|품목|사업부문|구분|매출액',key):
            return
        if key.endswith('부문'):
            return
        if re.search('내부거래(?:제거|조정)|연결조정',key):
            return
        seen.add(key)
        found[value]=[topic,idx,row_no,column]

    for idx,(topic,table) in enumerate(p.tables,1):
        first=list(map(compact,table[0]))
        # 수주잔고 표의 품목은 개별 프로젝트 식별자인 경우가 많다.
        if '수주잔고' in first and ('수주일자' in first or '수주총액' in first):
            continue
        if industry.startswith('641') and topic=='제품' and first==['구분','내용']:
            if any(re.search('예금|적금|대출|송금|주식계좌|신용카드',compact(' '.join(row))) for row in table[1:]):
                for n,row in enumerate(table[1:],2):
                    if len(row)==2 and row[1]:
                        add(row[0],n,table[0][0])
            continue
        if industry.startswith('681') and topic=='제품' and len(first)==2 and first[0]=='구분':
            labels={compact(row[0]) for row in table[1:] if row}
            if '위치' in labels and any('임대' in label or '임차인' in label for label in labels):
                add(table[0][1],1,'임대자산(표 머리글)')
            continue
        for i,header in enumerate(table[:5]):
            cols=[j for j,x in enumerate(header) if re.fullmatch(r'(?:주요)?(?:품목명?|제품명?|상품명?|서비스명?|제품및서비스|제품/서비스)',compact(x))]
            if not cols:continue
            for n,row in enumerate(table[i+1:],i+2):
                # 병합 위치를 복원해도 폭이 맞지 않는 행은 제외한다.
                if len(header)!=len(row):continue
                for j in cols:
                    add(row[j],n,header[j])
            break
    return parts,found
@contextmanager
def csv_output(path):
    tmp = path.with_suffix(path.suffix + '.part')
    with tmp.open('w', encoding='utf-8-sig', newline='') as stream:
        writer = csv.writer(stream)
        def write(row):
            writer.writerow(["'"+v if isinstance(v,str) and v.startswith(('=','+','-','@')) else v for v in row])
        yield write
    tmp.replace(path)

def write_csv(path,rows):
    with csv_output(path) as write:
        for row in rows:
            write(row)

def select(path,codes):
    rows=list(map(json.loads,path.read_text(encoding='utf8').splitlines()))
    by={x[0]:x for x in rows}
    if not rows or len(by)!=len(rows) or any(not re.fullmatch('[0-9]{6}',x[0]) or not re.fullmatch('[0-9]{14}',x[3]) for x in rows):raise Bad('invalid_manifest')
    if codes=='all':return rows
    ids=PILOT if codes=='pilot' else list(dict.fromkeys(codes.split(',')))
    if not set(ids)<=set(by):raise Bad('unknown_code')
    return [by[k] for k in ids]
def parse_annual(job):
    c, name, k, r = job.meta
    if job.src.stat().st_size > LIMIT:
        raise Bad('zip_size')
    order = []
    parts, found = extract(read_zip(job.src.read_bytes(), r), str(k), order)
    items = []
    for item, meta in found.items():
        tag = classify([c, name, k, r, '', []], [item])[5]
        items.append([c, r, item, name, *meta, tag, ''])
    atomic(job.dest, json.dumps(dict(code=c, receipt=r, sections=parts, section_order=order), ensure_ascii=False).encode())
    return ('review' if items else 'no_candidates'), [' / '.join(parts), items]


def run(a):
    rows = select(a.input, a.codes)
    if len({row[3] for row in rows}) != len(rows):
        raise Bad('receipt_conflict')
    out = a.out
    with bulk.session(a):
        with csv_output(out / 'plan.csv') as write:
            write(['종목코드','기업명','접수번호','원문'])
            for c, n, k, r, *_ in rows:
                write([c,n,r,'https://dart.fss.or.kr/dsaf001/main.do?rcpNo='+r])
        if a.plan:
            print('계획',len(rows))
            return 0
        jobs = [bulk.Job(row[3], a.cache/(row[3]+'.zip'), a.cache/(row[3]+'.json'), row[:4]) for row in rows]
        def download(receipt):
            key = os.getenv('DART_API_KEY','').strip()
            if not re.fullmatch('[a-zA-Z0-9]{40}', key):
                raise Stop('key_missing_or_invalid')
            return fetch(receipt, key)
        results = bulk.execute(a, jobs, 'annual', parse_annual, None if a.offline else download,
                               ('collect.py','finote_classify.py'))
        failed = count = 0
        with csv_output(out/'status.csv') as status, csv_output(out/'candidates.csv') as candidate:
            status(['종목코드','기업명','접수번호','상태','출처','추출 구역','후보 수'])
            candidate(['종목코드','접수번호','항목','기업명','구역','대상표 순번','행','열 제목','분류 단서','승인'])
            for job, state, source, data in results:
                c, name, _, r = job.meta
                topics, items = data or ('', [])
                failed += data is None
                status([c, name, r, state, source, topics, len(items)])
                for row in items:
                    candidate(row)
                    count += 1
        print('후보', count)
        return 2 if failed else 0

def approve(a):
    allowed={(r[0],r[3]) for r in select(a.input,'all')}
    selected=[]
    with a.approve.open(encoding='utf-8-sig',newline='') as f:
        for row in csv.DictReader(f):
            if row['승인'].strip()!='승인':continue
            key=(row['종목코드'],row['접수번호']);v=row['항목'].strip()
            if key not in allowed or not v or v[0] in '=+-@':raise Bad('invalid_review')
            selected.append((*key,v))
    a.out.mkdir(parents=True,exist_ok=True)
    write_csv(a.out/'products.csv',[['종목코드','접수번호','항목'],*dict.fromkeys(selected)])
    print('승인',len(set(selected)))
if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--input',type=Path,default=Path('inputs.jsonl'))
    ap.add_argument('--codes',default='pilot',help='pilot, all 또는 쉼표로 나눈 종목코드')
    ap.add_argument('--cache',type=Path,default=Path('cache'))
    ap.add_argument('--out',type=Path,default=Path('output'))
    ap.add_argument('--limit',type=int,default=50)
    ap.add_argument('--delay',type=float,default=1.0)
    mode=ap.add_mutually_exclusive_group()
    mode.add_argument('--offline',action='store_true')
    mode.add_argument('--plan',action='store_true')
    mode.add_argument('--approve',type=Path)
    bulk.options(ap)
    a=ap.parse_args()
    if not 1<=a.limit<=10000 or not 0.5<=a.delay<=600:ap.error('limit 1~10000, delay 0.5~600')
    try:sys.exit(approve(a) if a.approve else run(a))
    except (Bad, Stop) as e:sys.exit(str(e))
    except KeyboardInterrupt:sys.exit(130)
