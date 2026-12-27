"""나루 베타 관리자용 비공개 집계. 네트워크와 운영 DB 쓰기를 사용하지 않는다."""
import argparse
from collections import Counter
from contextlib import closing
import csv
from datetime import datetime, timedelta, timezone
import json
import os
import secrets
from pathlib import Path
import sqlite3
import sys
import time
import unicodedata

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent/'q523'))
import beta
import survey
import progress

ITEMS = {'business':'이 회사가 어떻게 돈을 버는지 이해했나요?',
         'value':'내 판단이 예상 한 주 가치에 어떤 영향을 줬는지 이해했나요?',
         'again':'다른 회사도 분석해 보고 싶나요?'}
OPTIONS = {'yes':'네', 'unsure':'잘 모르겠어요', 'no':'아니요'}
STAGES = {'intro':'회사 소개', 'questions':'실적 질문', 'forecast':'실적 전망', 'valuation':'평가법과 비교기업'}
KST = timezone(timedelta(hours=9))


def table(db, name):
    return db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)).fetchone()


def snapshot(db, entries, now):
    """Read two independent populations. Never emit a per-receipt record or free text."""
    groups = {}

    def group(code, digest):
        if (code,digest) not in groups:
            name, _ = entries.get((code,digest), ('이전 버전', {}))
            groups[code,digest] = dict(code=code, digest=digest, name=name, surveys=0, comments=0,
                hard=Counter(), choices={k:Counter() for k in ITEMS}, runs=0, done=0,
                stops=Counter(), states={}, labels={})
        return groups[code,digest]

    def label(g, q):
        _, labels = entries.get((g['code'],g['digest']), ('',{}))
        g['labels'][q] = labels.get(q, '이전 문항')

    extra = table(db, 'response_extra')
    cols = 'e.business,e.value,e.again,e.comment IS NOT NULL' if extra else 'NULL,NULL,NULL,0'
    join = 'LEFT JOIN response_extra e USING(key)' if extra else ''
    rows = db.execute(f"""SELECT r.code,r.digest,r.question,{cols} FROM responses r {join}
                          WHERE r.code IS NOT NULL AND r.expires>?""", (now,))
    for code,digest,q,business,value,again,commented in rows:
        g = group(code,digest)
        g['surveys'] += 1
        g['comments'] += commented
        if q:
            g['hard'][q] += 1
            if q != 'none':
                label(g,q)
        for key, choice in zip(survey.FIELDS, (business,value,again)):
            if choice is not None:
                if choice not in OPTIONS:
                    raise ValueError('invalid survey')
                g['choices'][key][choice] += 1

    progress = bool(table(db, 'progress'))
    if progress:
        rows = db.execute("""SELECT code,digest,stage,states,updated FROM progress
                             WHERE code IS NOT NULL AND expires>?""", (now,))
        for code,digest,stage,raw,updated in rows:
            g = group(code,digest)
            g['runs'] += 1
            if stage == 'report':
                g['done'] += 1
            elif stage not in STAGES:
                raise ValueError('invalid stage')
            elif updated <= now - 1800:
                g['stops'][stage] += 1
            states = json.loads(raw, object_pairs_hook=survey.unique)
            if not isinstance(states,dict):
                raise ValueError('invalid states')
            for q,state in states.items():
                if state not in ('answer','unknown','skip'):
                    raise ValueError('invalid state')
                label(g,q)
                g['states'].setdefault(q,Counter())[state] += 1
    return dict(groups=[groups[pair] for pair in sorted(groups)], progress=progress,
                asOf=datetime.fromtimestamp(now,KST).strftime('%Y-%m-%d %H:%M KST'),
                items=ITEMS, options=OPTIONS, stages=STAGES)


def show_comments(db, now):
    if not sys.stdin.isatty() or not sys.stdout.isatty():
        raise ValueError('private terminal required')
    if table(db,'response_extra'):
        rows = db.execute("""SELECT e.comment FROM responses r JOIN response_extra e USING(key)
                             WHERE r.code IS NOT NULL AND r.expires>? AND e.comment IS NOT NULL
                             ORDER BY e.comment""", (now,))
        for comment, in rows:
            # No terminal controls, links, company, token, time or other answers.
            if survey.valid_comment(comment):
                print(json.dumps(comment, ensure_ascii=False))


def safe(cell):
    if not isinstance(cell, str):
        return cell
    text = ''.join(' ' if unicodedata.category(c).startswith('C') else c for c in cell)
    if unicodedata.normalize('NFKC', text).lstrip().startswith(('=', '+', '-', '@')):
        return "'" + text
    return text


def csv_rows(data):
    yield ['자료','기준 시각','기업명','종목코드','질문 버전','구분','항목','문항 ID','문항','건수','분모','비율(%)']
    for g in data['groups']:
        def row(source, part, item, n, base=None, q=''):
            return [source,data['asOf'],g['name'],g['code'],g['digest'],part,item,q,
                    g['labels'].get(q,''),n,base,round(100*n/base,2) if base else None]

        surveys = g['surveys']
        if surveys:
            yield row('설문','설문','접수',surveys)
            yield row('설문','자유 의견','작성',g['comments'],surveys)
            answers = sum(g['hard'].values())
            yield row('설문','어려운 질문','미응답',surveys-answers,surveys)
            yield row('설문','어려운 질문','없음',g['hard'].get('none',0),answers)
            for q,n in g['hard'].most_common():
                if q != 'none':
                    yield row('설문','어려운 질문','선택',n,answers,q)
            for k, title in ITEMS.items():
                counts = g['choices'][k]
                for answer, name in OPTIONS.items():
                    yield row('설문',title,name,counts.get(answer,0),sum(counts.values()))
                yield row('설문',title,'기록 없음',surveys-sum(counts.values()),surveys)
        if g['runs']:
            runs = g['runs']
            stopped = sum(g['stops'].values())
            yield row('분석','분석','접수',runs)
            yield row('분석','분석','완료',g['done'],runs)
            yield row('분석','분석','미완료 30분 미만',runs-g['done']-stopped,runs)
            yield row('분석','분석','이탈 추정',stopped,runs)
            for stage,title in STAGES.items():
                yield row('분석','이탈 추정 지점',title,g['stops'].get(stage,0),stopped)
            for q,counts in sorted(g['states'].items()):
                for k,title in [('answer','답 선택'),('unknown','모름'),('skip','건너뛰기')]:
                    yield row('분석','실적 질문',title,counts.get(k,0),sum(counts.values()),q)


def write(data, out, *, demo=False):
    if out.is_symlink() or out.resolve().is_relative_to(survey.ROOT):
        raise ValueError('private directory required')
    out.mkdir(mode=0o700, exist_ok=True)
    private(out)
    if any(out.iterdir()):
        raise ValueError('use an empty private directory')
    kind = '가상 예시' if demo else '비공개 집계'
    text = json.dumps(dict(data,kind=kind),ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
    html = (HERE/'dashboard.html').read_text(encoding='utf8').replace('__NONCE__',secrets.token_hex(16)).replace('/*DATA*/', text)
    def create(name, encoding):
        fd = os.open(out/name, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        return os.fdopen(fd,'w',newline='',encoding=encoding)

    with create('dashboard.html', 'utf8') as file:
        file.write(html)
    with create('summary.csv', 'utf-8-sig') as file:
        writer = csv.writer(file, quoting=csv.QUOTE_ALL)
        for i,row in enumerate(csv_rows(data)):
            writer.writerow(map(safe, row if not i else [kind+' · '+row[0],*row[1:]]))


def private(path):
    st = path.stat()
    if (path.is_symlink() or st.st_uid != os.geteuid() or st.st_mode & 0o077 or
            (not path.is_dir() and (not path.is_file() or st.st_nlink != 1))):
        raise ValueError('owner-only directory and database required')


def read(args):
    # Do not instantiate beta.Storage here. Its startup path would purge records.
    state = args.state.resolve(strict=True)
    private(args.state)
    # The owner's private preview has its own database and a fixed local study tree.
    # Keep this separate from invitation mode and never read a caller-selected build here.
    if args.command=='preview':
        if (not state.is_dir() or state.is_relative_to(survey.ROOT) or survey.ROOT.is_relative_to(state)
                or args.out.parent.resolve(strict=True)!=state):
            raise ValueError('private preview state required')
        database=state/'feedback.sqlite'
        private(database)
        build=survey.ROOT/'landing/out'
        entries={}
        for version in ('q519','q520','q527','active'):
            entries.update(survey.catalog(build,version))
        with closing(sqlite3.connect(database.as_uri()+'?mode=ro',uri=True)) as db:
            db.execute('PRAGMA query_only=ON')
            db.execute('PRAGMA trusted_schema=OFF')
            db.execute('PRAGMA temp_store=MEMORY')
            db.execute('BEGIN')
            return snapshot(db,entries,int(time.time()))
    build = args.build.resolve(strict=True)
    if (not state.is_dir() or state.is_relative_to(survey.ROOT) or state.is_relative_to(build)
            or build.is_relative_to(state) or build.is_relative_to(survey.ROOT)):
        raise ValueError('separate private state and reviewed build required')
    if args.command == 'export' and args.out.parent.resolve(strict=True) != state:
        raise ValueError('output must be a direct child of the private state directory')
    export = beta.Export(args.build,args.catalog,args.base_path)
    if args.approved_sha256 != export.fingerprint:
        raise ValueError('unapproved export')
    database = state/'survey.sqlite'
    private(database)
    with closing(sqlite3.connect(database.as_uri()+'?mode=ro', uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('PRAGMA temp_store=MEMORY')
        db.execute('BEGIN')
        now = int(time.time())
        if args.command == 'comments':
            show_comments(db,now)
        else:
            return snapshot(db,export.entries,now)


def demo():
    entries = {
        ('000001','a'*16): ('가상제과', {'volume':'과자를 사는 사람이 늘까요?', 'price':'같은 과자 한 봉지의 값이 오를까요?'}),
        ('000002','b'*16): ('가상여행', {'trips':'패키지 여행을 더 자주 떠날까요?', 'price':'같은 여행 상품의 가격이 오를까요?'})}
    now = int(time.time())
    with closing(survey.connect(':memory:')) as db:
        for j, ((code,digest), (_,labels)) in enumerate(entries.items()):
            first,second = labels
            labels['none'] = '어려운 질문은 없었어요'
            for i, q in enumerate([second,first,second,'none','',second,'none'][j*3:]):
                body = dict(action='consent-v2', token=f'{10*j+i:064x}', code=code, digest=digest, id=q,
                            extra=dict(business='yes' if i%3 else 'unsure', again=survey.CHOICES[i%3]))
                if i%2:
                    body['extra']['value'] = 'yes' if i==1 else 'no'
                if not q:
                    body['extra']['comment'] = '가상 의견'
                if survey.receive(db,entries,body)[0] != 201:
                    raise ValueError('bad fixture')
            for i,stage in enumerate(['report']*(7-j*4) + ['questions','forecast','intro']):
                states = {} if stage=='intro' else {first:'unknown' if i%4==0 else 'answer'}
                if stage not in ('intro','questions'):
                    states[second] = ('answer','unknown','skip')[i%3]
                body = dict(action='progress-v1', token=f'{100+10*j+i:064x}', code=code,
                            digest=digest, seq=1, stage=stage, states=states)
                if progress.receive(db,entries,body,active=True)[0] != 201:
                    raise ValueError('bad flow fixture')
        db.execute("UPDATE progress SET updated=? WHERE stage<>'intro'", (now-1800,))
        return snapshot(db,entries,now)


class PrivateParser(argparse.ArgumentParser):
    def error(self, message):
        # argparse can echo unexpected arguments, including local paths.
        self.print_usage(sys.stderr)
        self.exit(2, '인수를 확인하세요. 사용법은 --help로 볼 수 있어요.\n')


def main():
    os.umask(0o077)
    parser = PrivateParser(description=__doc__)
    commands = parser.add_subparsers(dest='command',required=True)
    for name in ('demo','preview','export','comments'):
        command = commands.add_parser(name)
        if name != 'comments':
            command.add_argument('--out',required=True,type=Path)
        if name == 'preview':
            command.add_argument('--state',type=Path,required=True)
        elif name != 'demo':
            for field in ('state','build','catalog'):
                command.add_argument('--'+field,type=Path,required=True)
            command.add_argument('--base-path',default='')
            command.add_argument('--approved-sha256',required=True)
    args = parser.parse_args()
    try:
        data = demo() if args.command=='demo' else read(args)
        if args.command!='comments':
            write(data,args.out,demo=args.command=='demo')
    except (ValueError, OSError, sqlite3.Error, KeyError, TypeError) as error:
        parser.exit(2, '비공개 경로·권한, 빈 출력 폴더, 승인된 빌드, DB 또는 전용 터미널을 확인하세요. '
                    f'({type(error).__name__})\n')


if __name__ == '__main__':
    main()
