"""Optional public ECOS metadata refresh. No keys or time-series data."""
import hashlib
import json
import re
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

TABLES = """
151Y001 181Y002 401Y017 402Y016 403Y002 403Y004 404Y014 404Y016
501Y003 501Y005 501Y006 501Y007 501Y086 602Y002 621Y007 633Y002
721Y001 722Y001 731Y001 731Y004 817Y002 901Y009 901Y014 901Y019
901Y032 901Y038 901Y039 901Y071 901Y098 901Y100 902Y015
""".split()


def refresh():
    data = {}
    for code in TABLES:
        url = 'https://ecos.bok.or.kr/api/StatisticTableList/sample/json/kr/1/10/' + code
        response = subprocess.check_output(['curl', '-fsS', '--max-time', '15', '--retry', '1', url])
        row, = json.loads(response)['StatisticTableList']['row']
        if row['STAT_CODE'] != code:
            raise ValueError(code)
        # Retain only the identifier, table title, institution (no phone), date and digest.
        org = re.split(r'\(☎|☎|\(0\d', row.get('ORG_NAME') or '')[0].strip()
        print(code, row['STAT_NAME'], org, flush=True)
        data[code] = dict(title=row['STAT_NAME'], org=org, url=url,
                          checked=datetime.now(timezone.utc).date().isoformat(),
                          sha256=hashlib.sha256(response).hexdigest())
        time.sleep(.4)
    return data


if __name__ == '__main__':
    Path(__file__).with_name('ecos.json').write_text(
        json.dumps(refresh(), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
