---
name: cinematic-deck
description: Builds cinematic, real-time rendered presentations as ONE offline HTML file. Every slide is a live WebGL2 scene (shaders, 3D, particles, animated type) with click-by-click beats, shader transitions, film-style grading, speaker notes and presenter tools. Use when the user wants a deck like "The Last Boring Slide", a 시네마틱 발표, 영화 같은 발표, WebGL·3D·셰이더 발표, 몰입형 키노트, or asks to turn a talk into animated scenes and visual metaphors instead of bullet slides. Not for ordinary business decks (use the Slides type or html-deck) or .pptx files.
---

# Cinematic Deck

Make a talk where each slide is a small real-time film: one idea, one visual metaphor, revealed beat by beat.
A fixed, tested runtime (`engine/`) handles WebGL2, beats, transitions, grading, type, presenter tools
and headless testing. You write only `scenes/*.js` (+ optional `transitions/*.js`) and `deck.json`.

`SKILL_DIR` below = the base directory of this skill (shown when the skill loads).

## Set expectations first
Each scene is a program; a 6–10 scene deck is a long build. Say so in one line at the start, and send an early
build with the first 2–3 finished scenes so the user can calibrate the look before you do the rest.

## Workflow (follow in order)

### 1. Gather — one short round, only what is missing
Core message and audience · length (minutes → about one scene per 1–2 minutes) · language (default Korean) ·
the facts and numbers with their sources · mood or references · images they want used. Work from what exists.

### 2. Storyboard → approval (STOP)
Read `references/concept.md`. Send the storyboard with SendUserMessage: one table
(# · id · 한 문장 메시지 · 시각 은유 · 비트(클릭 단계) · 진입 전환 · 기법 · 시간) + the deck devices
(opening hook, running gag, callback ending) + look/grade + "확인할 숫자·출처" list.
Wait for approval; re-show only changed rows. Skip the gate only if the user says "바로 만들어"
(or equivalent) or is not there — then put the storyboard in one line at the top of the delivery.

### 3. Scaffold
```bash
cp -r "$SKILL_DIR/templates/starter" deck        # deck.json + 5 working scene templates + assets/
```
Read `references/scene-api.md` completely before writing code. Edit `deck.json` (title, lang, fonts, audio).
Scenes are bundled in file-name order (`01-…js`, `02-…js`). Start each scene from the closest template
(01 type over shader · 02 raymarched world · 03 instanced 3D data · 04 GPU particles · 05 flat 2D) or from the
polished reference deck `SKILL_DIR/examples/compound/` (boring template that breaks, sunrise ocean,
chessboard of towers with shadows, million-point galaxy, callback ending). Delete templates you do not use.

### 4. Skeleton pass (all scenes, words first)
Every scene gets its id, beats, notes, `draw()` text and a placeholder background. Build and snapshot once:
the whole story must read correctly from words alone before any visual work.

### 5. Visual pass — one scene at a time
Write the shader/geometry using `references/recipes.md`. After EACH scene:
```bash
python3 "$SKILL_DIR/scripts/build.py" deck out/deck.html
python3 "$SKILL_DIR/scripts/snapshot.py" out/deck.html shots --only <id> --mid
```
Open every PNG of that scene with Read and judge it like a film frame: is the one idea instantly readable,
is the text legible against the background, is anything flat, clipped, too dark or too busy? Iterate until it
looks intentional, then move on.

### 6. Polish
Grade per scene (one coherent look across the deck), meaningful transitions, HUD colour per scene,
holds long enough to land, notes with stage directions, optional sound (`"audio": true`).

### 7. Verify (mandatory)
```bash
python3 "$SKILL_DIR/scripts/snapshot.py" out/deck.html shots --perf
```
- Must print `no errors` (it exits 1 on JS/shader errors). Fix every `WARN`: text outside the 1920×1080
  stage, flat frames, scenes over 1500 ms in the perf line.
- Read `shots/contact.jpg`, then every `s*.png` and `t*.png` (transition midpoints). Fix and repeat until clean.
- Check every number on screen against the "확인할 숫자" list; illustrations are labelled as such.

### 8. Deliver
- If the Artifact tool is available, publish the built file as `index.html` so the user has a private link to
  view and share; always also SendUserFile the `.html` — presenters should run the file locally (full screen,
  notes window and keyboard work best outside a hosted frame).
- One line of context plus controls:
  `→/스페이스/클릭 다음 · ← 이전 · F 전체 화면 · N 노트 · P 노트 창 · O 전체 장면 · A 자동 재생 · . 검은 화면 · M 소리`.
- Mention: opens offline in Chrome/Edge/Safari/Firefox with WebGL 2; a laptop GPU is enough; `#장면id-2` opens a beat.
- Offer a PDF handout (stills): `snapshot.py out/deck.html print --size 1920x1080 --no-trans --pdf out/handout.pdf`.

## Hard rules
- Never edit `engine/*`. Deck code lives in `scenes/*.js` (one `CD.scene` per file) and `transitions/*.js`.
- One idea per scene. Every beat must change something visible. No bullet lists except as a deliberate
  "boring template" device.
- Animate only from the scene state (`s.k()`, `s.p[]`, `s.t`, `s.mouse`). Never `Date.now()`, `performance.now()`
  or `Math.random()` inside update/render/draw — snapshots must be reproducible. Use `cd.rng(seed)` or GLSL hashes.
- `render()` works in linear HDR: convert design colours with `cd.color.lin('#hex')`. `draw()` uses normal CSS colours.
- Text stays inside the 1920×1080 stage (snapshot warns). Use `bleed: true` only for intended exits.
- Every external number has its source in the notes; modelled or illustrative visuals say so on screen or in notes.
- Performance budget: snapshot `--perf` ≤ 1500 ms/frame (software, 960×540). Cap raymarch steps (≤ 128),
  fbm octaves (≤ 6); render heavy passes into `cd.gfx.target({ scale: .5–.75 })` and copy into `hdr`.
- Offline only: no external URLs, CDNs or fetches. Images go in `deck/assets/` (build inlines and resizes them).
- Create original visuals. Do not copy code, assets or designs from someone else's deck.

## Files
- `engine/runtime.js`, `engine/shell.html` — the runtime (do not edit)
- `scripts/build.py` — one offline HTML: fonts subset + renamed, images inlined, syntax-checked
- `scripts/snapshot.py` — headless render of every beat + transition, errors/warnings, perf, contact sheet, PDF
- `references/scene-api.md` — the full API (scene definition, state, gfx, text, transitions, GLSL library)
- `references/concept.md` — storyboard method, devices, notes, pacing, honesty
- `references/recipes.md` — sky/sea/clouds, raymarching, instanced data, shadows, particles, photos, labels, looks
- `templates/starter/` — working starting deck · `examples/compound/` — polished reference deck
- `fonts/PretendardVariable.ttf` — Korean/Latin variable font (SIL OFL); subset copies are renamed "Deck Sans"
