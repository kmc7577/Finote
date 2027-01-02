"""Receive a generated report over stdin, keep only the page inspection results."""
import json
import re
import sys
from pathlib import Path
import fitz

folder=Path(sys.argv[1])
info=json.loads(sys.argv[2])
def compact(s):
    return re.sub(r'\s+','',s)
problems=[]
with fitz.open(stream=sys.stdin.buffer.read(),filetype='pdf') as doc:
    text=compact(''.join(p.get_text() for p in doc))
    if re.search('NaN|undefined|Infinity|연습용눈금',text):
        problems.append('residual')
    for label in [info['code'],'2027','예상 한 주 가치',*info['questions']]:
        if compact(label) not in text:
            problems.append(label)
    for n in [info['base'],info['final']]:
        if n is not None and f'{n:,.0f}원' not in text:
            problems.append('value '+str(n))
    if info['blocked'] and compact(info['blocked']) not in text:
        problems.append('blocked')
    for p in doc:
        rendered=compact(p.get_text())
        for title,caption in [('대비이익과비용','100%로본손익'),('적용한가정','답을적용한사업금액')]:
            if title in rendered and caption in text and caption not in rendered:
                problems.append('detached heading '+title)
        words=p.get_text('words')
        if not words:
            problems.append('empty')
        for x,y,X,Y,word,*_ in words:
            if min(x,y)<13 or X>p.rect.width-13 or Y>p.rect.height-13:
                problems.append('outside '+word)
    with (folder/'pdf.jsonl').open('a') as f:
        print(json.dumps(dict(code=info['code'],pages=len(doc),issues=problems),ensure_ascii=False),file=f)
