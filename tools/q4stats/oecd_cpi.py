"""Pinned Korean CPI definitions. Pass a private fresh directory, never a web directory."""
import csv
import hashlib
import io
import json
import math
import sys
from pathlib import Path

from calibration import observations, nonoverlap, widths
from collect import download

FLOW = 'OECD.SDD.TPS,DSD_PRICES_EXC@DF_PRICES_EXCHANGE,1.0'
URL = (f'https://sdmx.oecd.org/public/rest/v1/data/{FLOW}/'
       'KOR.M.N.CPI.IX._T+CP01+CP09+CP11.N._Z?startPeriod=1999-01&endPeriod=2026-12&format=csvfilewithlabels')
LABELS = {'_T':'전체','CP01':'식료품·비주류 음료','CP09':'오락·문화','CP11':'음식·숙박'}
DIMENSIONS = dict(STRUCTURE_ID='OECD.SDD.TPS:DSD_PRICES_EXC@DF_PRICES_EXCHANGE(1.0)',
                  REF_AREA='KOR', FREQ='M', METHODOLOGY='N', MEASURE='CPI', UNIT_MEASURE='IX',
                  ADJUSTMENT='N', TRANSFORMATION='_Z', BASE_PER='2020Y', UNIT_MULT='0', OBS_STATUS='A')
LAST_YEAR = 2025


def parse(raw):
    bank = {k: {} for k in LABELS}
    for row in csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))):
        if any(row[k] != v for k, v in DIMENSIONS.items()):
            raise ValueError('Unexpected CPI units, status or scope')
        vs = bank[row['EXPENDITURE']]
        t = row['TIME_PERIOD']
        value = float(row['OBS_VALUE'])
        if t in vs or value <= 0 or not math.isfinite(value):
            raise ValueError('Invalid or duplicate observation '+t)
        vs[t] = value
    periods = sorted(bank['_T'])
    expected = [f'{y}-{m:02d}' for y in range(1999, LAST_YEAR+2) for m in range(1,13)]
    if periods != expected[:len(periods)] or len(periods) < len(expected)-12:
        raise ValueError('Incomplete CPI history')
    out = {}
    for k, vs in bank.items():
        if sorted(vs) != periods or abs(sum(vs[f'2020-{m:02d}'] for m in range(1,13))/12-100) > .01:
            raise ValueError('CPI coverage/base mismatch '+k)
        values = {int(t[:4])*12+int(t[5:]): vs[t] for t in periods if int(t[:4]) <= LAST_YEAR}
        out['OECD-KOR-'+k] = dict(values=values,kind='monthly',label='국내 '+LABELS[k]+' 소비자물가',
                                  url=URL,sha256=hashlib.sha256(raw).hexdigest())
    return out


def calibrate(record, series, months):
    obs = observations(record['values'], months)
    independent = nonoverlap(obs, months)
    rates, (down, up), pooled = widths(obs, months)
    return dict(series=series, horizon=months, n=len(independent), up=up, down=down, pooled=pooled,
                years=[(t-1)//12 for t, _ in independent], parts=1,
                rates=[round(x, 7) for x in rates], grade='가정',version='Q5.45',
                source=f'OECD 한국 소비자물가 · {LABELS[series[9:]]} · 2020년 기준 · 나루 계산',
                why=f'{record["label"]}가 {months}개월 동안 움직인 폭을 참고했어요.',
                method='겹치지 않는 구간의 25·75백분위',
                limit='감소 사례가 적어 양쪽 방향의 변화 크기를 모아 하락 폭을 추정했어요.' if pooled == [-1] else '')


def snapshot(raw, retrieved):
    fits = {}
    for series, record in parse(raw).items():
        for months in (24,15) if series == 'OECD-KOR-_T' else (24,):
            fits[f'{series}/{months}'] = calibrate(record, series, months)
    return dict(flow=FLOW,url=URL,retrieved=retrieved,sha256=hashlib.sha256(raw).hexdigest(),
                start='1999-01', end='2025-12', fits=fits)


if __name__ == '__main__':
    if len(sys.argv)!=4:
        sys.exit('python oecd_cpi.py PRIVATE_RAW_CSV RETRIEVED_YYYY-MM-DD NEW_JSON')
    raw = Path(sys.argv[1])
    if not raw.exists():
        content = download(URL)
        parse(content)
        with raw.open('xb') as f:
            f.write(content)
    with Path(sys.argv[3]).open('x',encoding='utf-8') as f:
        json.dump(snapshot(raw.read_bytes(),sys.argv[2]), f, ensure_ascii=False, indent=2)
        f.write('\n')
