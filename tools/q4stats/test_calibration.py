import json
from math import prod
from pathlib import Path
import unittest
import os

from calibration import observations, nonoverlap, widths, pair


class CalibrationTests(unittest.TestCase):
    def test_intervals(self):
        end=2025*12+12
        levels={i:1 for i in range(end-35,end+1)}
        for i in range(end-11,end+1):levels[i]=2
        self.assertEqual(dict(observations(levels,15))[end],1)
        self.assertEqual(dict(observations(levels,24))[end],1)
        levels[end-18]=None
        self.assertNotIn(end,dict(observations(levels,15)))
        levels[end-18]=0
        self.assertNotIn(end,dict(observations(levels,15)))

    def test_independence(self):
        samples=[(i*12,.1) for i in range(1,11)]
        self.assertEqual(nonoverlap(samples,24),samples[::3])
        self.assertIsNone(widths(samples,24))

    def test_direction(self):
        values,counts,pooled=widths([(i*36,x) for i,x in enumerate([-.1,.5,-.45,.3,.02,-.18])],24)
        self.assertEqual(counts,[3,3])
        self.assertEqual(pooled,[])
        self.assertAlmostEqual(values[0],-.315)
        self.assertAlmostEqual(values[4],.4)
        self.assertEqual(values[2::3],[0,0])
        self.assertEqual(pair([1,2,3,4,5],'halves'),(1.5,4.5))

    def test_sparse_direction(self):
        values,counts,pooled=widths([(i*36,x) for i,x in enumerate([.1,.5,.3])],24)
        self.assertEqual(counts,[0,3])
        self.assertEqual(pooled,[-1])
        self.assertAlmostEqual(values[0],1/(1.5*1.3)**.5-1)

    @unittest.skipUnless(os.getenv('Q4_DATA'),'offline production data optional')
    def test_saved_outputs(self):
        dest=Path(os.environ['Q4_DATA'])
        rates=json.loads((dest/'rates.json').read_text())
        evidence=json.loads((dest/'evidence.json').read_text())
        self.assertEqual(len(rates),970)
        self.assertEqual(sum(r['series']=='schedule' for r in rates.values()),6)
        for qid,r in rates.items():
            a,b,c,d,e,f,g=r['rates']
            self.assertTrue(-1<a<b<0<d<e and c==f==g==0,qid)
            self.assertEqual(r['n'],r['down']+r['up'])
            if r['series']=='schedule':continue
            month=6 if '189690' in qid else 12
            key=f"{r['series']}-{r['horizon']}-{month}"
            source=evidence[key]
            ns=source['nonoverlap']
            self.assertTrue(all(x[0]-y[0]>=12+r['horizon'] for x,y in zip(ns[1:],ns)))
            base=widths(source['observations'],r['horizon'])[0]
            for step,value in enumerate(r['rates']):
                self.assertAlmostEqual((1+value)**r['parts']-1,base[step],delta=1e-6)


if __name__=='__main__':unittest.main()
