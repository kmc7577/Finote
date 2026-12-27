"""Opt-in beta snapshots. Never store financial choices, peer selections or survey identifiers."""
from hashlib import sha256
import json
import re
import time

STAGES = ('intro','questions','forecast','valuation','report')
STATES = ('answer','unknown','skip')
DAY = 86400


def setup(db):
    db.execute("""CREATE TABLE IF NOT EXISTS progress (
        key TEXT PRIMARY KEY, code TEXT, digest TEXT, seq INTEGER, stage TEXT,
        states TEXT, expires INTEGER NOT NULL, updated INTEGER)""")


def expire(db):
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='progress'").fetchone():
        db.execute('DELETE FROM progress WHERE expires<=?', (int(time.time()),))


def receive(db, entries, body, *, active):
    if type(body) is not dict or type(body.get('token')) is not str or not re.fullmatch('[a-f0-9]{64}',body['token']):
        return 400, 'invalid'
    key = sha256(b'progress-v1'+bytes.fromhex(body['token'])).hexdigest()
    withdraw = body.get('action') == 'progress-withdraw'
    if withdraw:
        if set(body) != {'action','token'}:
            return 400, 'invalid'
    else:
        if not active:
            return 403, 'denied'
        if (set(body) != {'action','token','code','digest','stage','states','seq'} or
                body['action'] != 'progress-v1' or type(body['code']) is not str or
                type(body['digest']) is not str or type(body['seq']) is not int or
                not 1 <= body['seq'] <= 10000 or body['stage'] not in STAGES or
                type(body['states']) is not dict):
            return 400, 'invalid'
        code,digest,seq,stage,states = (body[k] for k in ('code','digest','seq','stage','states'))
        if (code,digest) not in entries:
            return 422, 'unknown'
        questions = set(entries[code,digest][1]) - {'none','peer'}
        if (not states.keys() <= questions or any(v not in STATES for v in states.values())
                or (stage=='intro' and states) or (stage in STAGES[2:] and states.keys()!=questions)):
            return 422, 'invalid'
        payload = json.dumps(states,sort_keys=True,separators=(',',':'))
    with db:
        db.execute('BEGIN IMMEDIATE')
        now = int(time.time())
        setup(db)
        previous = db.execute('SELECT code,digest,seq,stage,states,expires FROM progress WHERE key=?',(key,)).fetchone()
        if withdraw:
            if not previous and not active:
                return 403, 'denied'
            if not previous or previous[0] is not None:
                db.execute('INSERT OR REPLACE INTO progress VALUES (?,NULL,NULL,NULL,NULL,NULL,?,NULL)',(key,now+DAY))
            return 200, 'removed'
        until = now + 30*DAY
        if previous:
            c,d,n,highest,old,until = previous
            if (c,d)!=(code,digest) or until<=now:
                return 409, 'conflict'
            if seq<n:
                return 200, 'accepted'
            if seq==n:
                return (200,'accepted') if (stage,payload)==(highest,old) else (409,'conflict')
            if STAGES.index(stage)<STAGES.index(highest) or not json.loads(old).keys()<=states.keys():
                return 409,'conflict'
        db.execute('INSERT OR REPLACE INTO progress VALUES (?,?,?,?,?,?,?,?)',
                   (key,code,digest,seq,stage,payload,until,now))
        return (200 if previous else 201), 'accepted'
