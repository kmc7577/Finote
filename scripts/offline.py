"""Package the three static views in one self-contained file for personal review."""
import base64
import json
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent / 'dist'
logo = 'data:image/svg+xml;base64,' + base64.b64encode((root/'mark.svg').read_bytes()).decode()
pages = {}
for key, parent in [('app',root),('simple',root/'simple'),('trend',root/'trend')]:
    html=(parent/'index.html').read_text()
    def inline(match):
        src = (parent / match[1]).read_text()
        assert '</script' not in src.lower()
        if key!='app':
            src=src.replace('location.hash','window.initialPart')
            src=re.sub(r'if\((requested|window\.initialPart)\)history\.replaceState\([^\n]+;', '', src)
        else:
            src=src.replace("window.addEventListener('hashchange',()=>navigate(routePage()));","window.addEventListener('hashchange',()=>{if(!location.hash.startsWith('#@')) navigate(routePage())});")
        return '<script>'+src+'</script>'
    html=re.sub(r'<script src="([^"]+)"></script>',inline,html)
    html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(parent/m[1]).read_text()+'</style>',html)
    html=re.sub(r'(src|href)="(?:\.\./)?mark.svg"',lambda m:m[1]+'="'+logo+'"',html)
    html=html.replace("'./simple/#company'","'#@simple:company'")
    for target in ['simple','trend']:
        html=html.replace('./'+target+'/#','#@'+target+':').replace('./'+target+'/','#@'+target)
    html=html.replace('href="../#','href="#@app:').replace('href="../"','href="#@app"')
    pages[key]=html

payload=json.dumps(pages,ensure_ascii=False).replace('<',r'\u003c')
result="""<!doctype html><html lang="ko"><meta charset="utf-8"><title>Finote</title>
<noscript>JavaScript를 지원하는 브라우저에서 이 파일을 열어 주세요.</noscript>
<script>
(()=>{
 const views="""+payload+""";
 const [route,part='']=location.hash.slice(1).split(':');
 const key=route==='@simple'?'simple':route==='@trend'?'trend':'app';
 window.initialPart=part?'#'+part:'';
 if(key==='app'&&route.startsWith('@')) {
  try {history.replaceState(null,'',window.initialPart||'#company')}catch{}
 }
 window.addEventListener('hashchange',e=>{
   if(location.hash.startsWith('#@')){e.stopImmediatePropagation();location.reload()}
 });
 document.write(views[key]);
})();
</script></html>"""
Path(sys.argv[1]).write_text(result)
