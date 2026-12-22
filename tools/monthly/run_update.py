"""Replay normalized private input and export the current aggregate bundle for a test build."""
import argparse
import json
import os
from pathlib import Path

from dart_archive import encoded, replace_cache
from recovery import require
from update import Checkpoint


def checked_path(path):
    require(Path(__file__).resolve().parents[2] not in path.resolve().parents, 'private path outside checkout required')
    return path


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--checkpoint', type=Path, required=True)
    cli.add_argument('--baseline', type=Path)
    cli.add_argument('--days', type=Path, required=True)
    cli.add_argument('--through', required=True)
    cli.add_argument('--web-build', required=True)
    cli.add_argument('--bundle', type=Path, required=True)
    args = cli.parse_args()
    os.umask(0o077)
    checkpoint = checked_path(args.checkpoint)
    checkpoint.parent.mkdir(parents=True, exist_ok=True)
    update = Checkpoint(checkpoint)
    if args.baseline:
        baseline = json.loads(checked_path(args.baseline).read_text())
        if not update.db.execute('SELECT 1 FROM current_state').fetchone():
            update.seed(**baseline, build=args.web_build)
    try:
        for item in json.loads(checked_path(args.days).read_text()):
            require(item['day'] <= args.through, 'day past replay cutoff')
            update.apply(item, args.web_build)
        status = update.status(args.through)
        require(not status['pending'], 'unprocessed dates')
        replace_cache(checked_path(args.bundle), encoded(update.bundle()))
        print(json.dumps(status))
    except (ValueError, KeyError, TypeError) as error:
        print(json.dumps(update.status(args.through)))
        cli.exit(1, 'Update did not pass validation. Review the private input.\n')
    finally:
        update.db.close()


if __name__ == '__main__':
    main()
