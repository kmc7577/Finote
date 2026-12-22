"""Receipt-preserving DART collection using an injected approved HTTP transport."""
from pathlib import Path

from dart_archive import save_detail, save_list, save_original
from recovery import day, require


def collect_list(request, archive, root, code, corp, start, end):
    require(day(start) <= day(end), 'listing range')
    filings = {}
    previous_total = None
    for page in range(1, 51):
        response = request('list.json', corp_code=corp, bgn_de=start, end_de=end,
                           last_reprt_at='N', page_no=page, page_count=100)
        if page == 1 and response.get('status') == '013' and not response.get('list'):
            break
        require(response.get('status') == '000', 'listing response')
        total, pages, count, width = (int(response[k]) for k in ('total_count', 'total_page', 'page_no', 'page_count'))
        rows = response['list']
        require(1 <= total <= 5000 and count == page and width == 100 and pages == (total + width - 1) // width
                and previous_total in (None, total) and len(rows) == min(width, total - len(filings)),
                'listing pagination')
        previous_total = total
        for row in rows:
            receipt = row['rcept_no']
            require(row['corp_code'] == corp and start <= row['rcept_dt'] <= end and receipt not in filings,
                    'listing identity or duplicate')
            filings[receipt] = row
        if page == pages:
            break
    path = Path(root) / 'lists' / f'{code}-{start}-{end}.gz'
    require(save_list(archive, path, code, {'corp_code': corp, 'status': '000' if filings else '013',
                                            'filings': list(filings.values())}), 'conflicting listing')
    return tuple(filings.values())


def collect_detail(request, archive, root, code, corp, year, report, scope):
    require(scope in ('CFS', 'OFS', 'S'), 'detail scope')
    params = dict(corp_code=corp, bsns_year=year, reprt_code=report)
    if scope != 'S':
        params['fs_div'] = scope
    endpoint = 'stockTotqySttus.json' if scope == 'S' else 'fnlttSinglAcntAll.json'
    payload = request(endpoint, **params)
    path = Path(root) / 'detail' / f'{code}-{year}-{report}-{scope}.gz'
    require(save_detail(archive, path, code, payload, scope, corp=corp, year=year, report=report),
            'detail quarantined or unmatched')
    return payload


def collect_original(request, archive, root, code, receipt):
    require(archive.period(code, receipt) is not None, 'original receipt not identified')
    raw = request('document.xml', rcept_no=receipt)
    path = Path(root) / 'originals' / f'{receipt}.zip'
    require(save_original(archive, path, code, receipt, raw), 'conflicting original')
    return path
