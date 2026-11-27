// 04 — One point becomes a million. GPU particles: no buffers, every position is computed
// from gl_VertexID; the draw count is the visible count, additive blending + bloom do the glow.
CD.scene({
  id: 'swarm',
  title: '하나가 백만이 되기까지',
  enterWith: 'zoom',
  bg: '#000000',
  hud: { color: '#ffffff', font: 'mono', alpha: .5 },
  grade: { tone: 'agx', exposure: 1.1, bloom: 1.25, threshold: .55, radius: .9, vignette: .45, grain: .05, ca: .02 },
  beats: [
    { dur: 2.5, delay: .3, hold: 3, page: '2⁶⁵' },
    { dur: 6, hold: 3, page: '2⁶⁶' },
    { dur: 9, hold: 6, page: '2⁶⁷' },
  ],
  notes: [
    '하나입니다.',
    '하루에 한 번씩 두 배가 된다고 해 봅시다. 열흘이면 1,024.',
    '스무 번이면 1,048,576. 하루 한 번이면 3주가 안 걸립니다.\n(점들이 은하처럼 퍼질 때까지 말을 아끼세요.)',
  ],
  create(cd) {
    const { m4, lerp } = cd;
    const N = 1 << 20;
    const pts = cd.gfx.draw({
      mode: 'points', count: N, depth: false, blend: 'add',
      uniforms: { uMix: 0, uT: 0, uSize: 1, uGlow: 1 },
      vert: `uniform float uMix,uT,uSize,uGlow; out vec3 vC; out float vA;
void main(){
  int id=gl_VertexID; float fi=float(id);
  vec3 h=hash31(fi*1.618+.5);
  vec3 grid=vec3(0.);
  if(id<1024){ grid=vec3((float(id%32)-15.5)*.25+2.4,(float(id/32)-15.5)*.25-.4,0.); }
  float arm=floor(h.x*3.), r=pow(h.y,.55)*10.;
  float ang=arm*TAU/3.+r*.62+(h.z-.5)*(.55+r*.06)+uT*.04;
  vec3 gal=vec3(cos(ang)*r,(hash11(fi*.37)-.5)*1.1*exp(-r*.22),sin(ang)*r);
  gal+=(hash31(fi*3.1+7.)-.5)*(.28+r*.05);
  float m=smoothstep(0.,1.,uMix*1.35-h.x*.35);
  vec3 pos=mix(grid,gal,m);
  if(id==0) pos=mix(vec3(0.),vec3(0.,.3,0.),m);
  gl_Position=uProj*uView*vec4(pos,1.);
  float px=uRes.y/1080.;
  gl_PointSize=(id==0? 26.*uSize : mix(9.,2.4,m))*px;
  vec3 warm=vec3(1.,.72,.42), cool=vec3(.45,.62,1.);
  vC=mix(warm,cool,smoothstep(2.,9.,r)*m+h.z*.25)*(id==0? 6.*uGlow : mix(2.6,1.1,m));
  vA=id==0? 1. : mix(1.,.55,m);
}`,
      frag: `in vec3 vC; in float vA;
void main(){ vec2 q=gl_PointCoord-.5; float d=length(q); float a=exp(-d*d*18.)*vA; if(a<.004) discard; o=vec4(vC*a,a); }`,
    });
    let count = 1;
    return {
      update(s) {
        const g = s.k(1, .3, 5.2, 'in2'), b3 = s.k(2, .2, 7.5, 'io3');
        const n = s.beat >= 2 || s.p[2] > 0 ? 10 + 10 * s.k(2, 0, 6, 'io2') : 10 * g;
        count = Math.max(1, Math.round(2 ** n));
        pts.u.uMix = b3; pts.u.uT = s.t; pts.u.uSize = 1 - .5 * g; pts.u.uGlow = 1 - .6 * b3;
        const ang = s.t * .05 + b3 * .9, dist = lerp(lerp(14, 12.5, g), 21, b3);
        const eye = [Math.sin(ang) * dist * b3 + s.mouse.x * .6, lerp(0, 9.5, b3) + s.mouse.y * .4, Math.cos(ang) * dist];
        pts.u.uProj = m4.perspective(40, cd.view.aspect, .1, 200);
        pts.u.uView = m4.lookAt(eye, [0, 0, 0]);
      },
      render(hdr) { pts.render(hdr, { count }); },
      draw(g, s) {
        const sh = { color: 'rgba(0,0,0,.6)', blur: 30 };
        const a1 = 1 - s.k(1, 0, .8);
        cd.text.draw(g, '하나.', { x: 140, y: 140, size: 150, weight: 220, reveal: s.k(0, .6, 2.2), alpha: a1, shadow: sh });
        if (s.beat >= 1) {
          const n = s.beat >= 2 || s.p[2] > 0 ? Math.round(10 + 10 * s.k(2, 0, 6, 'io2')) : Math.round(10 * s.k(1, .3, 5.2, 'in2'));
          cd.text.draw(g, `두 배를 ${n}번`, { x: 140, y: 120, size: 52, weight: 500, color: 'rgba(255,255,255,.8)', reveal: s.k(1, 0, 1), tabular: true, shadow: sh });
          cd.text.draw(g, cd.fmt.num(2 ** n), { x: 134, y: 185, size: 160, weight: 700, tracking: -.02, reveal: s.k(1, .2, 1.2), tabular: true, shadow: sh });
        }
        if (s.beat >= 2 || s.p[2] > 0)
          cd.text.draw(g, '하루 한 번 두 배라면, 3주가 안 걸립니다.', { x: 140, y: 930, size: 40, weight: 400, color: 'rgba(225,232,255,.86)', reveal: s.k(2, 6, 8), fx: 'blur' });
      },
    };
  },
});
