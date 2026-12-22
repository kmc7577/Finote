"""Apply validated market and disclosure days to an isolated monthly checkpoint."""
import datetime as dt
import hashlib
import json
import math
import re
import sqlite3
from collections import defaultdict

from dart_archive import RULES, encoded
from recovery import compare, day, require

METHODS = frozenset({'per', 'pbr', 'per-normal'})
MISSING_REASONS = frozenset({'no_trade', 'non_positive_denominator', 'insufficient_evidence',
                             'no_matching_receipt', 'manual_review_required'})


def key_for(method, years):
    return f'{method}:{years}' if years is not None else method


def groups_by_member(groups):
    result = defaultdict(set)
    for code, config in groups.items():
        members = [code, *config['peers']]
        require(len(members) in (3, 4) and len(set(members)) == len(members), 'comparison group')
        for member in members:
            require(re.fullmatch(r'[0-9A-Z]{6}', member), 'comparison stock code')
            result[member].add(code)
    return result


def calculate(groups, series, calendar, only):
    results = {}
    for code in sorted(only):
        group = groups[code]
        members = [code, *group['peers']]
        methods = {}
        for method, years in group['years'].items():
            require(method in METHODS, 'comparison method')
            series_key = key_for(method, years)
            histories = [series.get(s, {}).get(series_key, {}) for s in members]
            if result := compare(histories, calendar, years):
                methods[method] = result
        results[code] = methods
    return results


def next_day(date):
    return (day(date) + dt.timedelta(days=1)).strftime('%Y%m%d')


class Checkpoint:
    def __init__(self, path):
        self.db = sqlite3.connect(path, isolation_level=None)
        self.db.executescript('''CREATE TABLE IF NOT EXISTS current_state(
            id INTEGER PRIMARY KEY CHECK (id=1), content BLOB NOT NULL);
            CREATE TABLE IF NOT EXISTS bundles(version TEXT PRIMARY KEY, content BLOB NOT NULL);
            CREATE TABLE IF NOT EXISTS processed(day TEXT PRIMARY KEY, digest TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS corrections(review TEXT PRIMARY KEY, digest TEXT NOT NULL)''')

    def _state(self):
        row = self.db.execute('SELECT content FROM current_state WHERE id=1').fetchone()
        require(row is not None, 'missing checkpoint')
        return json.loads(row[0])

    def bundle(self):
        version = self._state()['version']
        return json.loads(self.db.execute('SELECT content FROM bundles WHERE version=?', (version,)).fetchone()[0])

    def _publish(self, state, build, update):
        require(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,127}', build), 'web build identifier')
        state['results'].update(update)
        bundle = dict(schema=1, rules=RULES, webBuild=build, basisMonth=state['calendar'][-1][:6],
                      members={code: group['peers'] for code, group in state['groups'].items()},
                      groups=state['results'])
        body = encoded(bundle)
        version = hashlib.sha256(body).hexdigest()
        self.db.execute('INSERT OR IGNORE INTO bundles VALUES(?,?)',
                        (version, encoded({**bundle, 'version': version})))
        state['version'] = version
        self.db.execute('INSERT OR REPLACE INTO current_state VALUES(1,?)', (encoded(state),))
        return version

    def seed(self, groups, calendar, series, processed_through, build, *, filings=None, periods=None):
        require(0 < len(calendar) <= 60 and calendar == sorted(calendar)
                and len({day(d).strftime('%Y%m') for d in calendar}) == len(calendar)
                and day(calendar[-1]) <= day(processed_through), 'baseline calendar')
        require(set(series) <= set(groups_by_member(groups)), 'baseline stock scope')
        state = dict(groups=groups, calendar=calendar, series=series, processedThrough=processed_through,
                     lastSuccessfulTrade=calendar[-1], candidate=None, filings=filings or {},
                     periods=periods or {}, results={})
        self.db.execute('BEGIN IMMEDIATE')
        try:
            require(not self.db.execute('SELECT 1 FROM current_state').fetchone(), 'existing checkpoint')
            result = self._publish(state, build, calculate(groups, series, calendar, groups))
            self.db.commit()
        except BaseException:
            self.db.rollback()
            raise
        return result

    def apply(self, item, build, *, check=None):
        """A complete civil day is atomic. A failed day leaves its predecessor visible."""
        stamp = item['day']
        day(stamp)
        digest = hashlib.sha256(encoded(item)).hexdigest()
        self.db.execute('BEGIN IMMEDIATE')
        try:
            state = self._state()
            previous = self.db.execute('SELECT digest FROM processed WHERE day=?', (stamp,)).fetchone()
            if previous:
                require(previous[0] == digest, 'different replay of processed day')
                current = state['version']
            else:
                require(stamp == next_day(state['processedThrough']), 'calendar gap')
                changed = self._apply_day(state, item)
                state['processedThrough'] = stamp
                current = self._publish(state, build, calculate(state['groups'], state['series'],
                                                                state['calendar'], changed))
                if check:
                    check(self.bundle())
                self.db.execute('INSERT INTO processed VALUES(?,?)', (stamp, digest))
            self.db.commit()
            return current
        except BaseException:
            self.db.rollback()
            raise

    def _apply_day(self, state, item):
        stamp = item['day']
        dependencies = groups_by_member(state['groups'])
        require(item['dartReady'] is True, 'DART incomplete')
        changed = set()
        for notice in item['filings']:
            code, receipt = notice['code'], notice['receipt']
            require(code in dependencies and re.fullmatch(r'[0-9]{14}', receipt) and receipt[:8] == stamp,
                    'filing publication or scope')
            seen = state['filings'].setdefault(receipt, code)
            require(seen == code, 'receipt identity')
            if period := notice.get('period'):
                require(day(period.replace('-', '') + '01') <= day(stamp) and
                        state['periods'].setdefault(receipt, period) == period, 'filing period')
            changed.update(dependencies[code])
        if item['session'] == 'closed':
            require(not item['observations'] and item.get('fscReady') is not True, 'closure has market data')
            return changed
        require(item['session'] == 'open' and item['fscReady'] is True, 'FSC not published')
        covered, excused = set(item['covered']), item['excused']
        require(covered.isdisjoint(excused) and covered | excused.keys() == dependencies.keys()
                and all(v in ('prelisting', 'delisted', 'confirmed_suspension') for v in excused.values()),
                'FSC incomplete stock scope')
        values = defaultdict(dict)
        latest = defaultdict(set)
        for receipt, period in state['periods'].items():
            if receipt[:8] < stamp:
                bucket = latest[state['filings'][receipt], period]
                if not bucket or receipt[:8] > next(iter(bucket))[:8]:
                    bucket.clear()
                if not bucket or receipt[:8] == next(iter(bucket))[:8]:
                    bucket.add(receipt)
        for obs in item['observations']:
            code, method, receipt = (obs[k] for k in ('code', 'method', 'receipt'))
            years = obs.get('years')
            require(code in covered and method in METHODS and isinstance(obs['value'], (int, float))
                    and not isinstance(obs['value'], bool) and math.isfinite(obs['value']) and obs['value'] > 0,
                    'observation value or scope')
            require(re.fullmatch(r'[0-9]{14}', receipt) and day(receipt[:8]) < day(stamp)
                    and state['filings'].get(receipt) == code, 'unverified or same-day filing')
            require((years in (3, 5)) if method == 'per-normal' else years is None, 'normalized years')
            if period := obs.get('period'):
                candidates = latest.get((code, period))
                require(candidates == {receipt}, 'stale, ambiguous or unknown filing revision')
            else:
                require(state['periods'].get(receipt) is None, 'observation period missing')
            key = key_for(method, years)
            require(key not in values[code], 'duplicate observation')
            values[code][key] = obs['value']
        ready = item.get('normalizationReady') is True
        if ready:
            expected = {(code, key_for(method, years)) for group in state['groups'].values()
                        for method, years in group['years'].items()
                        for code in group['peers']}
            expected.update((code, key_for(method, years)) for code, group in state['groups'].items()
                            for method, years in group['years'].items())
            expected = {pair for pair in expected if pair[0] in covered}
            found = {(code, method) for code, entries in values.items() for method in entries}
            missing = {(code, method) for code, method, reason in item.get('missing', ()) if reason in MISSING_REASONS}
            require(len(missing) == len(item.get('missing', ())) and found.isdisjoint(missing)
                    and found | missing == expected, 'normalized observations incomplete')
        candidate = state['candidate']
        # An independent exchange-calendar confirmation can close the current month immediately.
        if candidate and candidate['day'][:6] != stamp[:6]:
            self._close_month(state, candidate, changed)
        state['candidate'] = dict(day=stamp, values=values, ready=ready)
        if item.get('monthEndConfirmed') is True:
            require(bool(item.get('monthEndSource')) and (day(stamp) + dt.timedelta(days=7)).month != day(stamp).month,
                    'month-end calendar evidence missing')
            self._close_month(state, state['candidate'], changed)
        state['lastSuccessfulTrade'] = stamp
        return changed

    @staticmethod
    def _close_month(state, candidate, changed):
        require(candidate['ready'], 'unreviewed month-end observations')
        month_end = candidate['day']
        require(month_end[:6] > state['calendar'][-1][:6], 'month already confirmed')
        state['calendar'] = [*state['calendar'], month_end][-60:]
        retained = set(state['calendar'])
        for code, methods in candidate['values'].items():
            for key, value in methods.items():
                state['series'].setdefault(code, {}).setdefault(key, {})[month_end] = value
        for methods in state['series'].values():
            for rows in methods.values():
                for old in rows.keys() - retained:
                    del rows[old]
        state['candidate'] = None
        changed.update(state['groups'])

    def correct_month(self, change, build, *, check=None):
        """Publish an explicitly reviewed extraction correction without using a later filing."""
        code, stamp, method, receipt, review, source, value = (change[k] for k in
            ('code', 'day', 'method', 'receipt', 'review', 'source', 'value'))
        digest = hashlib.sha256(encoded(change)).hexdigest()
        require(review and source, 'missing correction review')
        years = change.get('years')
        require(method in METHODS and ((years in (3, 5)) if method == 'per-normal' else years is None),
                'method')
        require(value is None or (type(value) in (int, float) and math.isfinite(value) and value > 0),
                'correction value')
        self.db.execute('BEGIN IMMEDIATE')
        try:
            state = self._state()
            previous = self.db.execute('SELECT digest FROM corrections WHERE review=?', (review,)).fetchone()
            if previous:
                require(previous[0] == digest, 'changed correction review')
                self.db.commit()
                return state['version']
            changed = groups_by_member(state['groups']).get(code)
            require(changed and stamp in state['calendar'], 'correction outside current window')
            require(state['filings'].get(receipt) == code and day(receipt[:8]) < day(stamp), 'correction lookahead')
            key = f'{method}:{years}' if years is not None else method
            history = state['series'].setdefault(code, {}).setdefault(key, {})
            if value is None:
                history.pop(stamp, None)
            else:
                history[stamp] = value
            version = self._publish(state, build, calculate(state['groups'], state['series'], state['calendar'], changed))
            if check:
                check(self.bundle())
            self.db.execute('INSERT INTO corrections VALUES(?,?)', (review, digest))
            self.db.commit()
            return version
        except BaseException:
            self.db.rollback()
            raise

    def status(self, through):
        state = self._state()
        pending = []
        stamp = state['processedThrough']
        while day(stamp) < day(through):
            stamp = next_day(stamp)
            pending.append(stamp)
        return dict(lastSuccessfulTrade=state['lastSuccessfulTrade'], processedThrough=state['processedThrough'],
                    pending=pending, version=state['version'])
