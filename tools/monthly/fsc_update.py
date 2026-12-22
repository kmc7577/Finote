"""Prepare a validated session using the existing FSC date and page parser."""
from collector import flags, pages
from recovery import day, require


def stock_day(stamp, expected, request, *, page_size=1000):
    day(stamp)
    require(bool(expected), 'missing expected listing scope')
    stocks = pages('stock', stamp, request, size=page_size)
    if not stocks or not expected <= stocks.keys():
        return None
    selected = {code: stocks[code] for code in expected}
    require(all(not set(flags('stock', row)) - {'no_trade'} for row in selected.values()),
            'FSC market rows failed verification')
    return selected
