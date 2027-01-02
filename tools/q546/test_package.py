"""Closed-by-default packaging checks, using only fictional strings."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from unittest.mock import patch
import json
import os
import sys
import package as app

class Rules(TestCase):
    def setUp(self):
        self.tmp=TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.folder=self.root/"files"
        self.fields={k:"가상 검증용 문구" for k in app.PREVIEW}
        self.fields.update(CONTACT="연습 담당 feedback@test.invalid",EFFECTIVE="2026-12-01")
    def invoke(self,*args):
        with patch.object(sys,'argv',['package.py',*map(str,args)]):
            app.main()
    def test_separate_modes(self):
        self.invoke('review',self.folder)
        self.invoke('verify',self.folder)
        with self.assertRaises(FileExistsError):
            self.invoke('review',self.folder)
        with self.assertRaises(ValueError):
            self.invoke('candidate',self.root/"new")
        with self.assertRaises(ValueError):
            self.invoke('check-candidate',self.folder)
    def test_tamper(self):
        self.invoke('review', self.folder)
        p=self.folder/'practice.js'
        p.write_bytes(p.read_bytes()+b' ')
        with self.assertRaises(ValueError):
            self.invoke('verify',self.folder)
    def test_extra(self):
        self.invoke('review',self.folder)
        for name in ['.env','engine','functions','_worker.js','old.json','admin.html','site.css.map']:
            with self.subTest(name=name), TemporaryDirectory() as scratch:
                tmp=Path(scratch)
                import shutil
                shutil.copytree(self.folder,tmp/'data')
                (tmp/'data'/name).write_text('dummy')
                with self.assertRaises(ValueError):
                    self.invoke('verify',tmp/'data')
    def test_links(self):
        self.invoke('review',self.folder)
        (self.root/'pointer').symlink_to(self.folder)
        with self.assertRaises(ValueError):
            self.invoke('verify',self.root/'pointer')
        os.link(self.folder/'practice.js',self.root/'other')
        with self.assertRaises(ValueError):
            self.invoke('verify',self.folder)
    def test_exact_review_required(self):
        file=self.root/'policy.json'
        file.write_text(json.dumps(self.fields))
        sha=app.fingerprint(app.pack(self.fields))
        for wrong in (app.fingerprint(app.pack()),"stale"):
            with self.assertRaises(ValueError):
                self.invoke("candidate",self.folder,'--policy',file,'--reviewed-sha256',wrong)
            self.assertFalse(self.folder.exists())
        self.invoke("candidate",self.folder,"--policy",file,"--reviewed-sha256",sha)
        self.invoke("check-candidate",self.folder,"--policy",file,"--reviewed-sha256",sha)
        with self.assertRaises(ValueError):
            self.invoke("verify",self.folder)
    def test_notice(self):
        for fields in ({},app.PREVIEW,dict(self.fields,ACCESS=""),dict(self.fields,EFFECTIVE="not-date"),
                    dict(self.fields,OPERATOR="<script>"),dict(self.fields,TRANSFERS="확인 중"),dict(self.fields,CONTACT="none")):
            with self.assertRaises(ValueError):
                app.pack(fields)
    def test_routes(self):
        data=app.pack()
        self.assertEqual(len(data),8)
        self.assertIn(b"connect-src 'none'",data["_headers"])
        self.assertNotIn(b'/analyze',b''.join(data.values()))
        self.assertIn(b'noindex',data['_headers'])

if __name__=="__main__":main()
