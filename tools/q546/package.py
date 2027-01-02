"""Offline-only builder. No upload path or service credentials. Python 3.11+."""
import argparse
from datetime import date
from hashlib import sha256
from html import escape
from pathlib import Path
import json
import re

HERE = Path(__file__).resolve().parent
SITE = HERE / "site"
ASSETS = ("index.html", "site.css", "practice.js", "404.html", "_headers")
FILES = set(ASSETS) | {"boat.svg", "sail.svg", "privacy/index.html"}
PREVIEW = {
    "OPERATOR":"공개 전 운영 주체 확인 필요",
    "CONTACT":"공개 전 문의처 확인 필요",
    "EFFECTIVE":"검토용 초안 · 아직 시행되지 않았습니다.",
    "ACCESS":"접속 기록의 항목과 기간은 호스팅 설정을 확인한 뒤 고지합니다.",
    "INQUIRY":"접수 방법과 보유기간을 확정한 뒤 안내합니다.",
    "COOKIES":"호스팅 사업자의 보안 쿠키와 거부 방법은 공개 전에 확인합니다.",
    "PROCESSORS":"호스팅과 문의 메일 사업자의 처리 범위를 확인 중입니다.",
    "THIRD_PARTIES":"계약 검토 후 제공 여부와 근거를 안내합니다.",
    "TRANSFERS":"서버와 지원 인력의 위치, 이전 근거·항목·방법·기간과 거부 방법을 확인 중입니다.",
    "SECURITY":"관리자 접근 제한과 다단계 인증 등 보호 조치를 확인한 뒤 안내합니다.",
    "RETENTION":"항목별 삭제 시점과 예외 보관 근거는 공개 전 확정합니다.",
}

def require(ok, why):
    if not ok:
        raise ValueError(why)

def policy(fields):
    source = (HERE/"notice.md").read_text(encoding="utf-8")
    keys = re.findall(r"{{([A-Z_]+)}}",source)
    require(set(keys)==set(fields)==set(PREVIEW) and len(keys)==len(fields),"notice fields")
    body = []
    for row in source.splitlines():
        if not row.strip():
            continue
        tag = ("h1" if not body else "h2") if row.startswith("## ") else "p"
        row = row.removeprefix("## ").removeprefix("- ")
        line = re.sub(r"{{([A-Z_]+)}}",lambda m:fields[m[1]],row)
        body.append(f"<{tag}>{escape(line)}</{tag}>")
    return ('''<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>나루 · 개인정보 처리방침</title><link rel="stylesheet" href="/site.css">
<link rel="icon" href="/boat.svg"></head><body><main class="wrap content policy"><a href="/">← 가상 회사 연습</a>'''
    + "\n".join(body) + "</main></body></html>\n")

def real_fields(obj):
    require(isinstance(obj,dict) and set(obj)==set(PREVIEW),"incomplete notice")
    for k,v in obj.items():
        require(isinstance(v,str) and v.strip() and v not in PREVIEW.values() and
                not re.search(r"[{}<>]|미정|예정|초안|확인 중|검토 중|미확인|TBD|TODO|example\.|localhost|[\r\n]",v,re.I), k)
    date.fromisoformat(obj["EFFECTIVE"])
    require(re.search(r"[^\s@]+@[^\s@]+\.[^\s@]+",obj["CONTACT"]),"contact email")
    return obj

def pack(fields=None):
    # Positive list only. Never copy landing/out, engine, worktree or build cache.
    require({x.name for x in SITE.iterdir()}==set(ASSETS),"unreviewed source file")
    for x in SITE.iterdir():
        require(x.is_file() and not x.is_symlink(),"unexpected source type")
    data={k:(SITE/k).read_text(encoding="utf-8") for k in ASSETS}
    data["index.html"]=data["index.html"].replace("@@STATUS@@","로컬 검토본 · 미배포" if fields is None else "")
    data["privacy/index.html"]=policy(PREVIEW if fields is None else real_fields(fields))
    # Our own Naru artwork only. Extract the vector path, not the app.
    mark = (HERE.parents[1]/"landing/components/Mark.tsx").read_text(encoding="utf-8")
    boat = re.search(r'BOAT\s*=\s*"([MmLlCcz0-9. ]+)"',mark)[1]
    for icon in ("boat","sail"):
        rect='<rect width="32" height="32" rx="8" fill="#2459e7"/>' if icon=="boat" else ""
        data[icon+".svg"]=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">{rect}<path fill="white" d="{boat}"/></svg>\n'
    require(set(data)==FILES,"file inventory")
    for name,txt in data.items():
        require(not re.search(r'https?://(?!www.w3.org/2000/svg")|(?:src|href)\s*=\s*["\x27]//|(?:local|session)Storage|indexedDB|document\.cookie|WebSocket|sendBeacon|XMLHttpRequest|fetch\s*\(|\bimport\s|serviceWorker|_next/|/engine/|\.json\b|\.map\b(?!\()|\{\{|@@|pk_[A-Za-z0-9_-]{10}',txt,re.I), "unreviewed dependency "+name)
    require("connect-src 'none'" in data["_headers"] and "form-action 'none'" in data["_headers"],"headers")
    return {k:v.encode() for k,v in data.items()}

def fingerprint(data):
    return sha256(json.dumps({k:sha256(v).hexdigest() for k,v in data.items()},sort_keys=True).encode()).hexdigest()

def verify(folder,data):
    require(not folder.is_symlink() and folder.is_dir(),"folder")
    paths=list(folder.rglob("*"))
    require(all(not x.is_symlink() and (x.is_file() or x==folder/"privacy") for x in paths),"foreign file type")
    require({x.relative_to(folder).as_posix() for x in paths if x.is_file()}==FILES,"foreign or missing file")
    for name,expected in data.items():
        p=folder/name
        require(p.stat().st_nlink==1 and p.read_bytes()==expected,"changed or linked file "+name)
    return fingerprint(data)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("action",choices=["review","verify","candidate","check-candidate"])
    parser.add_argument("folder",type=Path)
    parser.add_argument("--policy",type=Path)
    parser.add_argument("--reviewed-sha256")
    opts=parser.parse_args()
    is_candidate=opts.action in ("candidate","check-candidate")
    require(is_candidate==bool(opts.policy),"policy must be external and complete for candidate")
    if opts.policy:
        require(not opts.policy.resolve().is_relative_to(HERE.parents[1]),"keep operator details outside git")
    data=pack(json.loads(opts.policy.read_text(encoding="utf-8")) if opts.policy else None)
    digest=fingerprint(data)
    if is_candidate:
        require(opts.reviewed_sha256==digest,"review exact files and policy before offline packaging "+digest)
    root=opts.folder
    if opts.action in ("review","candidate"):
        require(not root.resolve().is_relative_to(HERE.parents[1]),"choose new folder outside repository")
        root.mkdir(parents=True,exist_ok=False)
        for k,v in data.items():
            p=root/k
            p.parent.mkdir(exist_ok=True)
            with p.open("xb") as f:
                f.write(v)
    print(opts.action,verify(root,data),len(data),sum(map(len,data.values())))

if __name__=="__main__":
    main()
