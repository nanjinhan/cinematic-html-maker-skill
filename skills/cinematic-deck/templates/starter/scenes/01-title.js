// TEMPLATE · typographic opener — a living background shader + big type.
// Copy, rename the id, then replace the words, palette and motion. Delete what you do not use.
CD.scene({
  id: 'title',
  title: '제목',
  enterWith: 'fade',
  hud: { color: '#ffffff', font: 'mono', alpha: .5 },
  grade: { tone: 'agx', exposure: 1, bloom: .6, threshold: .8, vignette: .45, grain: .05 },
  beats: [
    { dur: 2.4, delay: .3, hold: 3 },
    { dur: 2, hold: 4 },
  ],
  notes: [
    '(첫 문장. 짧게 말하고 멈추세요.)',
    '(둘째 문장.)',
  ],
  create(cd) {
    const bg = cd.gfx.pass(`
uniform float uT, uGlow;
void main(){
  vec2 q=vUv*vec2(uRes.x/uRes.y,1.);
  float n=fbm(vec3(q*1.6,uT*.05),6);
  float band=exp(-pow((vUv.y-.42-(n-.5)*.35)*3.2,2.));
  vec3 c=mix(vec3(.004,.006,.02),vec3(.02,.03,.08),vUv.y);
  c+=pal(n+uT*.01,vec3(.5),vec3(.5),vec3(1.),vec3(0.,.15,.3))*band*.35*uGlow;
  o=vec4(c,1.);
}`, { uT: 0, uGlow: 0 });
    return {
      update(s) { bg.u.uT = s.t; bg.u.uGlow = .3 + .7 * s.k(0); },
      render(hdr) { bg.render(hdr); },
      draw(g, s) {
        cd.text.draw(g, '한 문장으로 된\n큰 제목', { x: 140, y: 300, size: 132, weight: 700, leading: 1.08, tracking: -.02, reveal: s.k(0, .2, 2.2) });
        cd.text.draw(g, '부제는 한 줄, 작고 차분하게.', { x: 146, y: 640, size: 40, color: 'rgba(255,255,255,.72)', reveal: s.k(1), fx: 'blur' });
      },
    };
  },
});
