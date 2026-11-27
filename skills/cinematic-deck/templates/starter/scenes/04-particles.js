// TEMPLATE · GPU particles — positions computed from gl_VertexID (no buffers), additive blending,
// the draw count is animated per beat. Swap the two layouts for your own shapes.
CD.scene({
  id: 'particles',
  title: '입자',
  enterWith: 'dip',
  bg: '#000000',
  hud: { color: '#ffffff', font: 'mono', alpha: .5 },
  grade: { tone: 'agx', exposure: 1.1, bloom: 1.1, threshold: .5, vignette: .45, grain: .05 },
  beats: [
    { dur: 4, delay: .3, hold: 3 },
    { dur: 6, hold: 5 },
  ],
  notes: ['(구가 채워지는 동안.)', '(흩어져 원반이 되는 동안.)'],
  create(cd) {
    const N = 200000;
    const pts = cd.gfx.draw({
      mode: 'points', count: N, depth: false, blend: 'add',
      uniforms: { uMix: 0, uT: 0 },
      vert: `uniform float uMix,uT; out vec3 vC;
void main(){
  float i=float(gl_VertexID); vec3 h=hash31(i*1.37+.1);
  float th=h.x*TAU, ph=acos(2.*h.y-1.);
  vec3 sphere=vec3(sin(ph)*cos(th),cos(ph),sin(ph)*sin(th))*2.6;
  float r=pow(h.z,.6)*7.; float a=th+r*.35+uT*.05;
  vec3 disk=vec3(cos(a)*r,(hash11(i*.71)-.5)*.3,sin(a)*r);
  vec3 p=mix(sphere,disk,smoothstep(0.,1.,uMix*1.3-h.y*.3));
  gl_Position=uProj*uView*vec4(p,1.);
  gl_PointSize=2.4*uRes.y/1080.;
  vC=mix(vec3(1.,.75,.5),vec3(.5,.65,1.),h.z)*1.4;
}`,
      frag: `in vec3 vC; void main(){ float d=length(gl_PointCoord-.5); float a=exp(-d*d*18.); o=vec4(vC*a,a); }`,
    });
    let count = 0;
    return {
      update(s) {
        count = Math.round(N * s.k(0, 0, 4, 'in3'));
        pts.u.uMix = s.k(1, 0, 6, 'io3'); pts.u.uT = s.t;
        const a = s.t * .08, d = cd.lerp(10, 15, s.k(1));
        pts.u.uProj = cd.m4.perspective(40, cd.view.aspect, .1, 100);
        pts.u.uView = cd.m4.lookAt([Math.sin(a) * d, cd.lerp(1, 6, s.k(1)), Math.cos(a) * d], [0, 0, 0]);
      },
      render(hdr) { pts.render(hdr, { count }); },
      draw(g, s) {
        cd.text.draw(g, cd.fmt.num(count), { x: 140, y: 130, size: 120, weight: 700, tabular: true, reveal: s.k(0, 0, 1) });
        cd.text.draw(g, '개의 점', { x: 146, y: 290, size: 40, color: 'rgba(255,255,255,.75)', reveal: s.k(0, .5, 1.5) });
      },
    };
  },
});
