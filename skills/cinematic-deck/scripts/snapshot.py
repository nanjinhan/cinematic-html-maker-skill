#!/usr/bin/env python3
"""Render every scene × beat (and every transition midpoint) of a built deck in headless Chrome.

usage: python3 snapshot.py <deck.html> <shots-dir> [--size 1280x720] [--mid] [--only id1,id2]
                           [--no-trans] [--perf] [--beat-time end|<seconds>] [--pdf handout.pdf]

Writes  sNN-<id>-bK.png      end state of beat K
        sNN-<id>-bK-mid.png  halfway through beat K           (--mid)
        tNN-<id>.png         transition INTO scene NN at 50 %  (unless --no-trans)
        contact.jpg          all end-state frames on one sheet
        --pdf FILE           one page per beat end-state (use --size 1920x1080 --no-trans for print quality)
Prints  JS / shader errors (exit code 1), text-outside-stage warnings, flat-frame warnings,
        and with --perf the software-render cost per scene at 960×540.
"""
import argparse, asyncio, json, os, shutil, sys
from pathlib import Path

CANDIDATES = [os.environ.get("CHROME", ""), "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable",
              "/usr/bin/chromium", "/usr/bin/chromium-browser", shutil.which("chromium") or "", shutil.which("google-chrome") or ""]
FLAGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl",
         "--autoplay-policy=no-user-gesture-required"]
PERF_WARN_MS = 1500  # software (SwiftShader) ms per frame at 960×540; heavier scenes risk stutter on laptops


async def launch(p):
    for exe in CANDIDATES:
        if exe and Path(exe).exists():
            return await p.chromium.launch(executable_path=exe, args=FLAGS)
    return await p.chromium.launch(args=FLAGS)


def flat(path):
    try:
        from PIL import Image, ImageStat
        st = ImageStat.Stat(Image.open(path).convert("L").resize((160, 90)))
        return st.stddev[0] < 1.5
    except Exception:
        return False


def contact(files, out, cols=4, w=480):
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        return
    if not files:
        return
    h = w * 9 // 16
    rows = (len(files) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * w, rows * (h + 28)), (16, 17, 21))
    d = ImageDraw.Draw(sheet)
    font = None
    for f in ("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        if Path(f).exists():
            font = ImageFont.truetype(f, 16)
            break
    for i, f in enumerate(files):
        x, y = (i % cols) * w, (i // cols) * (h + 28)
        sheet.paste(Image.open(f).convert("RGB").resize((w, h)), (x, y + 28))
        d.text((x + 8, y + 5), f.stem, fill=(225, 228, 235), font=font)
    sheet.save(out, quality=84)


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("html")
    ap.add_argument("out")
    ap.add_argument("--size", default="1280x720")
    ap.add_argument("--mid", action="store_true")
    ap.add_argument("--only", default="")
    ap.add_argument("--no-trans", action="store_true")
    ap.add_argument("--perf", action="store_true")
    ap.add_argument("--beat-time", default="end")
    ap.add_argument("--pdf", default="")
    a = ap.parse_args()
    W, H = (int(v) for v in a.size.lower().split("x"))
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    for old in list(out.glob("s*.png")) + list(out.glob("t*.png")):
        old.unlink()
    only = {s for s in a.only.split(",") if s}
    from playwright.async_api import async_playwright
    problems, warnings_seen, ends = [], set(), []
    async with async_playwright() as p:
        b = await launch(p)
        pg = await b.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
        console = []
        pg.on("console", lambda m: console.append(f"{m.type}: {m.text}") if m.type in ("error",) else None)
        pg.on("pageerror", lambda e: console.append(f"pageerror: {e}"))
        await pg.goto(Path(a.html).resolve().as_uri() + "?headless&px=1")
        try:
            await pg.wait_for_function("window.ready === true", timeout=240000)
        except Exception:
            problems.append("deck never became ready (window.ready) — check console errors below")
        seen_err = 0

        async def check(label):
            nonlocal seen_err
            errs = await pg.evaluate("window.__errors || []")
            for e in errs[seen_err:]:
                problems.append(f"[{label}] {e}")
            seen_err = len(errs)

        await check("boot")
        scenes = await pg.evaluate("window.__deck ? window.__deck.list() : []")
        if not scenes:
            problems.append("no scenes reported by window.__deck.list()")
        for i, sc in enumerate(scenes):
            if only and sc["id"] not in only:
                continue
            for k, bt in enumerate(sc["beats"]):
                times = [("", bt["delay"] + bt["dur"] + .3 if a.beat_time == "end" else float(a.beat_time))]
                if a.mid:
                    times.append(("-mid", bt["delay"] + bt["dur"] * .5))
                for suffix, t in times:
                    name = out / f"s{i + 1:02d}-{sc['id']}-b{k + 1}{suffix}.png"
                    try:
                        await pg.evaluate(f"window.__deck.test.seek({json.dumps(sc['id'])}, {k}, {t})")
                        await pg.screenshot(path=str(name))
                        if not suffix:
                            ends.append(name)
                        if flat(name):
                            warnings_seen.add(f"{name.name}: frame is a single flat color — scene may not be drawing")
                    except Exception as e:
                        problems.append(f"[{sc['id']} beat {k + 1}] {str(e).splitlines()[0][:300]}")
                    await check(f"{sc['id']} beat {k + 1}")
            if i > 0 and not a.no_trans:
                name = out / f"t{i + 1:02d}-{sc['id']}.png"
                try:
                    await pg.evaluate(f"window.__deck.test.trans({json.dumps(sc['id'])}, 0.5)")
                    await pg.screenshot(path=str(name))
                except Exception as e:
                    problems.append(f"[transition into {sc['id']}] {str(e).splitlines()[0][:300]}")
                await check(f"transition into {sc['id']}")
        for w in await pg.evaluate("window.__warnings || []"):
            warnings_seen.add(w)
        perf = []
        if a.perf and scenes:
            await pg.set_viewport_size({"width": 960, "height": 540})
            await pg.evaluate("window.__deck.test.resize()")
            for sc in scenes:
                if only and sc["id"] not in only:
                    continue
                last = len(sc["beats"]) - 1
                await pg.evaluate(f"window.__deck.test.seek({json.dumps(sc['id'])}, {last}, 2)")
                ms = await pg.evaluate(f"window.__deck.test.perf({json.dumps(sc['id'])}, 3)")
                perf.append((sc["id"], ms))
        await b.close()
    contact(ends, out / "contact.jpg")
    if a.pdf and ends:
        from PIL import Image
        pages = [Image.open(f).convert("RGB") for f in ends]
        pages[0].save(a.pdf, save_all=True, append_images=pages[1:], resolution=144)
        print(f"PDF handout → {a.pdf} ({len(pages)} pages)")
    for c in console:
        if "GPU stall" not in c and c not in "\n".join(problems):
            problems.append("console " + c[:300])
    print(f"{len(ends)} beat frames → {out}/  (contact sheet: {out / 'contact.jpg'})")
    for sid, ms in perf:
        flag = "  ← heavy: simplify (fewer raymarch steps / lower target scale)" if ms > PERF_WARN_MS else ""
        print(f"perf {sid:<18} {ms:7.0f} ms/frame (software, 960×540){flag}")
    for w in sorted(warnings_seen):
        print("WARN  " + w)
    for e in problems:
        print("ERROR " + e)
    if problems:
        print(f"\n{len(problems)} error(s). Fix them, rebuild, re-run.")
        sys.exit(1)
    print("no errors")


if __name__ == "__main__":
    asyncio.run(main())
