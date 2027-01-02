"""Local-only check of the changed survey catalogue. Two synthetic entries per revised prompt."""
import json
import subprocess
import sys
from pathlib import Path

root=Path(__file__).resolve().parents[1]/"q619"
old,new=(json.loads(Path(p).read_text()) for p in sys.argv[1:3])
assert set(new)==set(old) and len(new)==200
changed=[k for k in new if old[k]['digest']!=new[k]['digest']]
assert len(changed)==72
assert sum(len([i for i in row['options'] if i not in ('none','peer')]) for row in new.values())==838
proc=subprocess.Popen(['node',str(root/'local.mjs'),sys.argv[2]],text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
def send(path,body=None):
    print(json.dumps(dict(path=path,body=body)),file=proc.stdin,flush=True)
    return json.loads(proc.stdout.readline())

picked={}
try:
    now=send('/api/guest/v1')[1]['now']
    for k,code in enumerate(changed):
        if k and k%6==0:
            now=send('test-minute')[1]['now']
        first=next(x for x in new[code]['options'] if x not in ('peer','none'))
        picked[code]=first
        for i,id_ in enumerate((first,'understand:partly')):
            body=dict(action='save',code=code,id=id_,token=f'{now:012x}{k*2+i:052x}',notice='survey-5')
            assert send('/api/guest/v1',json.dumps(dict(body,digest=old[code]['digest'])))[0]==400
            current=json.dumps(dict(body,digest=new[code]['digest']))
            assert send('/api/guest/v1',current)[0]==200
            assert send('/api/guest/v1',current)[0]==200
    status,result=send('/api/admin/summary')
    assert status==200 and result['previous']==0 and result['total']==72 and result['comprehension']['total']==72
    assert len(result['companies'])==72
    for row in result['companies']:
        item=new[row['code']]
        assert row['version']==item['digest'] and row['comprehension']['total']==1
        question=picked[row['code']]
        assert row['questions']==[dict(id=question,title=item['options'][question],n=1)]
    assert send('expire')[1]['n']==0
    print('72 revised companies, 144 synthetic submissions, 144 replays, 144 stale versions, dashboard and expiry OK')
finally:
    proc.stdin.close()
    assert proc.wait(timeout=10)==0
