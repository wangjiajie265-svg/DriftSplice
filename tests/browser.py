from pathlib import Path
import argparse
import json
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("path", type=Path, nargs="?", default=Path("dist/DriftSplice.html"))
parser.add_argument("--channel")
parser.add_argument("--screens", type=Path)
args = parser.parse_args()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=args.channel)
    page = browser.new_page(offline=True, viewport={"width": 1400, "height": 950})
    page.set_default_timeout(7000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda req: errors.append(req.url) if req.url.startswith("http") else None)
    page.goto(args.path.resolve().as_uri())
    loc = page.locator
    loc("#export:enabled").wait_for()
    for width in (1400, 1024, 820, 320, 390):
        page.set_viewport_size({"width":width, "height":844})
        page.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))')
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        if args.screens and width in (1400,390):
            args.screens.mkdir(exist_ok=True, parents=True)
            img = "preview.png" if width == 1400 else "mobile.png"
            page.screenshot(path=args.screens / img, full_page=True)
    import struct
    assert "0.45" in loc("#worst").inner_text()
    loc("#heat").click(position={"x":90,"y":45})
    loc("#best").click()
    loc("#mono").check()
    loc("#linear").click()
    loc("#play rect").wait_for()
    loc("#tuned").click()
    loc("#play rect").wait_for()
    loc("#play").click()
    with page.expect_download() as d:
        loc("#report").click()
    report = json.loads(d.value.path().read_bytes())
    assert report["selected"]["L"] == 384000
    with page.expect_download() as d:
        loc("#export").click()
    wav = d.value.path().read_bytes()
    assert len(wav) == 56+384000*8
    assert struct.unpack_from("<HHI",wav,20)==(3,2,48000)
    k = report["analysis"]["keep"][0] - report["selected"]["s"]
    preserved = page.evaluate("Array.from(ch[0].slice(288000,288040))")
    assert all(struct.unpack_from("<f",wav,56+(k+j)*8)[0] == v for j,v in enumerate(preserved))
    loc("#length").fill("14")
    loc("#run").click()
    assert loc("#export").is_disabled()
    assert "音源" in loc("#status").inner_text()
    loc("#file").set_input_files({"name":"test.wav","mimeType":"audio/wav","buffer":wav})
    loc("#export:enabled").wait_for()
    assert "test.wav" in loc("#filename").inner_text()
    assert page.evaluate("ch[0].length") == 384000
    assert page.evaluate("ch.length") == 2
    assert page.evaluate(f"Array.from(ch[0].slice({k},{k+40}))")==preserved
    page.set_viewport_size({"width":1400, "height":950})
    box = loc("#wave").bounding_box()
    page.mouse.move(box["x"]+box["width"]*.42,box["y"]+50)
    page.mouse.down()
    page.mouse.move(box["x"]+box["width"]*.56,box["y"]+50,steps=5)
    page.mouse.up()
    loc("#export:enabled").wait_for()
    assert loc("#lock").is_checked()
    assert page.evaluate("result.keep[0] > 0")
    loc("#seam").uncheck()
    loc("#play").click()
    loc("#play rect").wait_for()
    loc("#play").click()
    loc("#listen").click()
    loc("#listen:has-text('停止')").wait_for()
    loc("#listen").click()
    assert not errors, errors
    browser.close()
    print("PASS offline desktop, mobile, interactions and exports")
