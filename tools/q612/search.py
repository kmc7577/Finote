"""Offline Playwright checks. python tools/q612/search.py /path/to/site --output /tmp/results --audit-pages"""
import argparse
import json
from pathlib import Path
import re
from urllib.parse import urlparse, unquote
from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeout

args = argparse.ArgumentParser(description=__doc__)
args.add_argument('site', type=Path)
args.add_argument('--baseline', action='store_true', help='record known defects without failing')
args.add_argument('--output', type=Path, required=True)
args.add_argument('--axe', type=Path, default=Path('landing/node_modules/axe-core/axe.min.js'))
args.add_argument('--chromium', default='/usr/bin/chromium')
args.add_argument('--audit-pages', action='store_true', help='also audit all content on both pages')
args.add_argument('--audit-only', action='store_true', help='run only the full page audits')
options = args.parse_args()
root = options.site.resolve()
prefix = re.search(r'src="(/[^"]*?)_next/static', (root / 'index.html').read_text()).group(1)
base = 'http://127.0.0.1:8123' + prefix
out = options.output
out.mkdir(exist_ok=True, parents=True)
log = {'path': prefix, 'checks': {}, 'errors': [], 'blocked': [], 'axe': {}, 'sizes': []}


def check(test, passed, observed):
    log['checks'][test] = {'pass': bool(passed), 'observed': observed}
    print('PASS' if passed else 'FAIL', test, observed, flush=True)


def serve(route):
    url = route.request.url
    if route.request.method!='GET' or not url.startswith(base):
        log['blocked'].append(urlparse(url).path)
        return route.abort()
    path = (root / unquote(urlparse(url[len(base):]).path)).resolve()
    if path.is_dir():
        path = path / 'index.html'
    if not path.is_relative_to(root) or not path.is_file():
        log['errors'].append('missing ' + urlparse(url).path)
        return route.abort()
    route.fulfill(path=path)


def snapshot(page, name):
    page.evaluate('document.fonts.ready')
    page.screenshot(path=out / (name + '.png'), animations='disabled')


def focused(page):
    return page.evaluate("""() => {
      const el = document.activeElement, r = el.getBoundingClientRect()
      return {label: el.innerText.slice(0, 25), id: el.id, href: el.getAttribute("href"),
        visible: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth &&
          document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest("a,button,input") === el,
        outline: getComputedStyle(el.matches('input') ? el.parentElement : el).outlineStyle}
    }""")


def inspect(page, name, scope):
    (out / (name + '-tree.txt')).write_text(page.locator(scope).aria_snapshot())
    if not options.axe.is_file():
        return
    page.add_script_tag(path=options.axe)
    summary = page.evaluate("""async scope => {
      const a=await axe.run(document.querySelector(scope))
      return {version:axe.version,passes:a.passes.length,
         violations:a.violations.map(v=>[v.id,v.nodes.map(n=>n.target)]),
         incomplete:a.incomplete.map(v=>v.id)}
    }""", scope)
    log['axe'][name] = summary
    check(name + '/axe', not summary['violations'], summary)


def audit(page, analyze):
    if not options.axe.is_file():
        raise FileNotFoundError('Provide a local axe-core script with --axe.')
    name = 'directory' if analyze else 'home'
    page.route('**/*', serve)
    page.goto(base + ('analyze/' if analyze else ''))
    field = page.get_by_role('searchbox')
    field.wait_for()
    page.add_script_tag(path=options.axe)
    for state, query in [('initial', ''), ('filtered', '00'), ('no-result', '없는회사이름')]:
        field.fill(query)
        if query:
            page.locator('ul[aria-label="검색 결과"] a').first.wait_for(state='visible' if state == 'filtered' else 'hidden')
        page.evaluate('document.fonts.ready')
        page.wait_for_timeout(160)
        label = name + '-' + state
        (out / (label + '-page.txt')).write_text(page.locator('body').aria_snapshot())
        results = page.evaluate("""async () => {
          const a = await axe.run(document)
          const details = group => group.map(v=>({
            issue:v.id, impact:v.impact, nodes:v.nodes.map(n=>({
               selector:n.target, reason:n.failureSummary, html:n.html.slice(0,200)
            }))
          }))
          return {axe:axe.version, passes:a.passes.length, violations:details(a.violations), incomplete:details(a.incomplete)}
        }""")
        (out / (label + '-axe.json')).write_text(json.dumps(results, ensure_ascii=False, indent=2))
        check(label + '/whole-page-axe', not results['violations'], {
          'passes':results['passes'], 'violations':[v['issue'] for v in results['violations']],
          'manual':[(v['issue'], len(v['nodes'])) for v in results['incomplete']]})
        if state == 'filtered':
            # Confirm text colors separately on the white search panel for unresolved axe checks.
            colors = field.evaluate("""input => {
              const area = input.closest('.naru-launch') || input.closest('main')
              const text = [...area.querySelectorAll('input,label,h1,h2,p,a,button,span,b,strong')]
                .filter(e=>e.offsetWidth && (e.matches('input')||[...e.childNodes].some(n=>n.nodeType===3 && n.textContent.trim())))
              const fg = new Set(text.map(e=>getComputedStyle(e).color))
              fg.add(getComputedStyle(input,'::placeholder').color)
              return [...fg].map(color=>{
                 const channels = color.match(/[0-9.]+/g).map(Number)
                 const rgb = channels.map(n=>n/255).map(n=>n<=.04045?n/12.92:Math.pow((n+.055)/1.055,2.4))
                 const L = rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722
                 return [color, Number((1.05 / (L+.05)).toFixed(2))]
              })
            }""")
            check(label + '/text-on-white', all(c[1]>=4.5 for c in colors), colors)


def dimensions(page, name, field, links):
    problems = []
    for w, h, zoom in [(320, 568, 1), (390, 844, 1), (844, 390, 1), (768, 1024, 1),
                       (1280, 800, 1), (390, 844, 2), (320, 568, 2)]:
        page.set_viewport_size({'width':w, 'height':h})
        page.evaluate("n => document.documentElement.style.fontSize = (16*n)+'px'", zoom)
        field.fill('00')
        links.first.wait_for()
        page.evaluate('document.fonts.ready')
        measures = field.evaluate("""el => {
          const box = el.closest(".naru-launch") || el.closest("main")
          const controls = Array.from(box.querySelectorAll('input,button,a,summary,p,h2')).filter(x=>x.offsetWidth)
          const tooSmall = controls.filter(x=>x.matches("input,button,a,summary") &&
             (x.offsetWidth<44 || x.offsetHeight<44)).map(x=>x.innerText.slice(0,12) || x.id)
          const clipped = controls.filter(x=>!x.matches('input') && x.scrollWidth > x.clientWidth + 1)
             .map(x=>x.innerText.slice(0,12))
          return {screen:document.documentElement.scrollWidth, field:el.clientWidth, tooSmall, clipped}
        }""")
        row = {'screen':name, 'width':w, 'height':h, 'textScale':zoom, 'results':measures}
        log['sizes'].append(row)
        if measures['screen'] > w or measures['clipped'] or measures['tooSmall']:
            problems.append(row)
        if (w == 320 and zoom == 2) or w == 844:
            field.evaluate("x=>x.scrollIntoView({block:'start'})")
            snapshot(page, f'{name}-{w}-{zoom}x')
    check(name + '/sizes', not problems, problems or '7 screens')
    page.set_viewport_size({'width':390, 'height':664})
    page.evaluate("document.documentElement.style.fontSize=''")
    field.fill('')
    field.fill('00')


def keyboard(page, name, field, links, url):
    field.tap()
    field.fill('농')
    field.press('End')
    ime = page.context.new_cdp_session(page)
    ime.send('Input.imeSetComposition', {'text': '심', 'selectionStart': 1, 'selectionEnd': 1})
    links.first.wait_for()
    field.dispatch_event('keydown', {'key': 'Enter', 'isComposing': True, 'keyCode': 13})
    page.wait_for_timeout(90)
    check(name + '/composing', page.url == url and field.input_value() == '농심' and links.count() == 1,
          [field.input_value(), links.all_inner_texts()])
    ime.send('Input.insertText', {'text': '심'})
    ime.detach()
    field.dispatch_event('keydown', {'key':'Enter', 'keyCode':229, 'isComposing':False})
    field.dispatch_event('keydown', {'key':'Enter', 'repeat':True})
    field.press('Control+Enter')
    page.wait_for_timeout(90)
    check(name + '/ime-229-and-modifiers', page.url == url and field.input_value() == '농심'
          and focused(page)['id'] == field.get_attribute('id'), [field.input_value(), focused(page)])
    field.fill('없는회사이름')
    field.press('Enter')
    check(name + '/empty-match', page.url == url and links.count() == 0 and
          focused(page)['id'] == field.get_attribute('id'), focused(page))
    field.press('Escape')
    check(name + '/escape', field.input_value() == '' and focused(page)['id'] == field.get_attribute('id'), focused(page))
    field.fill('   ')
    field.press('Enter')
    check(name + '/whitespace', page.url == url and links.count() == 0, focused(page))
    field.fill('00')
    for key in ['ArrowDown', 'Enter']:
        field.press(key)
        focus = focused(page)
        check(name + '/multi-' + key, page.url == url and focus['visible'] and focus['href'] == links.first.get_attribute('href'), focus)


def test(page, analyze):
    name = 'directory' if analyze else 'home'
    url = base + ('analyze/' if analyze else '')
    selector = '#company-search' if analyze else '#home-search'
    field = page.locator(selector)
    links = page.locator('ul[aria-label="검색 결과"] a')
    size = 20 if analyze else 6
    more = page.get_by_role('button', name=re.compile(r'^(\d+곳|결과) 더 보기$'))
    gate = []
    delay = True
    def route_page(route):
        if delay and urlparse(route.request.url).path.endswith('.js'):
            gate.append(route)
        else:
            serve(route)
    page.route('**/*', route_page)
    page.goto(url, wait_until='commit')
    field.fill('농심')
    snapshot(page, name + '-01-typed')
    check(name + '/delay-JS', len(gate) > 0 and field.input_value() == '농심', len(gate))
    delay = False
    for route in gate:
        serve(route)
    page.wait_for_load_state('load')
    try:
        links.first.wait_for(timeout=9000)
    except PlaywrightTimeout:
        pass
    snapshot(page, name + '-02-hydrated')
    expected = '#d004370'
    correct = field.input_value() == '농심' and links.count() == 1 and links.first.get_attribute('href').endswith(expected)
    check(name + '/hydrate', correct, [field.input_value(), links.all_inner_texts()])
    if not correct:
        field.press('End')
        field.press('Space')
    links.first.wait_for()
    check(name + '/lookup', links.first.get_attribute('href').endswith(expected), links.first.get_attribute('href'))
    field.fill('00')
    page.wait_for_function('(n) => document.querySelectorAll(\'ul[aria-label="검색 결과"] a\').length === n', arg=size)
    inspect(page, name, 'main > div' if analyze else '.naru-launch')
    for _ in range(size + 2):
        page.keyboard.press('Tab')
    start = focused(page)
    check(name + '/keyboard-to-more', '더 보기' in start['label'] and start['visible'], start)
    page.keyboard.press('Enter')
    links.nth(size).wait_for()
    page.wait_for_timeout(125)
    snapshot(page, name + '-03-added')
    after = focused(page)
    check(name + '/focus-added', after['visible'] and after['outline'] != 'none' and after['href'] == links.nth(size).get_attribute('href'), after)
    page.keyboard.press('Tab')
    snapshot(page, name + '-04-next')
    tab = focused(page)
    check(name + '/tab-added', tab['visible'] and tab['href'] == links.nth(size+1).get_attribute('href'), tab)
    keyboard(page, name, field, links, url)
    dimensions(page, name, field, links)
    check(name + '/reset-limit', links.count() == size, links.count())
    additions = []
    while more.count() and len(additions) < 10:
        count = links.count()
        more.tap()
        links.nth(count).wait_for()
        focus = focused(page)
        additions.append([count, links.count(), focus['href'], focus['visible'] and focus['href'] == links.nth(count).get_attribute('href')])
    check(name + '/tap-through-last', all(a[-1] for a in additions) and links.count() == 47 and not more.count(), additions)
    field.fill('신라면')
    check(name + '/product', links.count() == 1 and links.first.get_attribute('href').endswith(expected),
          links.all_inner_texts())
    if analyze:
        page.get_by_role('button', name='검색어 지우기').tap()
        check(name + '/clear-tap', field.input_value() == '' and focused(page)['id'] == selector[1:], focused(page))
    field.fill('００４３７０')
    links.first.tap()
    page.wait_for_url('**/analyze/#d004370')
    page.get_by_role('button', name='답하러 가기', exact=True).wait_for()
    check(name + '/tap-company', '농심' in page.locator('header').inner_text(), page.locator('header').inner_text())
    snapshot(page, name + '-06-nongshim')
    page.reload()
    page.get_by_role('button', name='답하러 가기', exact=True).wait_for()
    check(name + '/reload-company', '농심' in page.locator('header').inner_text(), page.locator('header').inner_text())
    page.goto(url)
    field.wait_for()
    page.wait_for_timeout(350)
    field.fill('삼성전자')
    field.press('Enter')
    try:
        page.wait_for_url('**/analyze/#ss', timeout=12000)
    except PlaywrightTimeout:
        pass
    check(name + '/enter-single', page.url.endswith('/analyze/#ss'), page.url.removeprefix(base))
    if page.url.endswith('/analyze/#ss'):
        page.get_by_role('button', name='답하러 가기', exact=True).wait_for()
        check(name + '/company', '삼성전자' in page.locator('header').inner_text(), page.locator('header').inner_text())
        snapshot(page, name + '-05-company')


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=options.chromium, args=['--disable-background-networking'])
    log['browser'] = browser.version
    for analyze in [False, True]:
        context = browser.new_context(viewport={'width':390, 'height':664}, has_touch=True, is_mobile=True,
            reduced_motion="reduce", service_workers='block', locale="ko-KR")
        page = context.new_page()
        page.on('pageerror', lambda error: log['errors'].append(str(error)[:300]))
        page.set_default_timeout(45000)
        try:
            if options.audit_pages or options.audit_only:
                audit(page, analyze)
                page.close()
                page = context.new_page()
                page.on('pageerror', lambda error: log['errors'].append(str(error)[:300]))
                page.set_default_timeout(45000)
            if not options.audit_only:
                test(page, analyze)
        finally:
            context.close()
            (out / 'verification.json').write_text(json.dumps(log, ensure_ascii=False, indent=2))
    browser.close()
failures = [name for name, entry in log['checks'].items() if not entry['pass']]
print('failed:', failures, 'errors:', log['errors'])
if (failures and not options.baseline) or log['errors'] or log['blocked']:
    raise SystemExit(1)
