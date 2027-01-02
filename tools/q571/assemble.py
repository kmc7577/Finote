"""Offline. Requires the Q5.69 checked site and an empty destination."""
import hashlib,json,sys,shutil,subprocess,tempfile
from pathlib import Path
if not __debug__:raise SystemExit("Assertions required")
src,dest=map(lambda v:Path(v).resolve(),sys.argv[1:3])
private=sys.argv[3]=="preview"
assert private or sys.argv[3]=="production"
assert not dest.exists() and src not in dest.parents
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
manifest=json.loads((src/'manifest.json').read_bytes())
expected=manifest['files']
assert hashlib.sha256(json.dumps(expected,sort_keys=True).encode()).hexdigest()==manifest['digest']
assert all(not p.is_symlink() for p in src.rglob('*'))
assert all(sha(src/k)==v for k,v in expected.items())
assert {str(p.relative_to(src)) for p in (src/'site').rglob('*') if p.is_file()}=={k for k in expected if k.startswith('site/')}
assert ('비공개 테스트에는' in (src/'site/privacy/index.html').read_text())==private
# Old saved analyses must resolve to the exact bytes that were released.
# Only a verified production manifest may add historical copies.
assert len(sys.argv) in (4,5) and sys.argv[3] in ('preview','production')
studies='site/engine/studies/'
active=json.loads(Path('landing/lib/active-catalog.json').read_bytes())
allowed={studies+code+'-'+v['digest']+'.json' for code,v in active.items()}
if len(sys.argv)==5:
    assert not private
    previous=json.loads(Path(sys.argv[4]).read_bytes())
    assert previous['preview'] is False
    for file,digest in previous['files'].items():
        if not file.startswith('engine/studies/'):continue
        key='site/'+file
        assert expected.get(key)==digest and Path(file).name[:6] in active, file
        allowed.add(key)
assert {k for k in expected if k.startswith(studies)}==allowed
for key in allowed:
    row=json.loads((src/key).read_bytes())
    assert row['code'] in active and key==studies+row['code']+'-'+row['inputDigest']+'.json'
    if row['inputDigest']==active[row['code']]['digest']:
        assert (src/key).read_bytes()==(Path('landing/public')/key[5:]).read_bytes()
assert not (src/'site/_worker.js').exists() and not (src/'site/_routes.json').exists()
catalog=json.loads(subprocess.check_output(["node","--input-type=module","-e",'import {make} from "./tools/q557/catalog.mjs";console.log(JSON.stringify(make()))']))
assert len(catalog)==200 and sum(len(set(r['options'])-{'none','peer'}) for r in catalog.values())==838
assert catalog==json.loads((src/'entry.mjs').read_text().split('export default beta(')[1].rsplit(',',1)[0])
shutil.copytree(src/'site',dest)
with tempfile.TemporaryDirectory(dir='tools/q571') as tmp:
    entry=Path(tmp)/'entry.mjs'
    code='import {createPages} from "../pages.mjs";export default createPages('+','.join(json.dumps(v,ensure_ascii=False) for v in [catalog if private else {},private,'0'*64,manifest['noticeConfigured']])+');'
    entry.write_text(code)
    args=['esbuild',str(entry),'--bundle','--format=esm','--platform=browser','--target=es2022','--charset=utf8','--outfile='+str(dest/'_worker.js')]
    subprocess.run(args,check=True)
worker=dest/'_worker.js'
bundle=worker.read_bytes()
# Review id covers the pre-injection bundle and the source pack.
stamp=hashlib.sha256(bundle+manifest['digest'].encode()).hexdigest()
assert bundle.count(b'0'*64)==1
worker.write_bytes(bundle.replace(b'0'*64,stamp.encode()))
(dest/'_routes.json').write_text(json.dumps(dict(version=1,include=["/*"],exclude=[])))
assert all(not f.name.startswith('.') and not f.name.endswith(('.map','.sqlite','.env','.zip','.sql')) for f in dest.rglob('*'))
data=dict(preview=private,build=stamp,files={str(p.relative_to(dest)):sha(p) for p in sorted(dest.rglob('*')) if p.is_file()})
dest.with_suffix('.json').write_text(json.dumps(data))
print(sys.argv[3],stamp,len(data['files']))
