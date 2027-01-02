"""Print a standalone fictional dashboard. No database, login or network code."""
from pathlib import Path
import json
from admin import dashboard


def render():
    html = Path(__file__).with_name('admin.html').read_text(encoding='utf8')
    data = json.dumps(dict(dashboard.demo(), kind='가상 예시'), ensure_ascii=False).replace('<',r'\u003c')
    html = html.replace('const example = null;', 'const example = '+data+';')
    html = html[:html.index('function reset(')]+html[html.index('$("company").onchange=draw;'):]
    html = html[:html.index('if(example)show(example);')]+'show(example);\n</script></body></html>'
    html = html[:html.index('<form id="login"')] + html[html.index('<div id="board"'):]
    html = html.replace('$("login").hidden=true;', '')
    policy = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"
    return html.replace('<head>', '<head>\n<meta http-equiv="Content-Security-Policy" content="'+policy+'">')


if __name__ == '__main__':
    print(render())
