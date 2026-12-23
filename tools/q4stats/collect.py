"""Collect selected public, unadjusted US industrial production and producer prices."""
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

G17 = 'https://www.federalreserve.gov/releases/g17/'
BLS = 'https://download.bls.gov/pub/time.series/pc/'
FILES = '20 4 36 21 14 56 55 63 5 6 7 8 10 11 13 15 16 17 18 19 22 23 24 38 39 42 44 46 53 54 71 77'.split()

def download(url):
    return subprocess.check_output(['curl','--retry','2','--max-time','85','-fsSL',url])

def collect(root):
    root.mkdir(parents=True, exist_ok=True)
    data = defaultdict(dict)
    meta = {}
    sources = {}
    def get(url):
        content = download(url)
        sources[url] = hashlib.sha256(content).hexdigest()
        return content.decode('latin1').splitlines()

    for filename in ['ipdisk/ip_nsa.txt', 'Current/ipdisk/revh_sa.txt']:
        url = G17 + filename
        for line in get(url):
            if ': ' in line:
                sid, title = line.strip('"').split(': ', 1)
                meta[sid] = [title, url]
            fields = line.split()
            if len(fields) != 14 or not fields[1].isdigit(): continue
            sid = fields[0].strip('"')
            if filename.startswith('Current'):
                if not re.fullmatch(r'init\.\w+\.pct', sid): continue
                meta[sid] = ['First published monthly percent change', url]
            year = int(fields[1])
            if not 1999 <= year <= 2026: continue
            for m,x in enumerate(fields[2:], 1):
                if x.lower() != 'na': data[sid][year*12+m] = float(x)

    catalog = {r[1]:r[5] for line in get(BLS+'pc.series')
               if len(r := line.split('\t')) >= 6 and r[1]==r[2]}
    files = dict(re.findall('href="/pub/time.series/pc/(pc.data.([0-9]+).[a-zA-Z0-9]+)"', download(BLS).decode(), re.I))
    paths = {v:k for k,v in files.items()}
    for file in FILES:
        print('Collect',file,flush=True)
        url = BLS+paths[file]
        for line in get(url):
            fields = line.split()
            if len(fields)<4: continue
            sid,y,m,x = fields[:4]
            if len(sid)!=15 or sid[3:9]!=sid[9:] or sid[3:9] not in catalog: continue
            if not (1999 <= int(y) <= 2025 and m.startswith('M') and int(m[1:])<=12): continue
            if x in ('-','NA','.'): continue
            meta[sid] = [catalog[sid[3:9]],url]
            data[sid][int(y)*12+int(m[1:])] = float(x)
        save(root,data,meta,sources)

def save(root,data,meta,sources):
    path = root/'series.json'
    path.with_suffix('.part').write_text(json.dumps(dict(data=data,meta=meta,sources=sources),separators=(',',':')))
    path.with_suffix('.part').replace(path)

if __name__=='__main__':
    collect(Path(sys.argv[1]))
