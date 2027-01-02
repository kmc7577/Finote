"""Generate offline example configurations. No public routing, credentials, or live DB."""
import json,subprocess,sys,tempfile,hashlib
from pathlib import Path
if not __debug__:raise SystemExit("Assertions required")
pack,site,out=map(lambda v:Path(v).resolve(),sys.argv[1:4])
meta=json.loads(site.with_suffix('.json').read_bytes())
assert not meta['preview'] and not out.exists()
assert meta['files']=={str(f.relative_to(site)):hashlib.sha256(f.read_bytes()).hexdigest() for f in site.rglob('*') if f.is_file()}
assert (site/'_worker.js').read_text().count(meta['build'])==1
catalog=json.loads(subprocess.check_output(["node","--input-type=module","-e",'import {make} from "./tools/q557/catalog.mjs";console.log(JSON.stringify(make()))']))
assert catalog==json.loads((pack/'entry.mjs').read_text().split('export default beta(')[1].rsplit(',',1)[0])
assert all(hashlib.sha256(f.read_bytes()).hexdigest()==meta['files'][str(f.relative_to(pack/'site'))] for f in (pack/'site').rglob('*') if f.is_file())
notice=json.loads((pack/'manifest.json').read_bytes())['noticeConfigured']
assert (pack/'entry.mjs').read_text().strip().endswith(','+json.dumps(notice)+');')
out.mkdir(mode=0o700)
for role in ['feedback','admin','password-admin']:
    dest=out/role
    dest.mkdir()
    with tempfile.TemporaryDirectory(dir='tools/q571') as tmp:
        entry=Path(tmp)/'entry.mjs'
        if role=='feedback':
            code='import {service} from "../service.mjs";export default service('+json.dumps(catalog,ensure_ascii=False)+','+json.dumps(meta['build'])+','+json.dumps(notice)+');'
        elif role=='password-admin':
            code='import {passwordAdmin} from "../password-admin.mjs";export default passwordAdmin('+json.dumps(catalog,ensure_ascii=False)+','+json.dumps(meta['build'])+','+json.dumps(notice)+');'
        else:
            code='export {default} from '+json.dumps(str(pack/'entry.mjs'))+';'
        entry.write_text(code)
        subprocess.run(['esbuild',str(entry),'--bundle','--format=esm','--platform=browser','--target=es2022','--charset=utf8','--outfile='+str(dest/'entry.mjs')],check=True)
    config=json.loads((pack/'wrangler.example.json').read_bytes())
    config.pop('assets')
    config['name']='naru-offline-'+role
    config['vars']={'STAGE':'pages-feedback' if role=='feedback' else 'guest200','BUILD_HASH':meta['build'],'RELEASE':'closed','SURVEY_ENABLED':'0'}
    if role=='feedback':config['vars']['PUBLIC_ORIGIN']='https://naru-ur-analyst.pages.dev'
    else:
        config['vars']['HOST_ROLE']='admin'
        config.pop('triggers')
        config['ratelimits'][0]['namespace_id']='571'
    if role=='password-admin':
        config['ratelimits'].append(dict(name='ADMIN_LOGIN_LIMIT',namespace_id='583',simple=dict(limit=5,period=60)))
    assert not config['workers_dev'] and not config['preview_urls'] and not config.get('routes')
    (dest/'wrangler.example.json').write_text(json.dumps(config,indent=2))
print('Offline service and admin. No live deployment.')
