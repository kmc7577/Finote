"""Make reproducible offline review packages. Never deploy or read credentials."""
from pathlib import Path
from html import escape
import argparse, json, re, sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0,str(HERE.parent/"q546"))
from package import pack, require, FILES, fingerprint

EXTRA = {"survey.js","admin/index.html","admin/admin.js","admin/admin.css"}
WORKER_FILES = {"worker.mjs","access.mjs","schema.sql","wrangler.jsonc"}

def replace(text, old, new):
    require(text.count(old)==1,"unexpected template revision: "+old[:55])
    return text.replace(old,new)

def source(p):
    require(p.resolve()==p.absolute() and p.is_file() and p.stat().st_nlink==1,"unsafe source")
    return p.read_text()

def validate_config(cfg):
    require(set(cfg)=={"name","main","compatibility_date","workers_dev","preview_urls","observability","assets","vars","d1_databases","triggers"},"unreviewed config")
    require(cfg["name"]=="naru-local-rehearsal" and cfg["main"]=="worker.mjs" and
            cfg["workers_dev"] is False and cfg["preview_urls"] is False and
            cfg["observability"]=={"enabled":False} and cfg["vars"]=={"SURVEY_ENABLED":"0"} and
            cfg["triggers"]=={"crons":["5 * * * *"]},"local mode required")
    require(cfg["assets"]=={"binding":"ASSETS","directory":"./assets","run_worker_first":True,
            "html_handling":"auto-trailing-slash","not_found_handling":"404-page"},"admin guard")
    require(cfg["d1_databases"]==[{"binding":"DB","database_name":"naru-lab",
            "database_id":"00000000-0000-0000-0000-000000000000","remote":False}],"local DB only")

def build(interactive=False, contact=None):
    # Start only from the checked allowlist; no Next export or legacy catalog.
    data={name:value.decode() for name,value in pack().items()}
    require(set(data)==FILES,"base files")
    policy=data["privacy/index.html"]
    if contact:
        require(re.fullmatch(r"[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}",contact),"email")
        policy=replace(policy,"공개 전 문의처 확인 필요",
                       "문의 메일 "+escape(contact)+" · 담당자와 전화번호는 공개 전 확인해요.")
    page=data["index.html"]
    if interactive:
        for name in EXTRA:
            data[name]=source(HERE/name)
        page=replace(page,'</head>', '<script src="/survey.js" defer></script>\n</head>')
        page=replace(page,'<button id="next"',source(HERE/'survey.html')+'\n<button id="next"')
        page=replace(page,'<footer class="wrap">','<footer class="wrap">'+source(HERE/'receipt.html'))
        page=replace(page,'답은 서버로 보내지 않으며','판매량과 가격은 서버로 보내지 않으며')
        data['site.css']+='\n'+source(HERE/'survey.css')
        policy=replace(policy,'</main>',source(HERE/'privacy.html')+'</main>')
        data['_headers']=replace(data['_headers'],"connect-src 'none'","connect-src 'self'")
    data['index.html']=page
    data['privacy/index.html']=policy
    require(set(data)==(FILES | EXTRA if interactive else FILES),"asset inventory")
    for key,value in data.items():
        require(not re.search(r'https?://(?!www.w3.org/2000/svg")|(?:src|href)\s*=\s*["\x27]//|_next/|/engine/|\b\d{6}\b(?![a-fA-F])(?<!#\d{6})|@@|\{\{|\.map\b(?!\()|\.json\b(?!\()|\b(eval|XMLHttpRequest|sendBeacon|WebSocket|indexedDB|serviceWorker)\b|document\.cookie|\bimport\s|pk_[A-Za-z0-9_-]{10}',value,re.I),"foreign asset "+key)
        if key not in ('survey.js','admin/admin.js'):
            require(not re.search(r"fetch\s*\(|Storage\b",value),"unexpected network/storage")
    result={'assets/'+k:v.encode() for k,v in data.items()}
    if interactive:
        for name in WORKER_FILES:
            src=HERE if name=='wrangler.jsonc' else HERE.parent/'q550'
            result[name]=source(src/name).encode()
        validate_config(json.loads(result["wrangler.jsonc"]))
    return result

def verify(dest, files):
    require(dest.is_dir() and dest.resolve()==dest.absolute(),"invalid directory")
    paths=list(dest.rglob('*'))
    dirs={p for f in files for p in (dest/f).parents if p.is_relative_to(dest) and p!=dest}
    require(set(paths)==dirs|{dest/f for f in files},"missing/extra file")
    for p in paths:
        require(not p.is_symlink(),"symlink")
        if p in dirs:
            require(p.is_dir(),"directory")
        else:
            require(p.is_file() and p.stat().st_nlink==1 and p.read_bytes()==files[str(p.relative_to(dest))],"unreviewed change")
    return fingerprint(files)

def write(dest,files):
    require(not dest.resolve().is_relative_to(ROOT) and dest.resolve()==dest.absolute(),"new private directory required")
    dest.mkdir(exist_ok=False,parents=True,mode=0o700)
    for name,value in files.items():
        p=dest/name
        p.parent.mkdir(exist_ok=True,parents=True)
        with p.open('xb') as f:
            f.write(value)
    return verify(dest,files)

if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('action',choices=['build','verify'])
    a.add_argument('folder',type=Path)
    a.add_argument('--lab',action='store_true')
    a.add_argument('--contact-file',type=Path)
    args=a.parse_args()
    contact=None
    if args.contact_file:
        require(not args.contact_file.resolve().is_relative_to(ROOT),'external contact file required')
        contact=args.contact_file.read_text().strip()
    files=build(args.lab,contact)
    digest=(write if args.action=='build' else verify)(args.folder.parent.resolve() / args.folder.name,files)
    print(json.dumps(dict(sha256=digest,mode='local-lab' if args.lab else 'static-review',files=len(files),bytes=sum(map(len,files.values())),release=False)))
