"""Repeat the inventory for the current 839-question studies, using the frozen reference ledger."""
from inventory import run
from pathlib import Path
import sys

if __name__=='__main__':
    if len(sys.argv)!=4:
        raise SystemExit('delta.py FROZEN_ENGINE NEW_ENGINE DEST')
    frozen,latest,out=map(Path,sys.argv[1:])
    run(frozen,out.parent.parent,out/'current',latest)
