"""Private bundle boundary tests using synthetic data."""
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import runpy
import unittest

package = runpy.run_path(str(Path(__file__).resolve().parents[1]/'scripts/naru-q327-bundle.py'))['package']


class BundleTest(unittest.TestCase):
    def setUp(self):
        row = dict(own=2, values=[3, 4], weight=.4, years=None, grade='E',
                   dates=['20261130'], common=1, warning='review')
        self.profiles = {'000001': dict(code='000001', peers=['000002','000003'], methods={'pbr': row})}
        self.raw = dict(schema=1, rules='naru-q326-v1', basisMonth='202611',
                        members={'000001':['000002','000003']},groups={'000001':{'pbr':deepcopy(row)}})

    def seal(self):
        digest = hashlib.sha256(json.dumps(self.raw,sort_keys=True,separators=(',',':')).encode()).hexdigest()
        return dict(**self.raw, version=digest)

    def test_good(self):
        self.assertEqual(package(self.profiles,self.seal())['000001']['methods']['pbr']['warning'],'review')

    def test_reverse(self):
        self.raw['members']['000001'].reverse()
        with self.assertRaisesRegex(ValueError, 'order'):
            package(self.profiles,self.seal())

    def test_changed(self):
        self.raw['groups']['000001']['pbr']['own'] = 20
        with self.assertRaisesRegex(ValueError, 'reconcile'):
            package(self.profiles,self.seal())

    def test_future(self):
        self.raw['basisMonth']='202610'
        with self.assertRaisesRegex(ValueError, 'outside'):
            package(self.profiles,self.seal())

    def test_tamper(self):
        data = self.seal()
        data['basisMonth']='202612'
        with self.assertRaisesRegex(ValueError, 'version'):
            package(self.profiles,data)
