# Scene API (runtime v1)

Read this fully before writing scene code. Everything here is implemented in `engine/runtime.js`.

## Deck folder
```
deck/
  deck.json            {"title","lang":"ko"|"en","audio":false,"hud":true,"fonts":{...}}
  scenes/01-name.js    one CD.scene({...}) per file — bundled in file-name order
  transitions/*.js     optional CD.transition('name', {...})
  assets/*             images/files → cd.asset('a.jpg') (data URL) · await cd.image('a.jpg')
```
`deck.json` fonts: `{"sans": {"family":"Deck Sans","src":"@skill/fonts/PretendardVariable.ttf","weight":"45 930"}}`.
`src` = `@skill/...` (bundled) · `system:Family Name:Style` (installed, e.g. `system:Noto Serif CJK KR:Bold`) ·
a path inside the deck. A key without `src` (e.g. `"boring": {"family":"Malgun Gothic"}`) uses the viewer's
system font (good for the deliberately ordinary "office template" look). Several keys may share one family with
different `weight` (e.g. serif 200 and serif 700). The build subsets every font to the characters used in
`scenes/`, `transitions/` and `deck.json`, and renames it to `family`.
Text strings built at runtime from pieces (digits, units) are covered only if those characters appear somewhere in
the source — write any rare character literally in a comment if needed.

## CD.scene(def)
```js
CD.scene({
  id: 'board',                 // [a-z0-9-], unique, must not end in -<number>; used in URL #board-2
  title: '체스판의 쌀',          // overview grid + notes window
  enterWith: 'iris',           // or { type: 'iris', x: .8, y: .5, dur: 1.4 } — transition INTO this scene
  bg: '#000000',               // hdr clear colour (sRGB hex), default black
  grade: { tone: 'agx', bloom: .4, vignette: .3, grain: .03 },   // or (s) => ({...}) per frame
  hud: { color: '#fff', font: 'mono', alpha: .6, weight: 500 },   // page label; colour/font may be (s)=>…; false hides
  beats: [ { dur: 4, delay: .3, hold: 3, page: '64' }, ... ],     // one per click
  notes: [ 'beat 1 notes', 'beat 2 notes', ... ],                 // one per beat; (stage directions) in brackets
  create(cd) { /* allocate passes, draws, targets once */ return {
    init()            { /* optional; may return a Promise (await images here) */ },
    update(s)         { /* every frame: set uniforms from s */ },
    render(hdr, s)    { /* draw linear-HDR colour into hdr (already cleared to bg, has depth) */ },
    draw(g, s)        { /* 2D canvas layer in 1920×1080 logical px, composited AFTER grading; return false to skip */ },
    enter(s)          { /* scene becomes active (start of its incoming transition) */ },
    exit(s)           { /* scene fully left */ },
    resize()          { /* targets were resized or un-parked: regenerate cached content */ },
    pointer(type, x, y, s) { /* 'down'|'move'|'up', logical px; return true on 'down' to capture (no advance) */ },
    page(s)           { /* optional: HUD label override */ },
  }; },
});
```
Beat fields: `dur` seconds of animation (progress 0→1), `delay` wait before it starts, `hold` seconds to stay
after it finishes when auto-playing (A key; default 3), `page` HUD text (default: scene number).
Frame order: update → clear hdr → render(hdr) → grade → draw(g) composited → transition → screen.

## Scene state `s`
| field | meaning |
|---|---|
| `s.beat` / `s.n` | current beat index / number of beats |
| `s.p[i]` | progress 0→1 of beat i (rises when reached, falls back at 2.4× when going back) |
| `s.k(i, t0=0, t1=dur, ease='io3')` | eased 0→1 between t0 and t1 seconds of beat i's timeline — the main animation tool |
| `s.at(i)` | seconds elapsed in beat i (`p[i]*dur`) |
| `s.t`, `s.dt` | seconds since the scene was entered; frame delta |
| `s.enter` / `s.exit` | 0→1 while a non-fade transition brings the scene in / takes it out (1 / 0 when settled) |
| `s.dir` | +1 after advancing, −1 after going back |
| `s.mouse` | `{x, y}` smoothed −1..1, `{px, py}` logical px, `down` |
| `s.view`, `s.q` | view info, current quality scale (0.58–1) |
Typical patterns: `const a = s.k(1, .5, 2.5)` (ease within beat 2 from 0.5 s to 2.5 s);
`if (s.beat >= 2 || s.p[2] > 0)` (content that belongs to beat 3, also while it rewinds);
`alpha: 1 - s.k(2, 0, .8)` (fade something out when beat 3 starts).
Ease names: linear in2 out2 io2 in3 out3 io3 in4 out4 io4 out5 inExpo outExpo ioExpo outBack sine.

## The context `cd` (passed to create)
| | |
|---|---|
| `cd.gfx` | graphics (below) · `cd.gl` raw WebGL2 context |
| `cd.text` | animated 2D type (below) |
| `cd.view` | `{pw, ph}` canvas px · `scale, ox, oy` logical→px · `x0..x1, y0..y1` visible logical bounds (extend past 0..1920 / 0..1080 on non-16:9 screens) · `aspect` |
| `cd.mouse` | same object as `s.mouse` |
| `cd.fill(g, css)` | fill the whole visible area of the 2D layer |
| `cd.project(mvp, [x,y,z])` | world point → `[lx, ly, w]` logical px (w ≤ 0 = behind camera) for labels |
| `cd.canvas2d(w, h)` | offscreen `{canvas, g, tex, update()}` — draw text/graphics, `update()` uploads, use `tex` as a sampler |
| `cd.asset(name)` / `await cd.image(name)` | data URL / loaded `<img>` of `deck/assets/name` |
| `cd.sfx(name, {gain, dur, delay})` | `tick whoosh boom chime riser` (needs `"audio": true`; M toggles) |
| `cd.color.lin('#hex')` → linear `[r,g,b]` for uniforms · `cd.color.srgb('#hex')` |
| `cd.fmt.num(v, dp)` 1,234.5 · `cd.fmt.sup(365)` ³⁶⁵ · `cd.fmt.sci(1.8e19)` 1.8 × 10¹⁹ |
| `cd.ease`, `cd.clamp`, `cd.lerp`, `cd.invlerp`, `cd.smooth`, `cd.damp(k, dt)`, `cd.rng(seed)` (deterministic 0..1) |
| `cd.m4.perspective(fovDeg, aspect, near, far)`, `cd.m4.lookAt(eye, at, up)`, `cd.m4.mul(a, b)`, `cd.m4.ident()` (column-major Float32Array) |
| `cd.deck` | controller: `advance() back() jump(id, beat) info()` · `cd.headless` true while snapshotting |

## Graphics `cd.gfx`
**Full-screen pass** — a fragment shader over the whole target:
```js
const sky = cd.gfx.pass(`uniform float uSun;
void main(){ vec3 c = mix(vec3(.9,.5,.3), vec3(.1,.2,.5), vUv.y); o = vec4(c, 1.); }`, { uSun: 0 });
sky.u.uSun = .3;            // set uniforms by assigning to .u (numbers, arrays, Float32Array, targets, textures)
sky.render(hdr);            // or sky.render(target, { clear: true, blend: 'add' })
```
Pre-declared in passes: `in vec2 vUv` (0..1, origin bottom-left) · `out vec4 o` · `uniform vec2 uRes` (target px) ·
`uniform float uTime` (global seconds) · the GLSL library. Options: `{ blend, defines: { STEPS: 96 } }`.

**Geometry draw** — no vertex buffers; build positions from `gl_VertexID` / `gl_InstanceID`:
```js
const boxes = cd.gfx.draw({
  mode: 'triangles',        // 'points' | 'lines' | 'line-strip' | 'strip'
  count: 36, instances: 64, // vertices per instance, instance count (override per call: render(t, {count, instances}))
  depth: true, depthWrite: true, cull: false, blend: 'none',
  uniforms: { uH: new Float32Array(64) },
  vert: `uniform float uH[64]; out vec3 vN;
void main(){ vec3 p = boxVertex(gl_VertexID) * vec3(.6, uH[gl_InstanceID], .6); vN = boxNormal(gl_VertexID);
  gl_Position = uProj * uView * vec4(p, 1.); }`,
  frag: `in vec3 vN; void main(){ o = vec4(vec3(.5 + .5 * vN.y), 1.); }`,
});
boxes.u.uProj = cd.m4.perspective(40, cd.view.aspect, .1, 500);
boxes.u.uView = cd.m4.lookAt([8, 6, 12], [0, 1, 0]);
boxes.render(hdr);
```
`uProj` and `uView` are pre-declared in draw vertex shaders (do not redeclare). Points need `gl_PointSize`
(scale by `uRes.y/1080.`). Uniform arrays: ≤ ~200 floats; bigger data → `cd.gfx.data()` + `texelFetch`.

| call | |
|---|---|
| `target({scale=1, float=true, depth=false, filter:'linear'|'nearest', wrap:'clamp'|'repeat'|'mirror', w, h, keep})` | render target; follows window size × quality × scale. Scenes 2+ away are parked (shrunk to 2×2, contents lost) unless `keep` or fixed `w/h` — regenerate in `resize()` |
| `texture(imgOrCanvas, {srgb=true, filter, wrap, mips, flipY=true})` | sampler; `srgb` decodes photos to linear automatically; `.update(src)` re-uploads |
| `data(Float32Array, w, h, {channels=4})` | float data texture (nearest); read with `texelFetch(t, ivec2(x, y), 0)`; `.update(arr)` |
| `clear(t, [r,g,b,a])` · `copy(src, dst)` | clear colour+depth / copy (scales) |
| `cd.gfx.floatOK` | half-float targets available (almost always) |

The `hdr` target passed to `render()` is shared between scenes and cleared every frame — keep your own
targets for feedback or cached results. Sampling a target: pass the target object as a sampler uniform.

## Grading (per scene, applied between render and draw)
`{ exposure:1, tone:'none'|'agx'|'aces'|'reinhard', bloom:0, threshold:1, radius:.85, contrast:1, saturation:1,
vignette:0, grain:0, ca:0 (chromatic aberration, try .01–.03), temp:0 (−1 cool … +1 warm), lift:[0,0,0],
gain:[1,1,1], fade:0, fadeColor:[0,0,0] }`. Default is identity (`tone:'none'`): white stays exactly white — right
for flat slides. Cinematic scenes: `tone:'agx'` (soft filmic) or `'aces'` (punchier) + bloom 0.3–1.2 with
threshold 0.6–1.2 + vignette 0.25–0.45 + grain 0.03–0.05. Use a function to animate (e.g. exposure as the sun rises).

## Text `cd.text.draw(g, str, opts)` → `{x0, y0, x1, y1, w, h}`
Coordinates are logical (1920×1080). `\n` breaks lines; `maxWidth` wraps on spaces (Korean words) and breaks
long tokens.
| opt | default | |
|---|---|---|
| `x, y, size` | 0, 0, 64 | position, px |
| `font, weight, style` | first font, 400, normal | key from deck.json (`'sans'`, `'serif'`, `'mono'`, `'boring'`) or a CSS family list |
| `color, alpha` | `#fff`, 1 | CSS colour |
| `align` / `valign` | left / top | `left center right` / `top middle bottom baseline` |
| `leading, tracking, maxWidth` | 1.2, 0, 0 | line height ×size; letter spacing in em (−.02 for display) |
| `reveal` | 1 | entrance progress 0→1 — feed it `s.k(...)` |
| `fx` | `rise` | `rise drop fade blur scale mask type none` |
| `by` | `line` | animate per `line word char all` (`type` always per char) |
| `stagger, ease` | auto, out4 | delay between units (fraction of progress) |
| `tabular` | false | fixed-width digits for counters (no jitter) |
| `shadow` | — | `{color, blur, x, y}` legibility over bright scenes |
| `bleed` | false | allow leaving the stage without a warning |
Also `cd.text.measure(g, str, o)` → `{w, h, lines}` · `cd.text.fit(g, str, o, maxW)` → font size that fits ·
`cd.text.css(o)` → CSS font string for raw `g.font`. Plain canvas 2D calls (paths, gradients, images) are fine in
`draw()`.

## Transitions
Built-in (`enterWith`): `fade` (.7 s) · `dip` `{color:'#fff'}` · `wipe` `{angle: 0–360}` · `iris` `{x, y}` (screen 0..1)
· `zoom` (punch through) · `burn` (paper burns away) · `push` `{reverse}` · `glitch`. All accept `dur`.
Going back plays the same transition in reverse. Non-fade transitions are "linked": both scenes keep updating and
see `s.exit` / `s.enter` 0→1, so a camera can keep moving through the cut.
Custom (in `transitions/name.js`):
```js
CD.transition('shutter', { dur: 1.2, create(cd) {
  const P = cd.gfx.pass(`uniform sampler2D tA, tB; uniform float p;
void main(){ float k = step(fract(vUv.y * 12.), p); o = mix(texture(tA, vUv), texture(tB, vUv), k); }`, { p: 0 });
  return { render({ A, B, p, out, opt, time, sa, sb }) { Object.assign(P.u, { tA: A, tB: B, p }); P.render(out); } };
} });
```
`A`/`B` are the finished (graded, with type) images of the outgoing/incoming scene; write into `out`.

## GLSL library (in every shader)
`PI TAU` · `sat()` · hashes `hash11 hash12 hash13 hash22 hash31 hash33` · noise `vnoise(vec2|vec3)`
`gnoise(vec2)` `fbm(vec2|vec3[, octaves])` · `rot2(a)` · `camLook(ro, ta, roll)` + `camRay(vUv, uRes, cam, focal)` ·
SDF `sdSphere sdBox sdRoundBox sdTorus sdCapsule sdCylinder sdBox2 sdSeg2 smin smax` · colour `toLin toSrgb luma
pal(t,a,b,c,d) blackbody(kelvin)` · geometry `boxVertex(i) boxNormal(i) quadVertex(i)` (36 / 6 vertices) ·
fragment only: `aa(d)` (anti-aliased fill of a 2D distance).

## Presenter, URL and testing
Keys: → space click swipe = next · ← right-click = back · F full screen · N notes · P notes window (with next
beat and timer) · O overview (thumbnails) · A autoplay · . black · M sound · ? help · Home/End.
URL: `#id` or `#id-3` (beat 3) · `?px=1` pixel ratio · `?q=.7` fixed quality · `?quick` skip warm-up.
Quality adapts automatically (1 → .58) when frames get slow; the first load pre-compiles every scene.
Headless hooks used by `snapshot.py`: `?headless`, `window.__deck.test.seek(id, beat, t)`, `.trans(id, p)`,
`.perf(id)`, `window.__errors`, `window.__warnings`.
