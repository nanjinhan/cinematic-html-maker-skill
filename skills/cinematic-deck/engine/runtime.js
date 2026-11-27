/* cinematic-deck runtime v1
 * A one-file WebGL2 presentation engine: scenes, click-by-click beats, shader transitions,
 * film-style post-processing, an animated 2D type layer and presenter tools.
 * No dependencies. Scenes register with CD.scene({...}); the build script calls CD.start().
 * Do not edit per deck — deck-specific code belongs in scenes/ and transitions/.
 */
(() => {
'use strict';

const QS = new URLSearchParams(location.search);
const HEADLESS = QS.has('headless');
const SW = 1920, SH = 1080;                       // logical stage (safe frame)
const errors = (window.__errors = window.__errors || []);
const warnings = (window.__warnings = window.__warnings || []);
const warned = new Set();
const warn = msg => { if (warned.has(msg)) return; warned.add(msg); warnings.push(msg); console.warn('[deck] ' + msg); };
const fail = (e, where) => { const m = (where ? where + ': ' : '') + (e && (e.message || e)) ; errors.push(m); console.error('[deck] ' + m); };
window.addEventListener('error', e => errors.push(String(e.message || e.error || e)));
window.addEventListener('unhandledrejection', e => errors.push('unhandled: ' + String(e.reason && (e.reason.message || e.reason))));

// ------------------------------------------------------------------ math & helpers
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const invlerp = (a, b, x) => clamp((x - a) / (b - a));
const smooth = (a, b, x) => { const t = invlerp(a, b, x); return t * t * (3 - 2 * t); };
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const ease = {
  linear: t => t,
  in2: t => t * t, out2: t => 1 - (1 - t) * (1 - t), io2: t => (t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2),
  in3: t => t ** 3, out3: t => 1 - (1 - t) ** 3, io3: t => (t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2),
  in4: t => t ** 4, out4: t => 1 - (1 - t) ** 4, io4: t => (t < .5 ? 8 * t ** 4 : 1 - (2 - 2 * t) ** 4 / 2),
  out5: t => 1 - (1 - t) ** 5,
  inExpo: t => (t <= 0 ? 0 : 2 ** (10 * t - 10)),
  outExpo: t => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  ioExpo: t => (t <= 0 ? 0 : t >= 1 ? 1 : t < .5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (10 - 20 * t)) / 2),
  outBack: t => { const c = 1.70158; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
  sine: t => (1 - Math.cos(Math.PI * t)) / 2,
};
const easeFn = e => (typeof e === 'function' ? e : ease[e] || ease.io3);
function rng(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hexRGB = h => {
  h = String(h).replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const s2l = c => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
const color = { srgb: hexRGB, lin: h => hexRGB(h).map(s2l), mix: (a, b, t) => a.map((v, i) => lerp(v, b[i], t)) };
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻', '+': '⁺', '.': '·' };
const fmt = {
  num(v, dp = 0, sep = ',') {
    const s = Math.abs(v).toFixed(dp); const [i, d] = s.split('.');
    return (v < 0 && +s !== 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, sep) + (d ? '.' + d : '');
  },
  sup: s => String(s).split('').map(c => SUP[c] || c).join(''),
  sci(v, dp = 1, times = ' × ') {
    if (!v) return '0';
    let e = Math.floor(Math.log10(Math.abs(v))), m = v / 10 ** e;
    if (Math.abs(+m.toFixed(dp)) >= 10) { m /= 10; e += 1; }
    return m.toFixed(dp) + times + '10' + fmt.sup(e);
  },
};
const m4 = {
  ident: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  perspective(fovDeg, aspect, near, far) {
    const f = 1 / Math.tan(fovDeg * Math.PI / 360), nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  },
  lookAt(eye, at, up = [0, 1, 0]) {
    let zx = eye[0] - at[0], zy = eye[1] - at[1], zz = eye[2] - at[2], l = Math.hypot(zx, zy, zz) || 1;
    zx /= l; zy /= l; zz /= l;
    let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]), -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1]);
  },
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
    return o;
  },
};

// ------------------------------------------------------------------ GLSL library (in every shader)
const LIB = `
#define PI 3.14159265359
#define TAU 6.28318530718
float sat(float x){return clamp(x,0.,1.);}
vec2 sat(vec2 x){return clamp(x,0.,1.);}
vec3 sat(vec3 x){return clamp(x,0.,1.);}
float hash11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float hash13(vec3 p3){p3=fract(p3*.1031);p3+=dot(p3,p3.zyx+31.32);return fract((p3.x+p3.y)*p3.z);}
vec2 hash22(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.xx+p3.yz)*p3.zy);}
vec3 hash31(float p){vec3 p3=fract(vec3(p)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.xxy+p3.yzz)*p3.zyx);}
vec3 hash33(vec3 p3){p3=fract(p3*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yxz+33.33);return fract((p3.xxy+p3.yxx)*p3.zyx);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
 return mix(mix(hash12(i),hash12(i+vec2(1,0)),u.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),u.x),u.y);}
float vnoise(vec3 p){vec3 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
 return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),u.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),u.x),u.y),
            mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),u.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),u.x),u.y),u.z);}
float gnoise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
 float a=dot(hash22(i)*2.-1.,f),b=dot(hash22(i+vec2(1,0))*2.-1.,f-vec2(1,0));
 float c=dot(hash22(i+vec2(0,1))*2.-1.,f-vec2(0,1)),d=dot(hash22(i+vec2(1,1))*2.-1.,f-vec2(1,1));
 return a+u.x*(b-a)+u.y*(c-a)+u.x*u.y*(a-b-c+d);}
float fbm(vec2 p,int oct){float a=.5,s=0.;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<oct;i++){s+=a*vnoise(p);p=m*p+vec2(1.7,9.2);a*=.5;}return s;}
float fbm(vec3 p,int oct){float a=.5,s=0.;for(int i=0;i<oct;i++){s+=a*vnoise(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}
float fbm(vec2 p){return fbm(p,5);}
float fbm(vec3 p){return fbm(p,5);}
mat2 rot2(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
mat3 camLook(vec3 ro,vec3 ta,float roll){vec3 w=normalize(ta-ro);vec3 u=normalize(cross(w,vec3(sin(roll),cos(roll),0.)));return mat3(u,cross(u,w),w);}
vec3 camRay(vec2 uv01,vec2 res,mat3 cam,float fl){vec2 p=(uv01*2.-1.)*vec2(res.x/res.y,1.);return normalize(cam*vec3(p,fl));}
float sdSphere(vec3 p,float r){return length(p)-r;}
float sdBox(vec3 p,vec3 b){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);}
float sdRoundBox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float sdTorus(vec3 p,vec2 t){vec2 q=vec2(length(p.xz)-t.x,p.y);return length(q)-t.y;}
float sdCapsule(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-r;}
float sdCylinder(vec3 p,float h,float r){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h);return min(max(d.x,d.y),0.)+length(max(d,0.));}
float sdBox2(vec2 p,vec2 b){vec2 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}
float sdSeg2(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
vec3 toLin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 toSrgb(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 pal(float t,vec3 a,vec3 b,vec3 c,vec3 d){return a+b*cos(TAU*(c*t+d));}
vec3 blackbody(float k){float t=k/100.;vec3 c;
 c.r=t<=66.?1.:clamp(1.292936*pow(t-60.,-.1332047),0.,1.);
 c.g=t<=66.?clamp(.3900816*log(t)-.6318414,0.,1.):clamp(1.129891*pow(t-60.,-.0755148),0.,1.);
 c.b=t>=66.?1.:t<=19.?0.:clamp(.5432068*log(t-10.)-1.196254,0.,1.);return toLin(c);}
const vec3 BOX_N[6]=vec3[6](vec3(1,0,0),vec3(-1,0,0),vec3(0,1,0),vec3(0,-1,0),vec3(0,0,1),vec3(0,0,-1));
int quadCorner(int c){return c==0?0:c==1?1:c==2?2:c==3?0:c==4?2:3;}
vec2 quadVertex(int i){int k=quadCorner(i-(i/6)*6);return vec2(k==1||k==2?.5:-.5,k>=2?.5:-.5);}
vec3 boxNormal(int i){return BOX_N[i/6];}
vec3 boxVertex(int i){vec3 n=BOX_N[i/6];vec2 q=quadVertex(i);vec3 t=abs(n.y)>.5?vec3(1,0,0):vec3(0,1,0);return n*.5+t*q.x+cross(n,t)*q.y;}
`;
const LIB_FS = `
float aa(float d){float w=fwidth(d);return 1.-smoothstep(-w,w,d);}
`;
const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nuniform vec2 uRes;\nuniform float uTime;\n';
const VS_FULL = 'out vec2 vUv;\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));vUv=p;gl_Position=vec4(p*2.-1.,0.,1.);}\n';

// ------------------------------------------------------------------ graphics
function createGfx(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false,
    premultipliedAlpha: true, preserveDrawingBuffer: HEADLESS, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WEBGL2');
  const FLOAT = !!gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');
  const vao = gl.createVertexArray();
  const targets = new Set();
  const G = { gl, floatOK: FLOAT, owner: null, pw: 2, ph: 2, q: 1, time: 0, targets };
  const dummy = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, dummy);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));

  function compileShader(type, parts, label) {
    const src = parts.join('');
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return sh;
    const log = gl.getShaderInfoLog(sh) || '';
    const off = parts.slice(0, -1).join('').split('\n').length - 1;
    const user = parts[parts.length - 1].split('\n');
    const lines = log.split('\n').filter(Boolean).map(l => {
      const m = /^ERROR:\s*\d+:(\d+):\s*(.*)$/.exec(l);
      if (!m) return l;
      const n = +m[1] - off;
      return n >= 1 ? `line ${n}: ${m[2]}\n    > ${(user[n - 1] || '').trim()}` : `(library line ${m[1]}): ${m[2]}`;
    });
    throw new Error(`[${label}] ${type === gl.VERTEX_SHADER ? 'vertex' : 'fragment'} shader error\n${lines.join('\n')}`);
  }
  function program(vsParts, fsParts) {
    const label = (G.owner && G.owner.label) || 'engine';
    const vs = compileShader(gl.VERTEX_SHADER, vsParts, label);
    const fs = compileShader(gl.FRAGMENT_SHADER, fsParts, label);
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`[${label}] link error: ${gl.getProgramInfoLog(p)}`);
    gl.deleteShader(vs); gl.deleteShader(fs);
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS), info = [];
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i);
      info.push({ name: a.name.replace(/\[0\]$/, ''), type: a.type, size: a.size, loc: gl.getUniformLocation(p, a.name) });
    }
    return { p, info };
  }
  const SAMPLERS = new Set([gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_2D_ARRAY, gl.INT_SAMPLER_2D, gl.UNSIGNED_INT_SAMPLER_2D]);
  function uniforms(P, u, tw, th) {
    let unit = 0;
    for (const it of P.info) {
      let v = u[it.name];
      if (it.name === 'uRes' && v === undefined) v = [tw, th];
      if (it.name === 'uTime' && v === undefined) v = G.time;
      if (SAMPLERS.has(it.type)) {
        const tex = v ? (v.tex || v) : dummy;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(it.type === gl.SAMPLER_3D ? gl.TEXTURE_3D : it.type === gl.SAMPLER_2D_ARRAY ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, tex);
        gl.uniform1i(it.loc, unit++);
        continue;
      }
      if (v === undefined || v === null) continue;
      switch (it.type) {
        case gl.FLOAT: it.size > 1 ? gl.uniform1fv(it.loc, v) : gl.uniform1f(it.loc, +v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(it.loc, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(it.loc, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(it.loc, v); break;
        case gl.INT: case gl.BOOL: it.size > 1 ? gl.uniform1iv(it.loc, v) : gl.uniform1i(it.loc, +v | 0); break;
        case gl.INT_VEC2: gl.uniform2iv(it.loc, v); break;
        case gl.INT_VEC3: gl.uniform3iv(it.loc, v); break;
        case gl.INT_VEC4: gl.uniform4iv(it.loc, v); break;
        case gl.FLOAT_MAT2: gl.uniformMatrix2fv(it.loc, false, v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(it.loc, false, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(it.loc, false, v); break;
        default: break;
      }
    }
  }
  function bind(t) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
    gl.viewport(0, 0, t ? t.w : G.pw, t ? t.h : G.ph);
    return t ? [t.w, t.h] : [G.pw, G.ph];
  }
  const BLEND = {
    none: null, add: [gl.ONE, gl.ONE], alpha: [gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA], premul: [gl.ONE, gl.ONE_MINUS_SRC_ALPHA],
    multiply: [gl.DST_COLOR, gl.ZERO], screen: [gl.ONE, gl.ONE_MINUS_SRC_COLOR],
  };
  function blend(mode) {
    const b = BLEND[mode || 'none'];
    if (!b) { gl.disable(gl.BLEND); return; }
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(b[0], b[1]);
  }
  function clear(t, c = [0, 0, 0, 1], depth = true) {
    bind(t);
    gl.clearColor(c[0], c[1], c[2], c.length > 3 ? c[3] : 1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | (depth && t && t.rb ? gl.DEPTH_BUFFER_BIT : 0));
  }
  function sizeOf(t) {
    if (t.fixed) return [t.fw, t.fh];
    const base = t.display ? 1 : G.q;
    return [Math.max(1, Math.round(G.pw * base * t.scale)), Math.max(1, Math.round(G.ph * base * t.scale))];
  }
  function alloc(t, w, h) {
    if (t.w === w && t.h === h) return;
    t.w = w; t.h = h;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, t.float ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, t.float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    if (t.rb) { gl.bindRenderbuffer(gl.RENDERBUFFER, t.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); }
  }
  G.target = (o = {}) => {
    const t = {
      scale: o.scale ?? 1, fixed: !!(o.w || o.h), fw: o.w || o.h, fh: o.h || o.w, display: !!o.display,
      float: o.float !== false && FLOAT, keep: !!o.keep, owner: G.owner, parked: false, w: 0, h: 0,
      tex: gl.createTexture(), fb: gl.createFramebuffer(), rb: o.depth ? gl.createRenderbuffer() : null,
    };
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    const f = o.filter === 'nearest' ? gl.NEAREST : gl.LINEAR, w = o.wrap === 'repeat' ? gl.REPEAT : o.wrap === 'mirror' ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
    alloc(t, ...sizeOf(t));
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    if (t.rb) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.rb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    targets.add(t);
    return t;
  };
  G.free = t => { targets.delete(t); gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); if (t.rb) gl.deleteRenderbuffer(t.rb); };
  G.resize = (pw, ph, q) => {
    G.pw = pw; G.ph = ph; G.q = q;
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    for (const t of targets) if (!t.parked) alloc(t, ...sizeOf(t));
  };
  G.park = (owner, on) => {
    for (const t of targets) {
      if (t.owner !== owner || t.fixed || t.keep || t.parked === on) continue;
      t.parked = on;
      on ? alloc(t, 2, 2) : alloc(t, ...sizeOf(t));
    }
  };
  G.clear = clear;
  G.pass = (src, u = {}, o = {}) => {
    const def = Object.entries(o.defines || {}).map(([k, v]) => `#define ${k} ${v}\n`).join('');
    const P = program([HEAD, VS_FULL], [HEAD, 'in vec2 vUv;\nout vec4 o;\n', LIB, LIB_FS, def, src]);
    return {
      u, program: P.p,
      render(t = null, r = {}) {
        const [w, h] = bind(t);
        if (r.clear) { gl.clearColor(...(r.clearColor || [0, 0, 0, 0])); gl.clear(gl.COLOR_BUFFER_BIT); }
        blend(r.blend || o.blend); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(false);
        gl.useProgram(P.p); uniforms(P, u, w, h);
        gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  };
  const MODES = { triangles: gl.TRIANGLES, points: gl.POINTS, lines: gl.LINES, 'line-strip': gl.LINE_STRIP, strip: gl.TRIANGLE_STRIP };
  G.draw = (o = {}) => {
    const def = Object.entries(o.defines || {}).map(([k, v]) => `#define ${k} ${v}\n`).join('');
    const P = program([HEAD, 'uniform mat4 uProj;\nuniform mat4 uView;\n', LIB, def, o.vert],
      [HEAD, 'out vec4 o;\n', LIB, LIB_FS, def, o.frag]);
    const u = o.uniforms || {};
    return {
      u, program: P.p,
      render(t = null, r = {}) {
        const [w, h] = bind(t);
        if (r.clear) clear(t, r.clearColor || [0, 0, 0, 1]);
        const depth = r.depth ?? o.depth ?? true;
        depth ? gl.enable(gl.DEPTH_TEST) : gl.disable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL); gl.depthMask(r.depthWrite ?? o.depthWrite ?? true);
        const cull = r.cull ?? o.cull ?? false;
        if (cull) { gl.enable(gl.CULL_FACE); gl.cullFace(cull === 'front' ? gl.FRONT : gl.BACK); } else gl.disable(gl.CULL_FACE);
        blend(r.blend || o.blend);
        gl.useProgram(P.p); uniforms(P, u, w, h);
        gl.bindVertexArray(vao);
        gl.drawArraysInstanced(MODES[o.mode || 'triangles'], 0, r.count ?? o.count ?? 36, Math.max(0, r.instances ?? o.instances ?? 1));
        gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      },
    };
  };
  G.texture = (src, o = {}) => {
    const tex = gl.createTexture(), f = o.filter === 'nearest' ? gl.NEAREST : gl.LINEAR;
    const wr = o.wrap === 'repeat' ? gl.REPEAT : o.wrap === 'mirror' ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
    const mips = o.mips !== false && !!src && !(src instanceof HTMLCanvasElement);
    const T = {
      tex, w: 0, h: 0,
      update(s = src) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, o.flipY !== false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!o.premul);
        gl.texImage2D(gl.TEXTURE_2D, 0, o.srgb === false ? gl.RGBA8 : gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, s);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        T.w = s.width || s.videoWidth || 0; T.h = s.height || s.videoHeight || 0;
        if (mips) gl.generateMipmap(gl.TEXTURE_2D);
        return T;
      },
    };
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr);
    if (src) T.update(src);
    return T;
  };
  G.data = (arr, w, h, o = {}) => {
    const ch = o.channels || 4;
    const fm = [null, [gl.R32F, gl.RED], [gl.RG32F, gl.RG], [gl.RGB32F, gl.RGB], [gl.RGBA32F, gl.RGBA]][ch];
    const tex = gl.createTexture();
    const T = {
      tex, w, h,
      update(a = arr) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, fm[0], w, h, 0, fm[1], gl.FLOAT, a);
        return T;
      },
    };
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (arr) T.update(arr);
    return T;
  };
  G.copy = null; // assigned by the deck once its copy pass exists
  G.timeIt = (fn, n = 10) => {
    const px = new Uint8Array(4), sync = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    fn(); sync();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) fn();
    sync();
    return (performance.now() - t0) / n;
  };
  return G;
}

// ------------------------------------------------------------------ film-style post (bloom + grade + dither)
const GRADE = { exposure: 1, tone: 'none', bloom: 0, threshold: 1, radius: .85, contrast: 1, saturation: 1, vignette: 0,
  grain: 0, ca: 0, lift: [0, 0, 0], gain: [1, 1, 1], fade: 0, fadeColor: [0, 0, 0], temp: 0 };
function createPost(G) {
  const LV = 6, down = [], up = [];
  for (let i = 0; i < LV; i++) { down.push(G.target({ scale: 1 / (2 << i), keep: true })); up.push(G.target({ scale: 1 / (2 << i), keep: true })); }
  const pDown = G.pass(`uniform sampler2D tA; uniform vec2 uPx; uniform float uThr,uFirst;
vec3 s(vec2 d){vec3 c=min(texture(tA,vUv+d*uPx).rgb,vec3(200.));
 if(uFirst>.5){float l=max(c.r,max(c.g,c.b));c*=max(0.,l-uThr)/max(l,1e-4);c/=1.+luma(c)*.15;}return c;}
void main(){vec3 c=s(vec2(0))*.125;
 c+=(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125;
 c+=(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625;
 c+=(s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)))*.03125;o=vec4(c,1.);}`, { uPx: [0, 0], uThr: 1, uFirst: 0 });
  const pUp = G.pass(`uniform sampler2D tA,tB; uniform vec2 uPx; uniform float uR;
void main(){vec3 c=vec3(0);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){float w=(x==0?2.:1.)*(y==0?2.:1.);c+=w*texture(tA,vUv+vec2(x,y)*uPx).rgb;}
 o=vec4(texture(tB,vUv).rgb+c/16.*uR,1.);}`, { uPx: [0, 0], uR: 1 });
  const pFinish = G.pass(`uniform sampler2D tA,tB; uniform float uExp,uBloom,uTone,uCon,uSat,uVig,uGrain,uCA,uFade,uTemp,uDither;
uniform vec3 uLift,uGain,uFadeC;
vec3 agxC(vec3 x){vec3 x2=x*x,x4=x2*x2;return 15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;}
vec3 agx(vec3 v){const mat3 M=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
 const mat3 I=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
 v=M*max(v,1e-10);v=clamp(log2(v),-12.47393,4.026069);v=(v+12.47393)/16.500999;v=agxC(v);return pow(max(I*v,0.),vec3(2.2));}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec2 d=vUv-.5;vec3 c;
 if(uCA>0.){vec2 k=d*dot(d,d)*uCA;c=vec3(texture(tA,vUv-k).r,texture(tA,vUv).g,texture(tA,vUv+k).b);}else c=texture(tA,vUv).rgb;
 c=max(c,0.);c+=texture(tB,vUv).rgb*uBloom;c*=uExp;
 c*=vec3(1.+uTemp*.1,1.,1.-uTemp*.1);
 if(uTone>2.5)c=c/(1.+c);else if(uTone>1.5)c=aces(c);else if(uTone>.5)c=agx(c);
 c=toSrgb(c);c=(c-.5)*uCon+.5;c=mix(vec3(luma(c)),c,uSat);c=c*uGain+uLift*(1.-c);
 c*=1.-uVig*smoothstep(.2,1.1,length(d*vec2(uRes.x/uRes.y,1.)*1.15));
 c=mix(c,uFadeC,uFade);
 if(uGrain>0.){float n=hash13(vec3(gl_FragCoord.xy,fract(uTime*7.3)*91.));c+=(n-.5)*uGrain*(1.-abs(luma(c)-.5));}
 float t=hash13(vec3(gl_FragCoord.xy,fract(uTime)*61.))+hash13(vec3(gl_FragCoord.xy+17.,fract(uTime)*37.))-1.;
 c+=t*uDither/255.;o=vec4(sat(c),1.);}`,
  { uExp: 1, uBloom: 0, uTone: 0, uCon: 1, uSat: 1, uVig: 0, uGrain: 0, uCA: 0, uFade: 0, uTemp: 0, uDither: 1,
    uLift: [0, 0, 0], uGain: [1, 1, 1], uFadeC: [0, 0, 0] });
  const TONES = { none: 0, agx: 1, aces: 2, reinhard: 3 };
  return function post(src, dst, gr) {
    const g = Object.assign({}, GRADE, gr || {});
    const u = pFinish.u;
    if (g.bloom > 0) {
      let cur = src;
      for (let i = 0; i < LV; i++) {
        Object.assign(pDown.u, { tA: cur, uPx: [1 / cur.w, 1 / cur.h], uThr: g.threshold, uFirst: i ? 0 : 1 });
        pDown.render(down[i]); cur = down[i];
      }
      let acc = down[LV - 1];
      for (let i = LV - 2; i >= 0; i--) {
        Object.assign(pUp.u, { tA: acc, tB: down[i], uPx: [1 / acc.w, 1 / acc.h], uR: g.radius });
        pUp.render(up[i]); acc = up[i];
      }
      u.tB = up[0];
    } else u.tB = null;
    Object.assign(u, { tA: src, uExp: g.exposure, uBloom: g.bloom / LV * 1.6, uTone: TONES[g.tone] ?? 0, uCon: g.contrast,
      uSat: g.saturation, uVig: g.vignette, uGrain: g.grain, uCA: g.ca, uFade: g.fade, uTemp: g.temp,
      uLift: g.lift, uGain: g.gain, uFadeC: g.fadeColor });
    pFinish.render(dst);
  };
}

// ------------------------------------------------------------------ type (2D canvas text with entrance animations)
function createType(config, view) {
  const fonts = config.fonts || {};
  const FALLBACK = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK KR", "Noto Sans KR", sans-serif';
  const family = key => {
    if (fonts[key]) return `"${fonts[key].family}", ${FALLBACK}`;
    if (key && /[",]/.test(key)) return key;
    if (key) return `"${key}", ${FALLBACK}`;
    const first = Object.values(fonts)[0];
    return first ? `"${first.family}", ${FALLBACK}` : FALLBACK;
  };
  const css = o => `${o.style || 'normal'} ${o.weight || 400} ${o.size || 64}px ${family(o.font)}`;
  const cache = new Map();
  const hasLS = 'letterSpacing' in CanvasRenderingContext2D.prototype;
  const T = { scene: '', bleedOK: false };
  function setFont(g, o) {
    g.font = css(o);
    if (hasLS) g.letterSpacing = ((o.tracking || 0) * (o.size || 64)).toFixed(2) + 'px';
  }
  const DIGIT = /[0-9]/;
  function measurer(g, o) {
    if (!o.tabular) return t => g.measureText(t).width;
    const w0 = g.measureText('0').width;
    return t => { let w = 0; for (const ch of t) w += DIGIT.test(ch) ? w0 : g.measureText(ch).width; return w; };
  }
  function layout(g, str, o) {
    const key = `${str}|${css(o)}|${o.maxWidth || 0}|${o.tracking || 0}|${o.leading || 0}|${o.tabular ? 1 : 0}`;
    let L = cache.get(key);
    if (L) return L;
    if (cache.size > 3000) cache.clear();
    setFont(g, o);
    const W = measurer(g, o);
    const lines = [];
    for (const para of String(str).split('\n')) {
      if (!o.maxWidth || W(para) <= o.maxWidth) { lines.push(para); continue; }
      let cur = '';
      for (const word of para.split(' ')) {
        const tryLine = cur ? cur + ' ' + word : word;
        if (W(tryLine) <= o.maxWidth || !cur) {
          if (!cur && W(word) > o.maxWidth) {           // break an over-long token by characters
            let chunk = '';
            for (const ch of Array.from(word)) { if (W(chunk + ch) > o.maxWidth && chunk) { lines.push(chunk); chunk = ch; } else chunk += ch; }
            cur = chunk;
          } else cur = tryLine;
        } else { lines.push(cur); cur = word; }
      }
      lines.push(cur);
    }
    const m = g.measureText('Hg가');
    const size = o.size || 64;
    const asc = m.fontBoundingBoxAscent || size * .92, desc = m.fontBoundingBoxDescent || size * .24;
    L = { lines: lines.map(t => ({ t, w: W(t) })), asc, desc, lh: size * (o.leading || 1.2), W };
    L.width = Math.max(0, ...L.lines.map(l => l.w));
    cache.set(key, L);
    return L;
  }
  function units(g, L, by, o) {
    const out = [], W = measurer(g, o);
    L.lines.forEach((ln, li) => {
      if (by === 'line' || by === 'all') { out.push({ li, x: 0, w: ln.w, t: ln.t }); return; }
      const parts = by === 'word' ? ln.t.split(/(\s+)/) : Array.from(ln.t);
      let acc = '';
      for (const p of parts) {
        const x = acc ? W(acc) : 0;
        acc += p;
        if (/^\s+$/.test(p) || !p) continue;
        out.push({ li, x, w: W(p), t: p });
      }
    });
    return out;
  }
  // draw(g, str, opts) → { x0, y0, x1, y1, w, h }
  T.draw = (g, str, o = {}) => {
    if (str === undefined || str === null) return null;
    str = String(str);
    const size = o.size || 64;
    const L = layout(g, str, o);
    setFont(g, o);
    const n = L.lines.length, H = n * L.lh;
    const y0 = o.valign === 'middle' ? (o.y || 0) - H / 2 : o.valign === 'bottom' ? (o.y || 0) - H
      : o.valign === 'baseline' ? (o.y || 0) - ((L.lh - (L.asc + L.desc)) / 2 + L.asc) : (o.y || 0);
    const ax = l => (o.align === 'center' ? (o.x || 0) - l.w / 2 : o.align === 'right' ? (o.x || 0) - l.w : (o.x || 0));
    const box = { x0: Infinity, x1: -Infinity, y0, y1: y0 + H };
    L.lines.forEach(l => { const x = ax(l); box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x + l.w); });
    box.w = box.x1 - box.x0; box.h = H;
    if (!o.bleed && T.scene && (box.x0 < -4 || box.y0 < -4 || box.x1 > SW + 4 || box.y1 > SH + 4) && (o.alpha ?? 1) > 0)
      warn(`${T.scene}: text "${str.slice(0, 28).replace(/\n/g, ' ')}" extends outside the 1920×1080 stage (x ${box.x0 | 0}..${box.x1 | 0}, y ${box.y0 | 0}..${box.y1 | 0})`);
    const reveal = clamp(o.reveal ?? 1);
    const alpha = o.alpha ?? 1;
    if (alpha <= 0 || reveal <= 0) return box;
    const fx = o.fx || 'rise';
    const by = fx === 'type' || o.tabular ? 'char' : (o.by || 'line');
    const U = units(g, L, by, o);
    const w0 = o.tabular ? g.measureText('0').width : 0;
    const st = by === 'all' ? 0 : fx === 'type' ? (o.stagger ?? 1) : (o.stagger ?? (o.tabular ? .02 : by === 'char' ? .03 : by === 'word' ? .06 : .12));
    const span = 1 + (U.length - 1) * st;
    const e = easeFn(o.ease || 'out4');
    g.save();
    g.fillStyle = o.color || '#ffffff';
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    if (o.shadow) { g.shadowColor = o.shadow.color || 'rgba(0,0,0,.5)'; g.shadowBlur = (o.shadow.blur || 20) * view.scale; g.shadowOffsetX = (o.shadow.x || 0) * view.scale; g.shadowOffsetY = (o.shadow.y || 0) * view.scale; }
    const base = (L.lh - (L.asc + L.desc)) / 2 + L.asc;
    U.forEach((u, i) => {
      const lp = clamp((reveal * span - i * st));
      if (lp <= 0) return;
      const k = fx === 'type' || fx === 'none' ? 1 : e(lp);
      const ln = L.lines[u.li];
      const x = ax(ln) + u.x + (o.tabular && DIGIT.test(u.t) ? (w0 - g.measureText(u.t).width) / 2 : 0), top = y0 + u.li * L.lh, by0 = top + base;
      g.globalAlpha = alpha * (fx === 'rise' || fx === 'drop' ? Math.min(1, k * 1.4) : fx === 'mask' || fx === 'type' || fx === 'none' ? 1 : k);
      if (fx === 'rise' || fx === 'drop' || fx === 'mask') {
        g.save();
        g.beginPath();
        const pad = size * .25;
        g.rect(x - pad, top - pad * .5, fx === 'mask' ? (u.w + pad) * k + pad * .2 : u.w + pad * 2, L.lh + pad);
        g.clip();
        const dy = fx === 'rise' ? (1 - k) * L.lh * .95 : fx === 'drop' ? -(1 - k) * L.lh * .95 : 0;
        g.fillText(u.t, x, by0 + dy);
        g.restore();
      } else if (fx === 'blur') {
        g.filter = k < .999 ? `blur(${((1 - k) * size * .14 * view.scale).toFixed(1)}px)` : 'none';
        g.fillText(u.t, x, by0);
        g.filter = 'none';
      } else if (fx === 'scale') {
        g.save();
        const cx = x + u.w / 2, cy = top + L.lh / 2, s = .86 + .14 * k;
        g.translate(cx, cy); g.scale(s, s); g.translate(-cx, -cy);
        g.fillText(u.t, x, by0);
        g.restore();
      } else g.fillText(u.t, x, by0);
    });
    g.restore();
    return box;
  };
  T.measure = (g, str, o = {}) => { const L = layout(g, String(str), o); return { w: L.width, h: L.lines.length * L.lh, lines: L.lines.map(l => l.t) }; };
  T.fit = (g, str, o, maxW) => { const w = T.measure(g, str, { ...o, size: 100 }).w; return Math.max(1, Math.floor(100 * maxW / Math.max(1, w))); };
  T.css = css;
  return T;
}

// ------------------------------------------------------------------ tiny procedural audio (off unless config.audio)
function createAudio(enabled) {
  let ac = null, out = null, noise = null, muted = !enabled;
  const A = {
    enabled, get muted() { return muted; },
    unlock() {
      if (!enabled || ac) { if (ac && ac.state === 'suspended') ac.resume(); return; }
      try {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        out = ac.createGain(); out.gain.value = muted ? 0 : .55; out.connect(ac.destination);
        noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { ac = null; }
    },
    mute(v) { muted = v ?? !muted; if (out) out.gain.setTargetAtTime(muted ? 0 : .55, ac.currentTime, .05); return muted; },
    play(name, o = {}) {
      if (!ac || muted) return;
      const t = ac.currentTime + (o.delay || 0), v = o.gain ?? 1;
      const env = (g, a, peak, d) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak * v, t + a); g.gain.exponentialRampToValueAtTime(1e-4, t + a + d); };
      const osc = (type, f0, f1, dur) => { const s = ac.createOscillator(); s.type = type; s.frequency.setValueAtTime(f0, t); if (f1) s.frequency.exponentialRampToValueAtTime(f1, t + dur); return s; };
      const nz = () => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; return s; };
      const g = ac.createGain(); g.connect(out);
      if (name === 'tick') { const s = osc('sine', 1800, 900, .05); env(g, .002, .12, .06); s.connect(g); s.start(t); s.stop(t + .1); }
      else if (name === 'whoosh') {
        const dur = o.dur || .9, s = nz(), f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
        f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(3200, t + dur * .6); f.frequency.exponentialRampToValueAtTime(600, t + dur);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.28 * v, t + dur * .5); g.gain.linearRampToValueAtTime(0, t + dur);
        s.connect(f); f.connect(g); s.start(t); s.stop(t + dur + .05);
      } else if (name === 'boom') {
        const s = osc('sine', 110, 32, 1.2); env(g, .005, .9, 1.4); s.connect(g); s.start(t); s.stop(t + 1.6);
        const n = nz(), f = ac.createBiquadFilter(), g2 = ac.createGain(); f.type = 'lowpass'; f.frequency.value = 400; g2.connect(out);
        env(g2, .002, .35, .5); n.connect(f); f.connect(g2); n.start(t); n.stop(t + .7);
      } else if (name === 'chime') {
        [880, 1320, 1760].forEach((fq, i) => { const s = osc('sine', fq); const gi = ac.createGain(); gi.connect(out); env(gi, .004, .12 / (i + 1), 2.2); s.connect(gi); s.start(t); s.stop(t + 2.4); });
      } else if (name === 'riser') {
        const dur = o.dur || 2.5, s = osc('sawtooth', 80, 640, dur), f = ac.createBiquadFilter(); f.type = 'lowpass';
        f.frequency.setValueAtTime(200, t); f.frequency.exponentialRampToValueAtTime(4000, t + dur);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16 * v, t + dur * .9); g.gain.linearRampToValueAtTime(0, t + dur + .05);
        s.connect(f); f.connect(g); s.start(t); s.stop(t + dur + .1);
      }
    },
  };
  return A;
}

// ------------------------------------------------------------------ built-in transitions
const TRANS = {};
const tpass = (src, extra = {}) => cd => cd.gfx.pass(`uniform sampler2D tA,tB; uniform float p; uniform vec4 uOpt; uniform vec3 uCol;\n${src}`, Object.assign({ p: 0, uOpt: [0, 0, 0, 0], uCol: [0, 0, 0] }, extra));
const simple = (dur, src, optf) => ({
  dur, create(cd) {
    const P = tpass(src)(cd);
    return { render({ A, B, p, out, opt }) { Object.assign(P.u, { tA: A, tB: B, p }, optf ? optf(opt || {}) : {}); P.render(out); } };
  },
});
TRANS.fade = simple(.7, `void main(){o=mix(texture(tA,vUv),texture(tB,vUv),smoothstep(0.,1.,p));}`);
TRANS.dip = simple(1.1, `void main(){vec4 a=texture(tA,vUv),b=texture(tB,vUv);vec4 c=vec4(uCol,1.);
 o=p<.5?mix(a,c,smoothstep(0.,.5,p)):mix(c,b,smoothstep(.5,1.,p));}`, o => ({ uCol: o.color ? color.srgb(o.color) : [0, 0, 0] }));
TRANS.wipe = simple(1.1, `void main(){float an=radians(uOpt.x);vec2 dir=vec2(cos(an),sin(an));
 vec2 c=vUv-.5;c.x*=uRes.x/uRes.y;float span=.5*(abs(dir.x)*uRes.x/uRes.y+abs(dir.y));
 float d=dot(c,dir)/span*.5+.5;float soft=.08;float e=p*(1.+soft*2.)-soft;float k=smoothstep(e-soft,e+soft,1.-d);
 vec2 sh=dir*vec2(uRes.y/uRes.x,1.)*(1.-k)*.04;
 vec4 a=texture(tA,vUv),b=texture(tB,vUv+sh);float edge=exp(-pow((1.-d-e)/(soft*.35),2.))*(1.-abs(p*2.-1.));
 o=mix(a,b,k)+vec4(vec3(edge*.6),0.);}`, o => ({ uOpt: [o.angle ?? 0, 0, 0, 0] }));
TRANS.iris = simple(1.3, `void main(){vec2 c=vec2(uOpt.x,uOpt.y);vec2 q=(vUv-c)*vec2(uRes.x/uRes.y,1.);
 float R=length(max(abs(c-.5)+.5,vec2(0.))*vec2(uRes.x/uRes.y,1.))*1.02;float e=p*p*(3.-2.*p);float r=e*R;
 float w=2.5/uRes.y;float k=1.-smoothstep(r-w,r+w,length(q));
 vec2 zuv=c+(vUv-c)*(1.+(1.-e)*.12);vec4 a=texture(tA,c+(vUv-c)*(1.-e*.06)),b=texture(tB,zuv);
 float ring=exp(-pow((length(q)-r)/(.006+.02*(1.-e)),2.))*(1.-e);o=mix(a,b,k)+vec4(vec3(ring*.8),0.);}`,
o => ({ uOpt: [o.x ?? .5, o.y ?? .5, 0, 0] }));
TRANS.zoom = simple(1.1, `vec4 rb(sampler2D t,vec2 uv,vec2 c,float s){vec4 a=vec4(0);for(int i=0;i<12;i++){float f=float(i)/11.;a+=texture(t,c+(uv-c)*(1.-s*f));}return a/12.;}
void main(){vec2 c=vec2(.5);float e=p*p*(3.-2.*p);
 vec2 ua=c+(vUv-c)/(1.+e*1.4);vec2 ub=c+(vUv-c)/(.82+.18*e);
 vec4 a=rb(tA,ua,c,e*.35),b=rb(tB,ub,c,(1.-e)*.3);o=mix(a,b,smoothstep(.35,.75,p));}`);
TRANS.burn = simple(1.8, `void main(){vec2 q=vUv*vec2(uRes.x/uRes.y,1.);float n=fbm(q*2.4,6)*.8+fbm(q*11.,3)*.2;
 float g=n*.75+(1.-vUv.y)*.12+length(vUv-vec2(.5,.4))*.13;float e=p*1.3-.12;float d=g-e;
 vec4 a=texture(tA,vUv),b=texture(tB,vUv);float k=smoothstep(0.,.01,-d);
 float ember=exp(-pow(d/.012,2.));float char=smoothstep(.07,0.,d)*(1.-k);
 vec3 col=mix(a.rgb*mix(vec3(1.),vec3(.28,.2,.15),char),b.rgb,k);
 col+=vec3(1.,.42,.1)*ember*1.1+vec3(1.,.8,.45)*exp(-pow(d/.004,2.))*.7;
 o=vec4(col,1.);}`);
TRANS.push = simple(1.0, `void main(){float e=p<.5?4.*p*p*p:1.-pow(-2.*p+2.,3.)/2.;float dir=uOpt.x>.5?-1.:1.;
 float v=abs(6.*p*(1.-p));vec4 acc=vec4(0);for(int i=0;i<8;i++){float f=(float(i)/7.-.5)*v*.05;float x=vUv.x+e*dir+f;
 acc+=x<1.&&x>=0.?texture(tA,vec2(x,vUv.y)):texture(tB,vec2(x-dir,vUv.y));}o=acc/8.;}`, o => ({ uOpt: [o.reverse ? 1 : 0, 0, 0, 0] }));
TRANS.glitch = simple(.8, `void main(){float k=sin(p*PI);vec2 cell=floor(vUv*vec2(16.,36.));float r=hash12(cell+floor(p*12.));
 float sh=(r-.5)*.12*k*step(.6,r);vec2 uv=vUv+vec2(sh,0.);float sw=step(hash12(cell*.7+3.),p*1.2-.1);
 vec4 a=vec4(texture(tA,uv+vec2(.01*k,0.)).r,texture(tA,uv).g,texture(tA,uv-vec2(.01*k,0.)).b,1.);
 vec4 b=vec4(texture(tB,uv+vec2(.01*k,0.)).r,texture(tB,uv).g,texture(tB,uv-vec2(.01*k,0.)).b,1.);
 o=mix(a,b,clamp(sw+smoothstep(.75,1.,p),0.,1.));o.rgb+=(hash12(vUv*uRes+p*97.)-.5)*.15*k;}`);

// ------------------------------------------------------------------ UI strings
const STR = {
  ko: { loading: '발표를 여는 중', nowebgl: '이 발표는 WebGL 2가 필요합니다. 컴퓨터의 최신 Chrome, Edge, Safari, Firefox에서 열어 주세요.',
    failed: '발표를 여는 중 오류가 났습니다. 콘솔을 확인하세요.', auto: '자동 재생', manual: '수동 진행', on: '소리 켬', off: '소리 끔', notes: '발표자 노트', next: '다음',
    help: [['다음', '→ · 스페이스 · 클릭'], ['이전', '← · 우클릭'], ['전체 화면', 'F'], ['발표자 노트', 'N'], ['노트 새 창', 'P'], ['전체 장면', 'O'], ['자동 재생', 'A'], ['검은 화면', '.'], ['소리', 'M'], ['도움말', '?']] },
  en: { loading: 'Opening presentation', nowebgl: 'This presentation needs WebGL 2. Open it in a current Chrome, Edge, Safari or Firefox on a computer.',
    failed: 'The presentation failed to start. See the console.', auto: 'Playing by itself', manual: 'Manual', on: 'Sound on', off: 'Sound off', notes: 'Speaker notes', next: 'Next',
    help: [['Next', '→ · space · click'], ['Back', '← · right click'], ['Full screen', 'F'], ['Speaker notes', 'N'], ['Notes window', 'P'], ['All scenes', 'O'], ['Play by itself', 'A'], ['Black screen', '.'], ['Sound', 'M'], ['Help', '?']] },
};

// ------------------------------------------------------------------ fonts
async function loadFonts(config) {
  const data = window.__FONTS || {};
  const jobs = [];
  for (const [key, f] of Object.entries(config.fonts || {})) {
    const src = data[key];
    if (!src) continue;
    jobs.push((async () => {
      try {
        const face = new FontFace(f.family, `url(${src})`, { weight: String(f.weight || '400'), style: f.style || 'normal' });
        await face.load(); document.fonts.add(face);
      } catch (e) { warn(`font ${key} failed to load: ${e.message}`); }
    })());
  }
  await Promise.all(jobs);
  try { await document.fonts.ready; } catch (e) { /* ignore */ }
}

// ------------------------------------------------------------------ deck
async function boot() {
  const config = CD.config;
  const L = STR[config.lang === 'en' ? 'en' : 'ko'];
  const canvas = document.getElementById('stage');
  const ui = document.getElementById('ui');
  const hud = document.getElementById('hud');
  const el = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
  const fatal = msg => { const d = el('fatal'); d.textContent = msg; ui.append(d); };
  let G;
  try { G = createGfx(canvas); } catch (e) { fatal(L.nowebgl); fail(e, 'webgl'); return; }
  await loadFonts(config);

  const view = { pw: 2, ph: 2, scale: 1, ox: 0, oy: 0, x0: 0, y0: 0, x1: SW, y1: SH, aspect: 16 / 9, ppx: 1, q: 1 };
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, px: SW / 2, py: SH / 2, down: false };
  const type = createType(config, view);
  const audio = createAudio(!!config.audio);
  const post = createPost(G);
  const ov = document.createElement('canvas');
  const og = ov.getContext('2d');
  const ovTex = G.texture(null, { srgb: false, premul: true, mips: false });
  const pOver = G.pass('uniform sampler2D tA; void main(){o=texture(tA,vUv);}', {});
  const pCopy = G.pass('uniform sampler2D tA; void main(){o=texture(tA,vUv);}', {});
  const pPresent = G.pass('uniform sampler2D tA; uniform float uBlack; void main(){o=vec4(texture(tA,vUv).rgb*(1.-uBlack),1.);}', { uBlack: 0 });
  G.copy = (src, dst) => { pCopy.u.tA = src; pCopy.render(dst); };
  const hdr = G.target({ depth: true, keep: true });
  const outA = G.target({ display: true, float: false, keep: true });
  const outB = G.target({ display: true, float: false, keep: true });
  const outT = G.target({ display: true, float: false, keep: true });
  const thumbT = G.target({ w: 384, h: 216, float: false });

  const ctx = {
    gl: G.gl, gfx: G, view, mouse, type, text: type, audio, headless: HEADLESS, config, lib: LIB,
    ease, clamp, lerp, invlerp, smooth, damp, rng, fmt, m4, color,
    sfx: (n, o) => { if (!audio.quiet) audio.play(n, o); },
    asset: name => (window.__ASSETS && window.__ASSETS[name]) || 'assets/' + name,
    image: name => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('image ' + name)); im.src = ctx.asset(name); }),
    fill: (g, c) => { g.save(); g.fillStyle = c; g.fillRect(view.x0 - 2, view.y0 - 2, view.x1 - view.x0 + 4, view.y1 - view.y0 + 4); g.restore(); },
    project: (mvp, p) => {
      const x = p[0], y = p[1], z = p[2], w = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
      const nx = (mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12]) / w, ny = (mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13]) / w;
      return [((nx * .5 + .5) * view.pw - view.ox) / view.scale, ((.5 - ny * .5) * view.ph - view.oy) / view.scale, w];
    },
    canvas2d: (w, h, o = {}) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d');
      const tex = G.texture(null, { srgb: o.srgb !== false, mips: false, premul: o.premul });
      return { canvas: c, g, tex, w, h, update() { tex.update(c); return tex; } };
    },
    deck: null,
  };

  // ---- scenes
  const defs = CD.scenes;
  if (!defs.length) { fatal('No scenes. Add files under scenes/.'); return; }
  const ids = new Set();
  defs.forEach((d, i) => {
    if (!d.id || !/^[a-z0-9][a-z0-9-]*$/.test(d.id)) fail(new Error(`scene #${i + 1} needs an id like "my-scene"`), 'deck');
    if (ids.has(d.id)) fail(new Error(`duplicate scene id "${d.id}"`), 'deck');
    ids.add(d.id);
    if (!Array.isArray(d.beats) || !d.beats.length) d.beats = [{ dur: 1 }];
    d.beats.forEach(b => { b.dur = Math.max(.05, +b.dur || 1); });
    if (d.notes && d.notes.length !== d.beats.length) warn(`${d.id}: ${d.beats.length} beats but ${d.notes.length} notes`);
    if (/-\d+$/.test(d.id || '')) warn(`${d.id}: ids ending in -<number> clash with #id-beat links; rename it`);
  });

  class Scene {
    constructor(def, i) {
      this.def = def; this.i = i; this.label = def.id; this.inst = null; this.ready = false; this.parked = false;
      const n = def.beats.length, beats = def.beats;
      const s = this.s = { id: def.id, t: 0, dt: 0, beat: 0, n, p: new Float32Array(n), since: new Float32Array(n),
        enter: 1, exit: 0, dir: 1, q: 1, mouse, view };
      s.at = i => s.p[i] * beats[i].dur;
      s.k = (i, t0 = 0, t1 = beats[i].dur, e = 'io3') => easeFn(e)(clamp((s.p[i] * beats[i].dur - t0) / Math.max(1e-4, t1 - t0)));
      this.bg = def.bg ? color.lin(def.bg) : [0, 0, 0];
    }
    async init() {
      if (this.ready) return;
      if (this._init) return this._init;
      this._init = (async () => {
        G.owner = this;
        try {
          const inst = this.def.create(ctx) || {};
          const pr = inst.init && inst.init();
          G.owner = null;
          if (pr) await pr;
          this.inst = inst; this.ready = true;
        } finally { G.owner = null; }
      })();
      return this._init;
    }
    park(on) {
      if (!this.ready || HEADLESS || this.parked === on) return;
      this.parked = on; G.park(this, on);
      if (!on && this.inst.resize) this.inst.resize();
    }
    reset(beat = 0, done = false) {
      const s = this.s; s.t = 0; s.beat = beat; s.enter = 1; s.exit = 0;
      for (let i = 0; i < s.n; i++) { s.p[i] = done && i <= beat ? 1 : 0; s.since[i] = done && i <= beat ? 30 : 0; }
    }
    fill(beat) { for (let i = 0; i < beat; i++) { this.s.p[i] = 1; this.s.since[i] = 30; } }
    step(dt) {
      const s = this.s, B = this.def.beats;
      s.dt = dt; s.t += dt;
      for (let i = 0; i < s.n; i++) {
        if (i <= s.beat) { s.since[i] += dt; if (s.since[i] >= (B[i].delay || 0)) s.p[i] = Math.min(1, s.p[i] + dt / B[i].dur * (i < s.beat ? 3 : 1)); }
        else { s.since[i] = 0; s.p[i] = Math.max(0, s.p[i] - dt / B[i].dur * 2.4); }
      }
      if (this.inst.update) this.inst.update(s);
    }
    render(out) {
      const s = this.s, inst = this.inst, def = this.def;
      G.clear(hdr, [...this.bg, 1]);
      if (inst.render) inst.render(hdr, s);
      post(hdr, out, typeof def.grade === 'function' ? def.grade(s) : def.grade);
      if (inst.draw) {
        og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, ov.width, ov.height);
        og.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
        og.globalAlpha = 1; og.filter = 'none';
        type.scene = `${def.id} beat ${s.beat + 1}`;
        const r = inst.draw(og, s);
        type.scene = '';
        if (r !== false) { ovTex.update(ov); pOver.u.tA = ovTex; pOver.render(out, { blend: 'premul' }); }
      }
    }
  }
  const R = defs.map((d, i) => new Scene(d, i));

  // ---- transitions
  const T = {};
  const transDef = name => CD.transitions[name] || TRANS[name];
  const getT = (name) => {
    if (!transDef(name)) { warn(`unknown transition "${name}", using fade`); name = 'fade'; }
    if (!T[name]) { G.owner = null; T[name] = { def: transDef(name), inst: transDef(name).create(ctx) }; }
    return T[name];
  };
  const enterOf = d => { const e = d.enterWith || 'fade'; return typeof e === 'string' ? { type: e } : Object.assign({ type: 'fade' }, e); };

  // ---- state
  let cur = -1, tr = null, auto = false, blackT = 0, black = 0, clock = 0, last = 0, chain = 0, stopped = false;
  const ev = {};
  const emit = (k, v) => (ev[k] || []).forEach(f => f(v));
  const QUAL = [1, .84, .7, .58];
  let qual = 1, avg = 16, accT = 0, fastT = 0; const ups = [0, 0, 0, 0];

  function resize() {
    const cw = canvas.clientWidth || innerWidth, ch = canvas.clientHeight || innerHeight;
    let ppx = Math.min(window.devicePixelRatio || 1, 2);
    if (QS.get('px')) ppx = +QS.get('px');
    let pw = cw * ppx, ph = ch * ppx;
    const k = Math.min(1, Math.sqrt((2560 * 1600) / (pw * ph)));
    pw = Math.max(2, Math.round(pw * k)); ph = Math.max(2, Math.round(ph * k));
    const scale = Math.min(pw / SW, ph / SH), ox = (pw - SW * scale) / 2, oy = (ph - SH * scale) / 2;
    Object.assign(view, { pw, ph, scale, ox, oy, x0: -ox / scale, y0: -oy / scale, x1: (pw - ox) / scale, y1: (ph - oy) / scale, aspect: pw / ph, ppx: ppx * k, q: qual });
    ov.width = pw; ov.height = ph;
    G.resize(pw, ph, qual);
    for (const r of R) { r.s.q = qual; if (r.ready && !r.parked && r.inst.resize) r.inst.resize(); }
  }

  function snapshotThumb(r) {
    try {
      r.render(outA); G.copy(outA, thumbT);
      const gl = G.gl, px = new Uint8Array(384 * 216 * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, thumbT.fb); gl.readPixels(0, 0, 384, 216, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const c = document.createElement('canvas'); c.width = 384; c.height = 216;
      const g = c.getContext('2d'), img = g.createImageData(384, 216);
      for (let y = 0; y < 216; y++) img.data.set(px.subarray((215 - y) * 384 * 4, (216 - y) * 384 * 4), y * 384 * 4);
      g.putImageData(img, 0, 0);
      r.thumb = c.toDataURL('image/jpeg', .82);
    } catch (e) { /* thumbnails are optional */ }
  }

  async function warm(r) {
    if (r._warm) return;
    r._warm = true; audio.quiet = true;
    try {
      await r.init(); r.park(false);
      const s = r.s;
      for (let b = 0; b < s.n; b++) {
        r.reset(b, true); if (b === 0 && r.inst.enter) r.inst.enter(s);
        r.step(1e-4); r.render(outA);
        r.reset(b, true); s.p[b] = .5; r.step(1e-4); r.render(outA);
      }
      r.reset(s.n - 1, true); s.t = 2; r.step(1e-4); snapshotThumb(r);
      const e = enterOf(r.def), Tr = getT(e.type);
      for (const p of [.25, .5, .75]) Tr.inst.render({ A: outA, B: outB, p, out: outT, time: 0, opt: e, sa: s, sb: s });
    } catch (e) { fail(e, r.def.id); }
    r.reset(0); audio.quiet = false;
  }

  function settle() {
    R.forEach((r, i) => r.park(Math.abs(i - cur) > 1));
    for (const name in T) { /* transitions are cheap: keep */ }
    if (!HEADLESS) [1, 2].forEach(k => { const r = R[cur + k]; if (r && !r._warm) setTimeout(() => warm(r), 250 * k); });
  }
  function finish() {
    if (!tr) return;
    const { from, to } = tr;
    R[from].s.exit = 0; R[to].s.enter = 1;
    if (R[from].inst.exit) R[from].inst.exit(R[from].s);
    cur = to; tr = null; emit('move'); settle();
    if (chain) { chain = 0; deck.advance(); }
  }

  const deck = {
    ctx, view, gfx: G, audio, R, scenes: defs,
    get cur() { return cur; }, get trans() { return tr; }, get auto() { return auto; }, get muted() { return audio.muted; },
    on(k, f) { (ev[k] = ev[k] || []).push(f); return deck; },
    advance() {
      chain = 0;
      if (tr) { tr.speed = 3.5; chain = 1; return; }
      const r = R[cur];
      if (r.s.beat < r.s.n - 1) { r.s.beat++; r.s.dir = 1; if (config.audio) ctx.sfx('tick', { gain: .5 }); emit('move'); }
      else if (cur < R.length - 1) deck.go(cur + 1);
    },
    back() {
      if (tr) { tr.speed = 3.5; return; }
      const r = R[cur];
      r.s.dir = -1;
      if (r.s.beat > 0) { r.s.beat--; emit('move'); }
      else if (cur > 0) deck.go(cur - 1, { reverse: true, beat: R[cur - 1].s.n - 1 });
    },
    async go(i, { reverse = false, beat = 0, via } = {}) {
      if (i === cur || i < 0 || i >= R.length) return;
      const r = R[i];
      await r.init(); r.park(false); r.reset(beat, reverse);
      if (!reverse) r.fill(beat);
      if (r.inst.enter) r.inst.enter(r.s);
      if (cur < 0) { cur = i; emit('move'); settle(); return; }
      const e = via ? { type: via } : enterOf(reverse ? R[cur].def : r.def);
      const Tr = getT(e.type);
      tr = { from: cur, to: i, T: Tr, opt: e, p: 0, t: 0, dur: (e.dur || Tr.def.dur) * (reverse ? .55 : 1), speed: 1, reverse, linked: e.type !== 'fade' };
      if (Tr.inst.start) Tr.inst.start();
      if (config.audio && e.type !== 'fade') ctx.sfx('whoosh', { dur: tr.dur });
      emit('move');
    },
    jump(id, beat = 0) {
      const i = typeof id === 'number' ? id : R.findIndex(r => r.def.id === id);
      if (i < 0) return;
      if (i === cur && !tr) { R[i].reset(beat); R[i].fill(beat); if (R[i].inst.enter) R[i].inst.enter(R[i].s); emit('move'); return; }
      if (tr) finish();
      deck.go(i, { beat, via: 'fade' });
    },
    setAuto(v) { auto = v; emit('auto'); },
    toggleBlack() { blackT = blackT ? 0 : 1; },
    mute(v) { audio.mute(v); emit('mute'); },
    info() {
      const r = R[tr ? tr.to : cur] || R[0];
      const nx = r.s.beat < r.s.n - 1 ? (r.def.notes || [])[r.s.beat + 1] : (R[r.i + 1] && (R[r.i + 1].def.notes || [])[0]);
      return { scene: r.def.id, index: r.i, beat: r.s.beat, beats: r.s.n, title: r.def.title || r.def.id, notes: (r.def.notes || [])[r.s.beat] || '', next: nx || '' };
    },
    list: () => defs.map(d => ({ id: d.id, title: d.title || d.id, enterWith: enterOf(d).type, beats: d.beats.map(b => ({ dur: b.dur, delay: b.delay || 0, hold: b.hold ?? 3 })) })),
  };
  ctx.deck = deck;

  // ---- frame
  function step(dt) {
    clock += dt; G.time = clock;
    mouse.x += (mouse.tx - mouse.x) * damp(6, dt); mouse.y += (mouse.ty - mouse.y) * damp(6, dt);
    black += (blackT - black) * damp(6, dt);
    if (tr) {
      tr.t += dt * tr.speed; tr.p = clamp(tr.t / tr.dur);
      const a = R[tr.from], b = R[tr.to], k = tr.reverse ? 1 - tr.p : tr.p;
      const leaving = tr.reverse ? b : a, coming = tr.reverse ? a : b;
      leaving.s.exit = tr.linked ? k : 0; coming.s.enter = tr.linked ? k : 1;
      a.s.q = b.s.q = qual; a.step(dt); b.step(dt);
      if (tr.p >= 1) finish();
    } else if (cur >= 0) {
      const r = R[cur]; r.s.q = qual; r.step(dt);
      if (auto) {
        const B = r.def.beats[r.s.beat];
        if (r.s.since[r.s.beat] > (B.delay || 0) + B.dur + (B.hold ?? 3)) {
          if (cur === R.length - 1 && r.s.beat === r.s.n - 1) deck.setAuto(false); else deck.advance();
        }
      }
    }
  }
  let hudTxt = null, hudKey = '';
  function updateHud() {
    if (config.hud === false || cur < 0) { hud.style.opacity = 0; return; }
    const r = tr && tr.p > .5 ? R[tr.to] : R[cur];
    const h = r.def.hud === false ? null : (r.def.hud || {});
    if (!h) { hud.style.opacity = 0; return; }
    const B = r.def.beats[r.s.beat];
    const txt = String((r.inst && r.inst.page && r.inst.page(r.s)) ?? B.page ?? (r.i + 1));
    const col = typeof h.color === 'function' ? h.color(r.s) : h.color || '#ffffff';
    const font = typeof h.font === 'function' ? h.font(r.s) : h.font || 'mono';
    const key = txt + col + font + view.pw + view.ph;
    if (key === hudKey) return;
    hudKey = key;
    const cs = view.scale / view.ppx;
    hud.style.cssText = `opacity:${h.alpha ?? .7};color:${col};font:${h.weight || 500} ${Math.max(11, 22 * cs)}px ${type.css({ font, size: 1 }).replace(/^.*?1px /, '')};right:${Math.max(16, 60 * cs)}px;bottom:${Math.max(12, 40 * cs)}px`;
    if (txt !== hudTxt) { hudTxt = txt; hud.textContent = txt; if (!HEADLESS) { hud.classList.remove('pop'); void hud.offsetWidth; hud.classList.add('pop'); } }
  }
  function draw() {
    if (cur < 0) return;
    let src = outA;
    try {
      if (tr) {
        const a = R[tr.from], b = R[tr.to], rev = tr.reverse, A = rev ? b : a, B = rev ? a : b;
        A.render(outA); B.render(outB);
        tr.T.inst.render({ A: outA, B: outB, p: rev ? 1 - tr.p : tr.p, out: outT, time: clock, opt: tr.opt, sa: A.s, sb: B.s });
        src = outT;
      } else R[cur].render(outA);
    } catch (e) { fail(e, R[cur] && R[cur].def.id); stopped = true; fatal(L.failed + '\n' + (e.message || e)); }
    pPresent.u.tA = src; pPresent.u.uBlack = black; pPresent.render(null);
    updateHud();
  }
  function adapt(ms) {
    if (HEADLESS || document.hidden || ms > 250 || QS.get('q')) return;
    avg = avg * .94 + ms * .06; accT += ms; fastT = ms < 18.5 ? fastT + ms : Math.max(0, fastT - ms * 12);
    const i = QUAL.indexOf(qual);
    if (avg > 21 && accT > 1200 && i < QUAL.length - 1) { ups[i]++; qual = QUAL[i + 1]; accT = fastT = 0; avg = 14; resize(); }
    else if (i > 0 && fastT > 5000 && accT > 6000 && ups[i - 1] < 3 && !tr) { qual = QUAL[i - 1]; accT = fastT = 0; resize(); }
  }
  function frame(now) {
    if (stopped) return;
    requestAnimationFrame(frame);
    const ms = now - last; last = now;
    adapt(ms);
    try { step(Math.min(.05, Math.max(0, ms / 1000))); } catch (e) { fail(e, 'update'); stopped = true; fatal(L.failed + '\n' + (e.message || e)); return; }
    draw();
  }
  if (QS.get('q')) qual = clamp(+QS.get('q'), .25, 1);

  // ---- test hooks (used by scripts/snapshot.py)
  deck.test = {
    resize,
    async seek(id, beat, t, { mx = 0, my = 0 } = {}) {
      const i = R.findIndex(r => r.def.id === id); if (i < 0) throw new Error('no scene ' + id);
      const r = R[i];
      await r.init(); r.park(false); tr = null; cur = i;
      r.reset(0); r.s.enter = 1; mouse.x = mouse.tx = mx; mouse.y = mouse.ty = my;
      if (r.inst.enter) r.inst.enter(r.s);
      const dt = 1 / 60;
      beat = Math.min(beat, r.s.n - 1);
      for (let b = 0; b <= beat; b++) {
        r.s.beat = b;
        const B = r.def.beats[b], T0 = b < beat ? (B.delay || 0) + B.dur + Math.min(1.5, B.hold ?? 1.5) : t;
        for (let x = 0; x < T0; x += dt) { clock += dt; G.time = clock; r.step(Math.min(dt, T0 - x)); }
      }
      draw(); emit('move');
    },
    async trans(id, p) {
      const i = R.findIndex(r => r.def.id === id); if (i < 1) throw new Error('no transition into ' + id);
      const a = R[i - 1], b = R[i];
      await a.init(); await b.init();
      await deck.test.seek(a.def.id, a.s.n - 1, a.def.beats[a.s.n - 1].dur + 1);
      b.park(false); b.reset(0); if (b.inst.enter) b.inst.enter(b.s);
      const e = enterOf(b.def), Tr = getT(e.type);
      tr = { from: i - 1, to: i, T: Tr, opt: e, p: 0, t: 0, dur: e.dur || Tr.def.dur, speed: 1, reverse: false, linked: e.type !== 'fade' };
      if (Tr.inst.start) Tr.inst.start();
      const dt = 1 / 60;
      while (tr && tr.p < p - 1e-6) step(Math.min(dt, (p - tr.p) * tr.dur + 1e-5));
      if (!tr) { cur = i; }
      draw(); tr = null; cur = i;
    },
    perf(id, n = 10) {
      const i = R.findIndex(r => r.def.id === id), r = R[i];
      return G.timeIt(() => { r.s.t += 1 / 60; r.render(outA); pPresent.u.tA = outA; pPresent.render(null); }, n);
    },
    thumb: id => { const r = R.find(x => x.def.id === id); return r && r.thumb; },
  };
  window.__deck = deck;

  // ---- start
  resize();
  if (!HEADLESS) {
    addEventListener('resize', resize);
    if (!QS.has('quick')) {
      const ld = el('load', `<p>${L.loading}</p><div><i></i></div>`);
      ui.append(ld);
      const bar = ld.querySelector('i');
      await new Promise(r => requestAnimationFrame(r));
      for (let i = 0; i < R.length; i++) {
        await warm(R[i]); G.gl.finish();
        if (i > 1) R[i].park(true);
        bar.style.width = Math.round((i + 1) / R.length * 100) + '%';
        await new Promise(r => requestAnimationFrame(r));
      }
      ld.remove();
    }
  }
  const full = (location.hash || '').slice(1), m = /^#([a-z0-9-]+?)(?:-(\d+))?$/.exec(location.hash || '');
  const startId = ids.has(full) ? full : m && ids.has(m[1]) ? m[1] : defs[0].id;
  const startBeat = !ids.has(full) && m && m[2] ? +m[2] - 1 : 0;
  const si = R.findIndex(r => r.def.id === startId);
  try {
    await R[si].init(); R[si].park(false); R[si].reset(startBeat); R[si].fill(startBeat);
    if (R[si].inst.enter) R[si].inst.enter(R[si].s);
  } catch (e) { fail(e, startId); fatal(L.failed + '\n' + (e.message || e)); window.ready = true; return; }
  cur = si; emit('move'); settle();
  if (!HEADLESS) { last = performance.now(); requestAnimationFrame(frame); presenter(deck, L, el, ui); bindInput(); }
  else draw();
  window.ready = true;

  // ---- input
  function bindInput() {
    const toLogical = e => {
      const b = canvas.getBoundingClientRect();
      const nx = (e.clientX - b.left) / b.width, ny = (e.clientY - b.top) / b.height;
      return [nx * 2 - 1, 1 - ny * 2, (nx * view.pw - view.ox) / view.scale, (ny * view.ph - view.oy) / view.scale];
    };
    let sx = 0, sy = 0, st = 0, captured = false;
    addEventListener('pointermove', e => {
      const [x, y, px, py] = toLogical(e);
      mouse.tx = x; mouse.ty = y; mouse.px = px; mouse.py = py;
      const r = R[cur]; if (r && r.inst && r.inst.pointer && !tr) r.inst.pointer('move', px, py, r.s);
    });
    canvas.addEventListener('pointerdown', e => {
      audio.unlock();
      const [, , px, py] = toLogical(e);
      mouse.down = true; mouse.px = px; mouse.py = py; sx = e.clientX; sy = e.clientY; st = performance.now();
      const r = R[cur];
      captured = !!(r && r.inst && r.inst.pointer && !tr && r.inst.pointer('down', px, py, r.s));
      if (captured) canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointerup', e => {
      const [, , px, py] = toLogical(e);
      mouse.down = false;
      const r = R[cur];
      if (r && r.inst && r.inst.pointer && !tr) r.inst.pointer('up', px, py, r.s);
      if (captured) { captured = false; return; }
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { dx < 0 ? deck.advance() : deck.back(); return; }
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && performance.now() - st < 600 && e.button === 0) deck.advance();
    });
    canvas.addEventListener('contextmenu', e => { e.preventDefault(); deck.back(); });
  }
}

// ------------------------------------------------------------------ presenter tools (DOM)
function presenter(deck, L, el, ui) {
  let notes = null, grid = null, help = null, win = null, t0 = 0;
  const toast = msg => { const d = el('toast', msg); ui.append(d); setTimeout(() => (d.style.opacity = 0), 1300); setTimeout(() => d.remove(), 1800); };
  const clock = () => { if (!t0) return '0:00'; const s = Math.floor((performance.now() - t0) / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function refresh() {
    const y = deck.info(), meta = `${clock()}<br>${y.index + 1} / ${deck.scenes.length} · ${y.beat + 1} / ${y.beats}`;
    if (notes) { notes.querySelector('p').textContent = y.notes; notes.querySelector('.meta').innerHTML = meta; }
    if (win && !win.closed) {
      const d = win.document;
      d.getElementById('s').textContent = y.title; d.getElementById('n').textContent = y.notes;
      d.getElementById('x').textContent = y.next ? `${L.next}: ${y.next.split('\n')[0]}` : ''; d.getElementById('m').innerHTML = meta;
    }
  }
  deck.on('move', () => {
    if (!t0) t0 = performance.now();
    refresh();
    const y = deck.info();
    try { history.replaceState(null, '', '#' + y.scene + (y.beat ? '-' + (y.beat + 1) : '')); } catch (e) { /* file:// */ }
  });
  setInterval(refresh, 1000);
  const toggleNotes = () => { if (notes) { notes.remove(); notes = null; } else { notes = el('notes', '<p></p><div class="meta"></div>'); ui.append(notes); refresh(); } };
  const toggleGrid = () => {
    if (grid) { grid.remove(); grid = null; return; }
    grid = el('over');
    deck.R.forEach((r, i) => {
      const b = document.createElement('button');
      b.innerHTML = `<div class="th">${r.thumb ? '' : '<b>' + (i + 1) + '</b>'}</div><span>${i + 1}. ${esc(r.def.title || r.def.id)}</span>`;
      if (r.thumb) b.querySelector('.th').style.backgroundImage = `url(${r.thumb})`;
      b.setAttribute('aria-current', String(deck.info().index === i));
      b.onclick = () => { toggleGrid(); deck.jump(r.def.id); };
      grid.append(b);
    });
    ui.append(grid);
    const c = grid.querySelector('[aria-current=true]'); if (c) c.focus();
  };
  const toggleHelp = () => { if (help) { help.remove(); help = null; } else { help = el('help', L.help.map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join('')); ui.append(help); } };
  const openWin = () => {
    try {
      win = open('', 'deck-notes', 'width=960,height=640');
      if (!win) throw 0;
      win.document.title = L.notes;
      win.document.body.innerHTML = '<style>body{margin:0;background:#101218;color:#f2f4f8;font:28px/1.5 system-ui,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;padding:40px;display:grid;gap:22px;align-content:start}#n{white-space:pre-line}#s,#m{color:#a4abb8;font-size:20px;font-variant-numeric:tabular-nums}#x{color:#7d8696;font-size:20px;white-space:pre-line}</style><div id="s"></div><div id="n"></div><div id="x"></div><div id="m"></div>';
      win.document.onkeydown = key;
      refresh();
    } catch (e) { if (!notes) toggleNotes(); }
  };
  function key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    deck.audio.unlock();
    if (grid && !['Escape', 'o', 'O'].includes(k)) return;
    if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(k)) { e.preventDefault(); if (!e.repeat) deck.advance(); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) { e.preventDefault(); if (!e.repeat) deck.back(); }
    else if (k === 'Home') deck.jump(0);
    else if (k === 'End') deck.jump(deck.scenes.length - 1);
    else if (k === 'f' || k === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); }
    else if (k === 'a' || k === 'A') { deck.setAuto(!deck.auto); toast(deck.auto ? L.auto : L.manual); }
    else if ((k === 'm' || k === 'M') && deck.audio.enabled) { deck.mute(); toast(deck.muted ? L.off : L.on); }
    else if (k === 'n' || k === 'N') toggleNotes();
    else if (k === 'p' || k === 'P') openWin();
    else if (k === 'o' || k === 'O') toggleGrid();
    else if (k === '?' || k === 'h' || k === 'H') toggleHelp();
    else if (k === '.' || k === 'b' || k === 'B') deck.toggleBlack();
    else if (k === 'Escape') { if (grid) toggleGrid(); if (help) toggleHelp(); }
  }
  addEventListener('keydown', key);
  let idle;
  const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 2200); };
  addEventListener('pointermove', wake); wake();
  addEventListener('hashchange', () => {
    const m = /^#([a-z0-9-]+?)(?:-(\d+))?$/.exec(location.hash);
    if (!m) return;
    const y = deck.info(), b = m[2] ? +m[2] - 1 : 0;
    if (m[1] !== y.scene || b !== y.beat) deck.jump(m[1], b);
  });
}

// ------------------------------------------------------------------ public API
const CD = window.CD = {
  version: '1.0.0',
  scenes: [], transitions: {},
  config: { title: 'Presentation', lang: 'ko', audio: false, hud: true, fonts: {} },
  deck(cfg) { Object.assign(CD.config, cfg || {}); },
  scene(def) { CD.scenes.push(def); return def; },
  transition(name, def) { CD.transitions[name] = def; return def; },
  builtins: TRANS,
  start() { if (CD._started) return; CD._started = true; boot().catch(e => { fail(e, 'boot'); window.ready = true; }); },
  ease, clamp, lerp, invlerp, smooth, damp, rng, fmt, m4, color,
};
})();
