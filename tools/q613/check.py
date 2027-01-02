"""Check a packaged NARU Pages build against the existing beta. GET only."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import re
import time

SITE = "https://naru-ur-analyst.pages.dev"
CATALOG = Path(__file__).resolve().parents[2] / "landing/lib/active-catalog.json"


def require(ok, label):
    if not ok:
        raise ValueError(label)


def targets(catalog, files):
    require(len(catalog) == 200, "company count")
    for code, item in catalog.items():
        require(re.fullmatch(r"[0-9]{6}", code) and re.fullmatch(r"[a-f0-9]{16}", item["digest"]), code)
        for folder, suffix in (("studies", "-" + item["digest"] + ".json"),
                               ("company", ".js"), ("insights", ".json")):
            name = f"engine/{folder}/{code}{suffix}"
            require(name in files, "missing " + name)
    for name in ("index.html", "analyze/index.html", "privacy/index.html", "sources/index.html",
                 "engine/overview/005930.json", "engine/overview/271560.json",
                 "engine/projection-core.js", "engine/report-fonts.json"):
        require(name in files, "missing " + name)
    # Workers and route definitions are control files, never public assets.
    for name, digest in sorted(files.items()):
        if name in ("_worker.js", "_routes.json"):
            continue
        require(re.fullmatch(r"[A-Za-z0-9._/-]+", name) and
                all(p and not p.startswith(".") for p in name.split("/")), name)
        require(re.fullmatch("[0-9a-f]{64}", digest), name)
        route = name[:-10] if name == "index.html" or name.endswith("/index.html") else name
        yield "/" + route, digest


def check(client, pair, pause=time.sleep):
    import httpx
    path, expected = pair
    for attempt in range(3):
        try:
            r = client.get(SITE + path)
            if r.status_code == 200:
                actual = sha256(r.content).hexdigest()
                return None if actual == expected else dict(path=path, error="digest", actual=actual)
            reason = str(r.status_code)
            if r.status_code < 500 and r.status_code != 429:
                break
        except httpx.TransportError as e:
            reason = type(e).__name__
        if attempt < 2:
            pause(2 ** attempt)
    return dict(path=path, error=reason)


def main():
    import httpx
    import ssl
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    data = json.loads(args.manifest.read_bytes())
    require(data["preview"] is False, "production manifest required")
    require(not args.report.exists(), "choose a new report file")
    catalog = json.loads(CATALOG.read_bytes())
    pairs = list(targets(catalog, data["files"]))
    failures = []
    with httpx.Client(verify=ssl.create_default_context(), follow_redirects=False, timeout=20,
                      headers={"User-Agent": "Mozilla/5.0 (compatible; NaruReleaseCheck/1.0)"}) as client:
        with ThreadPoolExecutor(max_workers=4) as pool:
            for n, err in enumerate(pool.map(lambda pair: check(client, pair), pairs), 1):
                if err:
                    failures.append(err)
                if n % 100 == 0:
                    print(n, "checked,", len(failures), "failed", flush=True)
        guest = client.get(SITE + "/api/guest/v1")
        require(guest.status_code == 200, "survey availability")
        info = guest.json()
    result = dict(build=data["build"], companies=len(catalog), assets=len(pairs),
                  failed=len(failures), failures=failures, survey=info.get("notice"), open=info.get("open"))
    with args.report.open("x", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
    print(len(pairs), "checked,", len(failures), "failed", result["survey"], result["open"])
    return int(bool(failures) or result["open"] is not True or result["survey"] != "survey-5")


if __name__ == "__main__":
    raise SystemExit(main())
