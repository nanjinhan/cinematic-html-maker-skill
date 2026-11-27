#!/usr/bin/env python3
"""Bundle a cinematic-deck source folder into ONE offline .html file.

usage: python3 build.py <deck-dir> <out.html> [--max-image 2560] [--no-subset]

deck-dir layout
  deck.json            title, lang, audio, hud, fonts
  scenes/*.js          one CD.scene({...}) per file, bundled in file-name order
  transitions/*.js     optional CD.transition(name, {...}) files
  assets/*             images or other files, exposed as cd.asset(name) / cd.image(name)

fonts in deck.json: {"key": {"family": "Deck Sans", "src": ..., "weight": "400"}}
  src = "@skill/fonts/PretendardVariable.ttf"   (bundled with this skill)
        "system:Noto Serif CJK KR:Bold"          (any installed font, via fontconfig)
        "fonts/MyFont.ttf"                        (relative to deck-dir)
Fonts are subset to the characters used in the deck and renamed to `family`
(keeps OFL Reserved Font Names out of modified fonts).
"""
import argparse, base64, io, json, mimetypes, os, re, shutil, subprocess, sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
ENGINE = SKILL / "engine"
EXTRA_CHARS = "·…–—‘’“”•→←↑↓↗↘×÷±≈≠≤≥∞%‰°′″⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺₩€£¥©®™「」『』《》〈〉①②③④⑤"


def die(msg):
    print("BUILD ERROR: " + msg, file=sys.stderr)
    sys.exit(1)


def resolve_font(src, deck):
    if src.startswith("@skill/"):
        p = SKILL / src[len("@skill/"):]
        return (str(p), 0) if p.exists() else None
    if src.startswith("system:"):
        spec = src[len("system:"):]
        fam, _, style = spec.partition(":")
        pattern = fam + (":style=" + style if style else "")
        try:
            out = subprocess.run(["fc-match", "-f", "%{file}|%{index}|%{family}", pattern],
                                 capture_output=True, text=True, timeout=20).stdout.strip()
        except Exception:
            return None
        if not out:
            return None
        f, idx, got = (out.split("|") + ["0", ""])[:3]
        if fam.split()[0].lower() not in got.lower():
            print(f"  ! fontconfig matched '{got}' for '{fam}' — not installed here", file=sys.stderr)
            return None
        return (f, int(idx or 0))
    p = (deck / src)
    return (str(p), 0) if p.exists() else None


def used_chars(deck):
    text = []
    for sub in ("scenes", "transitions"):
        for f in sorted((deck / sub).glob("*.js")) if (deck / sub).exists() else []:
            text.append(f.read_text(encoding="utf-8"))
    text.append((deck / "deck.json").read_text(encoding="utf-8"))
    blob = "\n".join(text)
    chars = set(blob)
    for m in re.finditer(r"\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})", blob):
        try:
            chars.add(chr(int(m.group(1) or m.group(2), 16)))
        except ValueError:
            pass
    chars |= {chr(c) for c in range(32, 127)} | set(EXTRA_CHARS)
    return "".join(sorted(c for c in chars if c.isprintable() or c == " "))


def rename_font(font, family):
    sub = "Regular"
    name = font["name"]
    for rec in name.names:
        if rec.nameID == 2:
            try:
                sub = rec.toUnicode()
            except Exception:
                pass
            break
    full = family if sub in ("Regular", "") else f"{family} {sub}"
    ps = re.sub(r"[^A-Za-z0-9-]", "", family) + "-" + re.sub(r"[^A-Za-z0-9]", "", sub or "Regular")
    for rec in list(name.names):
        if rec.nameID in (1, 16):
            name.setName(family, rec.nameID, rec.platformID, rec.platEncID, rec.langID)
        elif rec.nameID in (3, 4, 18):
            name.setName(full, rec.nameID, rec.platformID, rec.platEncID, rec.langID)
        elif rec.nameID == 6:
            name.setName(ps, rec.nameID, rec.platformID, rec.platEncID, rec.langID)
    if "CFF " in font:
        cff = font["CFF "].cff
        cff.fontNames = [ps]
        td = cff.topDictIndex[0]
        for k, v in (("FamilyName", family), ("FullName", full)):
            if hasattr(td, k):
                setattr(td, k, v)


def subset_font(path, index, chars, family, do_subset=True):
    import logging
    from fontTools import subset
    logging.getLogger("fontTools").setLevel(logging.ERROR)
    opts = subset.Options()
    try:
        import brotli  # noqa: F401
        opts.flavor, mime = "woff2", "font/woff2"
    except ImportError:
        opts.flavor, mime = "woff", "font/woff"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.notdef_outline = True
    opts.hinting = False
    opts.desubroutinize = True
    opts.font_number = index
    font = subset.load_font(path, opts, dontLoadGlyphNames=True)
    if do_subset:
        s = subset.Subsetter(opts)
        s.populate(text=chars)
        s.subset(font)
    rename_font(font, family)
    buf = io.BytesIO()
    subset.save_font(font, buf, opts)
    return f"data:{mime};base64," + base64.b64encode(buf.getvalue()).decode(), len(buf.getvalue())


def encode_asset(p, max_dim):
    ext = p.suffix.lower()
    raw = p.read_bytes()
    if ext in (".jpg", ".jpeg", ".png", ".webp"):
        try:
            from PIL import Image
            im = Image.open(io.BytesIO(raw))
            if max(im.size) > max_dim or len(raw) > 900_000:
                im.thumbnail((max_dim, max_dim))
                out = io.BytesIO()
                if ext in (".jpg", ".jpeg") or (im.mode not in ("RGBA", "LA", "P")):
                    im.convert("RGB").save(out, "JPEG", quality=86, optimize=True, progressive=True)
                    mime = "image/jpeg"
                else:
                    im.save(out, "PNG", optimize=True)
                    mime = "image/png"
                raw = out.getvalue()
                return f"data:{mime};base64," + base64.b64encode(raw).decode(), len(raw)
        except Exception as e:
            print(f"  ! could not recompress {p.name}: {e}", file=sys.stderr)
    mime = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
    return f"data:{mime};base64," + base64.b64encode(raw).decode(), len(raw)


def js_safe(s):
    return s.replace("</script", "<\\/script").replace("<!--", "<\\!--")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("deck")
    ap.add_argument("out")
    ap.add_argument("--max-image", type=int, default=2560)
    ap.add_argument("--no-subset", action="store_true")
    a = ap.parse_args()
    deck = Path(a.deck).resolve()
    if not (deck / "deck.json").exists():
        die(f"{deck}/deck.json not found")
    cfg = json.loads((deck / "deck.json").read_text(encoding="utf-8"))
    scenes = sorted((deck / "scenes").glob("*.js"))
    if not scenes:
        die("no scenes/*.js files")
    trans = sorted((deck / "transitions").glob("*.js")) if (deck / "transitions").exists() else []

    node = shutil.which("node")
    if node:
        for f in trans + scenes:
            r = subprocess.run([node, "--check", str(f)], capture_output=True, text=True)
            if r.returncode != 0:
                die(f"syntax error in {f.relative_to(deck)}\n{r.stderr.strip()}")

    chars = used_chars(deck)
    fonts, report = {}, []
    for key, f in (cfg.get("fonts") or {}).items():
        if not f.get("src"):
            continue
        res = resolve_font(f["src"], deck)
        if not res:
            print(f"  ! font '{key}' ({f['src']}) not found — text falls back to system fonts", file=sys.stderr)
            continue
        f.setdefault("family", "Deck " + key.capitalize())
        uri, n = subset_font(res[0], res[1], chars, f["family"], not a.no_subset)
        fonts[key] = uri
        report.append(f"font {key:<10} {Path(res[0]).name}#{res[1]} → {n / 1024:.0f} KB")

    assets = {}
    if (deck / "assets").exists():
        for p in sorted((deck / "assets").rglob("*")):
            if p.is_file() and not p.name.startswith("."):
                rel = p.relative_to(deck / "assets").as_posix()
                assets[rel], n = encode_asset(p, a.max_image)
                report.append(f"asset {rel:<28} {n / 1024:.0f} KB")

    pub = {k: v for k, v in cfg.items()}
    pub["fonts"] = {k: {kk: vv for kk, vv in v.items() if kk != "src"} for k, v in (cfg.get("fonts") or {}).items()}
    deck_js = [f"CD.deck({json.dumps(pub, ensure_ascii=False)});"]
    for f in trans + scenes:
        deck_js.append(f"/* {f.relative_to(deck).as_posix()} */\n" + f.read_text(encoding="utf-8"))
    deck_js.append("CD.start();")

    data_js = "window.__FONTS=" + json.dumps(fonts) + ";\nwindow.__ASSETS=" + json.dumps(assets) + ";"
    shell = (ENGINE / "shell.html").read_text(encoding="utf-8")
    runtime = (ENGINE / "runtime.js").read_text(encoding="utf-8")
    title = (cfg.get("title") or "Presentation").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")
    html = (shell.replace("/*CD:TITLE*/", title)
                 .replace("/*CD:LANG*/", cfg.get("lang", "ko"))
                 .replace("/*CD:DATA*/", js_safe(data_js))
                 .replace("/*CD:RUNTIME*/", js_safe(runtime))
                 .replace("/*CD:DECK*/", js_safe("\n".join(deck_js))))
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    for line in report:
        print("  " + line)
    print(f"built {out} — {len(scenes)} scenes, {len(html.encode()) / 1024 / 1024:.2f} MB, {len(chars)} glyphs kept")


if __name__ == "__main__":
    main()
