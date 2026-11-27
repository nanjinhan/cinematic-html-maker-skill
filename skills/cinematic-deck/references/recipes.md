# Recipes

Tested with runtime v1. Copy, then adapt to the scene's metaphor. Shader colours are linear HDR;
`p=(vUv*2.-1.)*vec2(uRes.x/uRes.y,1.)` is the usual centred screen coordinate.
Full working versions: `templates/starter/scenes/*` and `examples/compound/scenes/*`.

1 Sky & sun · 2 Clouds · 3 Ocean · 4 Raymarching · 5 Terrain · 6 Night city · 7 Instanced data + shadows ·
8 Shader sky that matches a JS camera · 9 Particles · 10 Particles that form a word · 11 Photos ·
12 Canvas on a 3D surface · 13 2D charts & counters · 14 Labels on 3D · 15 Drag a split · 16 Linked
transitions · 17 Looks · 18 Performance

## 1. Sky, sun and atmosphere (dawn → day)
```glsl
// rd view ray, sd sun direction, day 0 (night) … 1 (day)
vec3 sky(vec3 rd, vec3 sd, float day){
  float h=max(rd.y,0.), mu=dot(rd,sd), rise=smoothstep(-.2,.08,sd.y);
  vec3 zen=mix(vec3(.003,.006,.028),vec3(.025,.08,.28),day);
  vec3 mid=mix(vec3(.012,.016,.05),vec3(.16,.25,.5),day);
  vec3 hor=mix(vec3(.32,.1,.09),vec3(1.5,.62,.28),rise);
  hor=mix(hor,vec3(.95,.88,.86),smoothstep(.25,.6,sd.y));
  vec3 c=mix(mid,zen,smoothstep(0.,.55,h));
  c=mix(c,hor,exp(-h*mix(16.,6.5,rise))*(.4+.6*rise));                 // warm band hugs the horizon
  c+=vec3(1.,.38,.14)*pow(max(mu,0.),4.)*exp(-h*4.5)*1.1*smoothstep(-.25,.05,sd.y);
  c+=vec3(1.,.6,.3)*pow(max(mu,0.),70.)*1.6*smoothstep(-.1,.02,sd.y);   // halo
  c+=vec3(60.,40.,22.)*smoothstep(.99965,.9998,mu)*smoothstep(-.003,.004,rd.y);   // disk (HDR → bloom)
  vec2 sp=rd.xz/(rd.y+.2)*110.;                                          // stars
  c+=step(.9965,hash12(floor(sp)))*smoothstep(.45,0.,length(fract(sp)-.5))*(1.-day)*smoothstep(.06,.35,rd.y)*1.6;
  return c;
}
// fixed horizon camera: horizon at ~32 % height, sun to the right
vec3 rd=normalize(vec3(p.x, p.y+.36, -2.1)); vec3 sd=normalize(vec3(.5, uSun, -1.)); // uSun −.11 … .2
```
Animate `uSun` and `day` from beats; animate `exposure` in the grade too (`grade: s => ({...})`).

## 2. Cloud layer
```glsl
if(rd.y>0.){ float t=40./rd.y; vec2 cp=(ro+rd*t).xz*.012+vec2(uT*.004,0.);
  float d=smoothstep(.5,.86,fbm(cp,6)), thin=smoothstep(.45,.95,fbm(cp*3.1+7.,4));
  vec3 lit=mix(vec3(.028,.022,.04),vec3(1.2,.5,.26),smoothstep(-.16,.1,uSun));   // night → sunrise tint
  lit*=.4+1.3*pow(max(dot(rd,sd),0.),6.)+.35*thin;
  col=mix(col,lit,d*.8*smoothstep(0.,.16,rd.y)); }
```

## 3. Ocean with reflections and sun glitter
```glsl
float waves(vec2 q){ return .11*sin(dot(q,vec2(.2,.98))*1.1+uT)+.06*sin(dot(q,vec2(-.62,.78))*1.9+uT*1.6)
  +.03*sin(dot(q,vec2(.9,.44))*3.6+uT*2.4)+.09*gnoise(q*.7+vec2(0.,uT*.25))+.035*gnoise(q*2.6-vec2(uT*.45,0.)); }
// below the horizon (rd.y<0), camera ro=(0,1.15,0):
float t=-ro.y/rd.y; vec2 q=(ro+rd*t).xz; float e=.03+t*.0025;
float h0=waves(q),hx=waves(q+vec2(e,0.)),hz=waves(q+vec2(0.,e));
vec3 n=normalize(vec3(-(hx-h0)/e,1.,-(hz-h0)/e));
n=normalize(mix(n,vec3(0,1,0),smoothstep(30.,260.,t)));          // calm the far water (kills aliasing)
vec3 rr=reflect(rd,n); rr.y=abs(rr.y);
float fr=.02+.98*pow(1.-max(dot(n,-rd),0.),5.);                    // Fresnel
col=mix(vec3(.001,.003,.008),sky(rr,sd,day),fr);
col+=vec3(40.,27.,15.)*pow(max(dot(rr,sd),0.),700.)*smoothstep(-.04,.02,uSun);   // glitter path
col=mix(col,sky(normalize(vec3(rd.x,.002,rd.z)),sd,day),1.-exp(-t*.004));        // haze into horizon
```

## 4. Raymarching (objects in a world) — full version: `templates/starter/scenes/02-raymarch.js`
```glsl
vec2 map(vec3 p){ float g=p.y; float m=sdRoundBox(p-vec3(0,1.6,0),vec3(.5,1.6,.14),.02);
  return g<m? vec2(g,0.) : vec2(m,1.); }                         // (distance, material id)
vec3 rd=camRay(vUv,uRes,camLook(uRo,uTa,0.),1.8);
float t=0.; vec2 h; bool hit=false;
for(int i=0;i<128;i++){ h=map(uRo+rd*t); if(h.x<.0008*t){hit=true;break;} t+=h.x*.9; if(t>90.)break; }
// normal: central differences · soft shadow: r=min(r,10.*h/t), 48 steps · AO: 5 taps along n · fog toward sky
```
Rules: `t += h*.9`, hit when `h < .0008*t`, ≤ 128 steps, far ≤ 200. Render into
`cd.gfx.target({ scale: .75 })` and `cd.gfx.copy(rt, hdr)`. Combine shapes with `min`, `smin` (melting), `max`
(intersection), `-d` (subtraction). Twist/bend with `rot2(p.y*k)` on `p.xz`.

## 5. Terrain (ridged mountains, fly-through)
```glsl
float terrain(vec2 p){ float h=0.,a=1.; p*=.18; mat2 m=mat2(1.6,1.2,-1.2,1.6);
  for(int i=0;i<7;i++){ h+=a*(1.-abs(gnoise(p)*2.)); a*=.5; p=m*p; } return h*2.6-1.6; }
float t=.5; bool hit=false;                               // not a true SDF: march conservatively
for(int i=0;i<160;i++){ vec3 p=uRo+rd*t; float d=p.y-terrain(p.xz); if(d<.002*t){hit=true;break;} t+=max(.02,.45*d); if(t>120.)break; }
// normal: vec2 e=vec2(.01+t*.001,0.); n=normalize(vec3(terrain(p.xz-e.xy)-terrain(p.xz+e.xy),2.*e.x,terrain(p.xz-e.yx)-terrain(p.xz+e.yx)));
// snow: mix(rock, vec3(.9), smoothstep(.65,.9,n.y)*smoothstep(1.,2.2,p.y)); fog 1.-exp(-t*.025)
```
Move the camera with `s.t` (`uRo=[0,4.2,-s.t*1.5]`) for a slow flight; ~300 ms software — keep scale .75.

## 6. Night city (domain repetition, lit windows)
```glsl
vec2 city(vec3 p){ vec2 id=floor(p.xz/4.), q=mod(p.xz,4.)-2.;
  float hgt=pow(hash12(id),3.)*18.+1.;
  float b=sdBox(vec3(q.x,p.y-hgt*.5,q.y),vec3(1.4,hgt*.5,1.4));
  return b<p.y? vec2(b,1.) : vec2(p.y,0.); }
for(int i=0;i<140;i++){ h=city(uRo+rd*t); if(h.x<.002*t){hit=true;break;} t+=min(h.x,1.5); if(t>160.)break; }  // cap step: neighbour cells
// windows on facades only
vec2 id=floor(p.xz/4.), q=mod(p.xz,4.)-2.; float hgt=pow(hash12(id),3.)*18.+1.;
float u=abs(q.x)>abs(q.y)? p.z : p.x;
float on=step(.55,hash12(floor(vec2(u*1.6,p.y*1.3))+id*7.)), frame=step(.25,fract(u*1.6))*step(.3,fract(p.y*1.3));
if(p.y<hgt-.02) c+=vec3(1.6,1.05,.55)*on*frame*smoothstep(160.,20.,t);
```
Camera above the roofs (`uRo` ≈ (46·sin a, 24, 46·cos a) looking at the centre). Grade: agx, exposure 1.2,
bloom .9, threshold .7. Light more windows per beat to show growth (`step(1.-uLit, hash)`).

## 7. Instanced data, shadows, ground — full version: `examples/compound/scenes/03-board.js`
- Geometry: `boxVertex(gl_VertexID) * size + position(gl_InstanceID)`; heights in `uniform float uH[64]`
  (update a reused Float32Array in `update()`).
- One extra instance as the floor/table (`id == N` → a 900×0.02×900 box) so objects sit on something.
- Hard shadows from boxes (exact, 64 occluders max):
```glsl
uniform float uH[64];
float shadow(vec3 p,vec3 L,int self){ vec3 inv=1./L;
  for(int j=0;j<64;j++){ if(j==self) continue; float h=uH[j]; if(h<.0005) continue;
    vec2 c=vec2(float(j%8)-3.5,3.5-float(j/8));                     // the box footprint centre
    vec3 t0=(vec3(c.x-.31,0.,c.y-.31)-p)*inv, t1=(vec3(c.x+.31,h,c.y+.31)-p)*inv;
    vec3 a=min(t0,t1), b=max(t0,t1);
    if(min(min(b.x,b.y),b.z)>max(max(max(a.x,a.y),a.z),0.)) return 0.; }
  return 1.; }
```
- Shade: `base*(sunColor*max(dot(n,L),0.)*shadow + mix(fog*.32, sky*.55, n.y*.5+.5))` + small specular,
  contact darkening near bases `1.-.5*exp(-dist*12.)`, fog `mix(c, fogC, 1.-exp(-dist*.011))`, and fade tall
  geometry into the sky with height: `mix(c, skyC, smoothstep(25.,700.,y))`.
- Heights that explode (2ⁿ): cap at a few thousand units; the fog makes the cap invisible.

## 8. Shader sky that matches a JS camera
```js
const f = at.map((v, i) => v - eye[i]), fl = Math.hypot(...f), F = f.map(v => v / fl);
const rl = Math.hypot(F[2], F[0]), R = [-F[2] / rl, 0, F[0] / rl];               // right = cross(F, up)
const U = [R[1]*F[2]-R[2]*F[1], R[2]*F[0]-R[0]*F[2], R[0]*F[1]-R[1]*F[0]];      // up = cross(R, F)
Object.assign(sky.u, { uF: F, uR: R, uU: U, uTan: Math.tan(fov * Math.PI / 360) });
```
```glsl
vec3 rd=normalize(uF+(p.x*uR+p.y*uU)*uTan);    // then sky(rd,…); draw the sky pass first, geometry after
```
Cheaper alternative for a plain gradient: project a far horizon point with `cd.project` and pass its screen
height (`templates/starter/scenes/03-instanced.js`).

## 9. GPU particles — `templates/starter/scenes/04-particles.js`, `examples/compound/scenes/04-swarm.js`
- `cd.gfx.draw({ mode:'points', count: N, depth:false, blend:'add', ... })`; animate the visible count with
  `render(hdr, { count })`; 1–2 M points are fine on a laptop GPU.
- Per-particle randomness: `vec3 h=hash31(float(gl_VertexID)*1.618+.5);`
- Layouts: sphere `vec3(sin(ph)*cos(th),cos(ph),sin(ph)*sin(th))` with `th=h.x*TAU, ph=acos(2.*h.y-1.)` ·
  galaxy `r=pow(h.y,.55)*10.; a=floor(h.x*3.)*TAU/3.+r*.6+(h.z-.5)*.6` · grid `vec3(float(id%32),float(id/32),0.)*.25`
  · ring, helix, a word (recipe 10).
- Morph between layouts with a staggered per-particle mix: `smoothstep(0.,1.,uMix*1.35-h.x*.35)`.
- `gl_PointSize = size*uRes.y/1080.`; soft dot in the fragment: `a=exp(-d*d*18.)`, `o=vec4(col*a,a)`.
- Grade: agx, bloom 1–1.3, threshold .5–.6, vignette .4, ca .02 — the bloom makes the glow.

## 10. Particles that form a word or a logo
```js
const c = cd.canvas2d(1024, 256);                                    // fonts are already loaded in create()
c.g.fillStyle = '#fff'; c.g.font = cd.text.css({ font: 'sans', weight: 800, size: 200 });
c.g.textAlign = 'center'; c.g.textBaseline = 'middle'; c.g.fillText('복리', 512, 128);
const px = c.g.getImageData(0, 0, 1024, 256).data, pts = [];
for (let y = 0; y < 256; y += 2) for (let x = 0; x < 1024; x += 2)
  if (px[(y * 1024 + x) * 4 + 3] > 128) pts.push((x - 512) / 64, (128 - y) / 64, 0, 1);
const W = 512, H = Math.ceil(pts.length / 4 / W), arr = new Float32Array(W * H * 4); arr.set(pts);
const uPts = cd.gfx.data(arr, W, H), count = pts.length / 4;          // uniforms: { uPts, uW: W }
```
```glsl
uniform sampler2D uPts; uniform int uW;
vec3 word=texelFetch(uPts,ivec2(gl_VertexID%uW,gl_VertexID/uW),0).xyz;
```
Same idea for a logo image: draw the `cd.image()` into the canvas instead of text.

## 11. Photos (Ken Burns, cover-fit, grade)
```js
const P = cd.gfx.pass(`uniform sampler2D uImg; uniform float uIa,uZoom; uniform vec2 uPan;
void main(){ vec2 uv=vUv-.5; float sa=uRes.x/uRes.y;
  if(sa>uIa) uv.y*=uIa/sa; else uv.x*=sa/uIa;              // cover the screen, crop the rest
  uv=uv/uZoom+.5+uPan; o=vec4(texture(uImg,uv).rgb,1.); }`, { uIa: 1.5, uZoom: 1, uPan: [0, 0] });
return {
  async init() { const img = await cd.image('city.jpg'); P.u.uImg = cd.gfx.texture(img); P.u.uIa = img.width / img.height; },
  update(s) { const k = s.k(0, 0, 6, 'linear'); P.u.uZoom = 1.04 + .12 * k; P.u.uPan = [.03 * k, -.015 * k]; },
  render(hdr) { P.render(hdr); },
};
```
Photos are decoded to linear automatically (`srgb` textures); keep `tone:'none'` to stay faithful
(`{contrast:1.08, saturation:.92, vignette:.35, grain:.04, temp:.2}`) or `agx` for a filmic look. Parallax:
a second cut-out PNG layer drawn with `blend:'alpha'` and a different zoom speed. Only use photos the user
supplied or has rights to; never photos of real public figures pulled from the web.

## 12. A canvas (text, chart, UI) on a 3D surface
```js
const sign = cd.canvas2d(1024, 512);
sign.g.fillStyle = '#16181d'; sign.g.fillRect(0, 0, 1024, 512);
cd.text.draw(sign.g, '2027', { x: 512, y: 256, size: 300, weight: 800, align: 'center', valign: 'middle', color: '#ffb36b' });
sign.update();                                         // call again after redrawing (e.g. a live counter)
const quad = cd.gfx.draw({ count: 6, uniforms: { uTex: sign.tex, uA: 0 },
  vert: `uniform float uA; out vec2 vT;
void main(){ vec2 q=quadVertex(gl_VertexID); vT=q+.5; vec3 p=vec3(q*vec2(4.,2.),0.); p.xz=rot2(uA)*p.xz;
  gl_Position=uProj*uView*vec4(p,1.); }`,
  frag: `uniform sampler2D uTex; in vec2 vT; void main(){ o=vec4(texture(uTex,vT).rgb*1.6,1.); }` });
```
Canvas coordinates are canvas pixels (not the stage). Text drawn into a canvas inside `draw()` needs `bleed:true`.

## 13. 2D charts and counters in `draw()` — `examples/compound/scenes/01-cover.js`
- Lines: build a `g.beginPath()` polyline of ~160 points from a function; animate the function itself
  (`lerp(linear(u), growth(u), bend)`) and the box it lives in (`lerp` x/y/w/h) — charts that move are drama.
- Counters: `cd.text.draw(g, cd.fmt.num(value, 1), { tabular: true, ... })` with `value` from `s.k()`;
  exponents `'1.01' + cd.fmt.sup(n)`; huge exact integers with BigInt
  `(2n ** 64n - 1n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')`.
- The "office template" look: `font:'boring'`, black/grey text, a thin blue footer bar, `fx:'fade'`.

## 14. Labels on 3D objects
```js
const mvp = cd.m4.mul(proj, view);                       // keep from update()
const [x, y, w] = cd.project(mvp, [px, top + .1, pz]);
if (w > 0) cd.text.draw(g, '128', { x, y, align: 'center', valign: 'bottom', size: 34, weight: 600, tabular: true });
```

## 15. Drag a split between two worlds (interaction)
```js
const A = cd.gfx.target(), B = cd.gfx.target(), v = cd.view;
const mixP = cd.gfx.pass(`uniform sampler2D tA,tB; uniform float uSplit;
void main(){ o = vUv.x<uSplit ? texture(tA,vUv) : texture(tB,vUv); }`, { uSplit: .5 });
let split = .5, drag = false;                             // screen units 0..1
const toU = x => (x * v.scale + v.ox) / v.pw, toX = u => (u * v.pw - v.ox) / v.scale;
return {
  pointer(type, x) {
    if (type === 'down' && Math.abs(x - toX(split)) < 60) { drag = true; return true; }   // captured: no advance
    if (type === 'move' && drag) split = cd.clamp(toU(x), .03, .97);
    if (type === 'up') drag = false;
  },
  render(hdr) { left.render(A); right.render(B); Object.assign(mixP.u, { tA: A, tB: B, uSplit: split }); mixP.render(hdr); },
  draw(g) { const x = toX(split); g.fillStyle = '#fff'; g.fillRect(x - 1.5, v.y0, 3, v.y1 - v.y0); },
};
```

## 16. Linked transitions (camera keeps moving through the cut)
Non-fade transitions update both scenes: `s.exit` rises 0→1 on the outgoing scene, `s.enter` on the incoming.
```js
update(s) { const push = 6 * cd.ease.in3(s.exit);  eye[2] -= push;          // dolly forward as we leave
            const arrive = 1 - cd.ease.out3(s.enter); eye[1] += 4 * arrive; } // descend into the new scene
```
Pair with `zoom` (deeper), `iris` placed on the object of interest (`{type:'iris', x, y}` in screen 0..1), or `dip`.

## 17. Looks (grade presets) — keep one family across the deck
| look | grade |
|---|---|
| golden hour | `{tone:'agx', exposure:1.05, bloom:.7, threshold:1.1, vignette:.38, grain:.045, saturation:1.12, contrast:1.08, temp:.25}` |
| night film | `{tone:'agx', exposure:1.15, bloom:1.0, threshold:.6, vignette:.45, grain:.05, ca:.02, temp:-.2}` |
| clean daylight | `{tone:'aces', exposure:1, bloom:.25, threshold:1.3, vignette:.22, grain:.02}` |
| cold tech | `{tone:'aces', exposure:.95, bloom:.6, threshold:.8, vignette:.4, grain:.03, saturation:.85, temp:-.5, lift:[0,.01,.03]}` |
| space | `{tone:'agx', exposure:1.1, bloom:1.25, threshold:.55, radius:.9, vignette:.45, grain:.05, ca:.02}` |
| flat / office | no `grade` (identity) |

## 18. Performance
- `snapshot.py --perf` gives software-rendered ms per frame at 960×540; real GPUs are 30–100× faster.
  Keep every scene ≤ 1500 ms there. The runtime also lowers resolution automatically when frames are slow.
- Heavy full-screen work → own target at `scale .5–.75`, then `cd.gfx.copy(rt, hdr)` (or sample it).
- Raymarch: fewer steps, cheaper `map()` (3–4 fbm octaves; add detail only in shading), shorter far plane.
- Instanced shadow loops: ≤ 64 occluders. Particles: ≤ 2 M, small `gl_PointSize` (overdraw is the cost).
- Do not allocate in `update/render/draw` (reuse Float32Arrays); do not upload big textures per frame.
- Images ≤ 2560 px (the build resizes); a deck with a few photos stays under ~5 MB.
