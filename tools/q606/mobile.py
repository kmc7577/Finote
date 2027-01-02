"""Check a local static export. Usage: python tools/q606/mobile.py path/to/out"""
import os
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import expect, sync_playwright


# Test the drawn coordinates, including intermediate frames, rather than the
# numbers used to build the SVG. The boat's waterline sits at 88% of its height.
MONITOR = """() => {
  const errors = [];
  window.trailTest = {errors, samples: 0, end: 0, quiet: 0};
  const tick = () => {
    const vessel = document.querySelector(".naru-question-course .naru-vessel");
    const past = document.querySelector(".naru-question-course .naru-track");
    if (vessel && past?.points.length) {
      const box = vessel.getBoundingClientRect();
      const x = box.x + box.width * .5, y = box.y + box.height * .88;
      const next = past.ownerSVGElement.querySelector("polyline:not(.naru-track)");
      const state = window.trailTest;
      for (const [line, i] of [[past,past.points.length-1],[next,0]]) {
        if (!line?.points.length) continue;
        const p = line.points.getItem(i).matrixTransform(line.getScreenCTM());
        if (Math.hypot(p.x-x,p.y-y) > .5) errors.push([x,y,p.x,p.y]);
      }
      const bounds = past.ownerSVGElement.getBoundingClientRect();
      const at = (x - bounds.x) / bounds.width;
      state.quiet = Math.abs(at-state.end) < .00001 ? state.quiet + 1 : 0;
      state.end = at;
      state.samples++;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}"""


def check(browser, root, mode):
    prefix = re.search(r'src="(/[^"]*?)_next/', (root / "analyze/index.html").read_text())[1]
    assert not prefix.startswith("//")
    base = "http://localhost" + prefix
    errors = []

    def serve(route):
        req = route.request
        if req.method != "GET" or not req.url.startswith(base):
            errors.append("unexpected request")
            return route.abort()
        file = root / unquote(urlsplit(req.url).path[len(prefix):])
        if file.is_dir():
            file = file / "index.html"
        file = file.resolve()
        if not file.is_relative_to(root) or not file.is_file():
            return route.abort()
        return route.fulfill(path=file)

    context = browser.new_context(viewport={"width":390, "height":844}, has_touch=True,
                                  is_mobile=True, reduced_motion=mode, service_workers="block")
    context.route("**/*", serve)
    page = context.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base)
    # Local verification sheets may have loaded before hydration.
    if page.locator('.naru-pick img[src*="company-marks"]').count():
        for image in page.locator(".naru-pick img").all():
            expect(image).to_have_css("opacity","1",timeout=15000)
    page.goto(base + "analyze/#ss", wait_until="domcontentloaded")
    page.get_by_role("button", name="답하러 가기", exact=True).tap()
    choices = page.locator("main .naru-answers button")
    expect(choices).to_have_count(7)
    page.evaluate("document.fonts.ready")
    page.evaluate(MONITOR)
    before = choices.last.bounding_box()["x"]
    choices.nth(3).tap()
    page.wait_for_function("() => Math.abs(trailTest.end-1/6)<.00001 && trailTest.quiet>=3")
    for i in [4,0,1,5,6,3]:
        choices.nth(i).tap()
        expect(choices.nth(i)).to_have_attribute("aria-pressed", "true")
        assert abs(before - choices.last.bounding_box()["x"]) < 1
    expect(page.locator("main .naru-impact dl dd")).to_have_count(3)
    page.get_by_role("button", name="다음 질문", exact=True).tap()
    expect(page.locator("main .naru-answers [aria-pressed=true]")).to_have_count(0)
    choices.nth(3).focus()
    page.keyboard.press("Space")
    page.wait_for_function("() => Math.abs(trailTest.end-2/6)<.00001 && trailTest.quiet>=3")
    for width, height, zoom in [(320,568,1),(390,844,1),(844,390,1),(320,568,2)]:
        page.set_viewport_size({"width":width,"height":height})
        page.evaluate("z=>document.documentElement.style.fontSize=z*100+'%'", zoom)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        assert choices.evaluate_all("""els => els.every(e => {
            const r=e.getBoundingClientRect();
            return r.width>=44 && r.height>=44 && r.left>=0 && r.right<=innerWidth+1;
        })""")
    state = page.evaluate("window.trailTest")
    assert state["samples"] > 0 and not state["errors"] and not errors, (state,errors)
    print(mode, state, flush=True)
    context.close()


if __name__ == "__main__":
    site = Path(sys.argv[1]).resolve(strict=True)
    with sync_playwright() as pw:
        chromium = pw.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"))
        try:
            for preference in ("no-preference","reduce"):
                check(chromium, site, preference)
        finally:
            chromium.close()
