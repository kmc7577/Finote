"""Reconcile an offline review with raw archived KRW fields, without importing stage.py."""
import argparse
import collections
import hashlib
import json
from pathlib import Path
import sqlite3

def verify(archive, artifact):
    obj=json.loads(artifact.read_bytes())
    version=obj.pop("version")
    assert obj["mode"]=="review-only" and len(obj["companies"])==200
    assert hashlib.sha256(json.dumps(obj,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()).hexdigest()==version
    counts=collections.Counter()
    with sqlite3.connect(archive.resolve(strict=True).as_uri()+"?mode=ro",uri=True) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        def amount(receipt, key, basis, role, scope):
            rows=db.execute("""SELECT DISTINCT amount,currency FROM facts WHERE
                   receipt=? AND field=? AND basis=? AND role=? AND scope=?""",
                   (receipt,key,basis,role,scope)).fetchall()
            if not rows:return None
            assert len(rows)==1 and rows[0][1]=="KRW"
            return int(rows[0][0])
        for code,row in obj['companies'].items():
            if 'financial' not in row:
                assert row['status']=='자료 확인' and row['reason']
                counts['held']+=1
                continue
            report=row['financial']
            ids=[r['receipt'] for r in report['sources']]
            scope=row['scope']
            assert report['scope']==scope and row['latest']==report['end'][:7]
            for filing in report['sources']:
                got=db.execute("""SELECT receipt FROM filings WHERE code=? AND period_ym=?
                    AND filed_date<? AND eligible_calendar_date<=?
                    ORDER BY filed_date DESC,receipt DESC LIMIT 1""",
                    (code,filing['period_ym'],obj['asof'],obj['asof'])).fetchone()
                assert got and got[0]==filing['receipt']
            assert {'sales','operating_income','net_income'}.issubset(report['won'])
            restated=[]
            for key,expected in report['won'].items():
                value=amount(ids[0],key,'fiscal_year','current',scope)
                if len(ids)>1:
                    current=amount(ids[1],key,'year_to_date','current',scope)
                    prior=amount(ids[1],key,'year_to_date','comparative',scope)
                    if len(ids)>2:
                        older=amount(ids[2],key,'year_to_date','current',scope)
                        if prior is None:prior=older
                        elif older is not None and prior!=older:restated.append(key)
                    value+=current-prior
                assert value==expected,(code,key)
                counts[key]+=1
            assert sorted(restated)==sorted(set(report['restated']).intersection(report['won']))
            counts['reconciled']+=1
    return dict(counts)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive",type=Path)
    parser.add_argument("artifact",type=Path)
    args=parser.parse_args()
    print(json.dumps(verify(args.archive,args.artifact)))
