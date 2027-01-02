"""Ensure the local rehearsal cannot enter the static review by accident."""
import json, os, tempfile, unittest
from pathlib import Path
from build import build, verify, validate_config, write

class ReleaseBoundary(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dest=Path(tmp.name).resolve()/'trial'
        self.files=build()
        write(self.dest,self.files)

    def test_private_public_separation(self):
        self.assertEqual(len(self.files),8)
        self.assertEqual(len(build(True)),16)
        with self.assertRaises(ValueError): verify(self.dest,build(True))
        with self.assertRaises(FileExistsError): write(self.dest,build(True))
        self.assertIn(b"connect-src 'none'",self.files["assets/_headers"])

    def test_unlisted_and_mutation(self):
        for name in [".dev.vars","assets/survey.js","assets/worker.mjs","assets/active-catalog.json"]:
            path=self.dest/name
            path.touch()
            with self.assertRaises(ValueError): verify(self.dest,self.files)
            path.unlink()
        (self.dest/'assets/practice.js').write_text("changed")
        with self.assertRaises(ValueError):verify(self.dest,self.files)

    def test_link(self):
        p=self.dest/'assets/index.html'
        other=self.dest.parent/'other'
        os.link(p,other)
        with self.assertRaises(ValueError):verify(self.dest,self.files)
        p.unlink()
        p.symlink_to(other)
        with self.assertRaises(ValueError):verify(self.dest,self.files)

    def test_contact(self):
        for c in ["a@example.com<script>", "a@example.com\nb@example.com"]:
            with self.assertRaises(ValueError):build(True,c)
        self.assertEqual([k for k,v in build(False,"a@example.com").items() if v!=self.files[k]],['assets/privacy/index.html'])

    def test_config(self):
        for target,key,value in [(None,"workers_dev",True),(None,"routes",[]),("assets","run_worker_first",False),
                                 ("d1_databases","remote",True),("vars","SURVEY_ENABLED","1")]:
            cfg=json.loads(build(True)["wrangler.jsonc"])
            dest=cfg[target] if target else cfg
            if isinstance(dest,list):dest=dest[0]
            dest[key]=value
            with self.assertRaises(ValueError):validate_config(cfg)

if __name__=="__main__":unittest.main()
