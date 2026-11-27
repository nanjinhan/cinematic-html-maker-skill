// TEMPLATE · data as architecture — one instanced box draw (no vertex buffers), heights from a
// uniform array, a sky pass first, labels placed in 2D with cd.project(). Edit DATA.
CD.scene({
  id: 'bars',
  title: '데이터 도시',
  enterWith: 'zoom',
  hud: { color: '#1d1d1f', font: 'mono', alpha: .6 },
  grade: { tone: 'agx', exposure: 1.05, bloom: .25, threshold: 1.2, vignette: .3, grain: .03 },
  beats: [
    { dur: 4, delay: .3, hold: 3 },
    { dur: 5, hold: 4 },
  ],
  notes: ['(막대가 하나씩 자라는 동안 첫 해를 말하기.)', '(카메라가 돌면 마지막 숫자를 강조하기.)'],
  create(cd) {
    const DATA = [['2019', 1.0], ['2020', 1.6], ['2021', 2.7], ['2022', 4.4], ['2023', 7.1], ['2024', 11.5]];
    const N = DATA.length, H = new Float32Array(16);
    const L = [-.5, .78, .38].map((v, _, a) => v / Math.hypot(...a));
    // screen-space sky whose horizon line follows the 3D camera (uHy = horizon height in 0..1 screen units)
    const sky = cd.gfx.pass(`uniform vec3 uTop,uHor; uniform float uHy; void main(){ o=vec4(mix(uHor,uTop,pow(sat((vUv.y-uHy)/(1.-uHy)),.7)),1.); }`,
      { uTop: cd.color.lin('#9db8dd'), uHor: cd.color.lin('#efe6da'), uHy: .5 });
    const boxes = cd.gfx.draw({
      instances: N + 1,
      uniforms: { uH: H, uN: N, uL: L, uFog: cd.color.lin('#efe6da') },
      vert: `uniform float uH[16]; uniform int uN; out vec3 vW; out vec3 vN; flat out int vId;
void main(){
  int id=gl_InstanceID; vec3 v=boxVertex(gl_VertexID);
  vec3 pos = id<uN ? vec3(v.x*.7+(float(id)-float(uN-1)*.5)*1.25,(v.y+.5)*max(uH[id],.001),v.z*.7)
                   : v*vec3(800.,.02,800.)+vec3(0.,-.01,0.);
  vW=pos; vN=boxNormal(gl_VertexID); vId=id;
  gl_Position=uProj*uView*vec4(pos,1.);
}`,
      frag: `uniform vec3 uL,uFog; uniform int uN; in vec3 vW; in vec3 vN; flat in int vId;
void main(){
  vec3 n=normalize(vN);
  vec3 alb = vId<uN ? (vId==uN-1 ? vec3(.85,.25,.12) : vec3(.82,.8,.76)) : vec3(.55,.52,.48);
  float dif=max(dot(n,uL),0.);
  vec3 c=alb*(vec3(2.6,2.3,2.)*dif+vec3(.45,.5,.6)*(.55+.45*n.y));
  c=mix(c,uFog,1.-exp(-length(vW)*.012));
  o=vec4(c,1.);
}`,
    });
    let mvp = cd.m4.ident();
    return {
      update(s) {
        for (let i = 0; i < N; i++) H[i] = DATA[i][1] * s.k(0, .2 + i * .45, 1.1 + i * .45, 'out3');
        const a = -.35 + .7 * s.k(1, 0, 5, 'io3') + s.mouse.x * .08;
        const eye = [Math.sin(a) * 20, cd.lerp(6, 10, s.k(1)), Math.cos(a) * 20];
        const proj = cd.m4.perspective(40, cd.view.aspect, .1, 600), view = cd.m4.lookAt(eye, [0, 5.6, 0]);
        Object.assign(boxes.u, { uProj: proj, uView: view });
        mvp = cd.m4.mul(proj, view);
        const [, hy] = cd.project(mvp, [-eye[0] * 1000, 0, -eye[2] * 1000]);         // a point on the far horizon
        sky.u.uHy = cd.clamp(1 - (hy * cd.view.scale + cd.view.oy) / cd.view.ph, 0, .98);
      },
      render(hdr) { sky.render(hdr); boxes.render(hdr); },
      draw(g, s) {
        cd.text.draw(g, '여섯 해 동안 11배', { x: 140, y: 120, size: 76, weight: 700, color: '#1d1d1f', reveal: s.k(0, 0, 1.5) });
        DATA.forEach(([label, v], i) => {
          const x = (i - (N - 1) / 2) * 1.25;
          const [px, py] = cd.project(mvp, [x, H[i] + .25, 0]);
          const a = s.k(0, .5 + i * .45, 1.2 + i * .45);
          cd.text.draw(g, cd.fmt.num(H[i], 1), { x: px, y: py, size: 34, weight: 650, color: '#1d1d1f', align: 'center', valign: 'bottom', alpha: a, fx: 'fade', tabular: true });
          const [lx, ly] = cd.project(mvp, [x, 0, .9]);
          cd.text.draw(g, label, { x: lx, y: ly, size: 26, font: 'mono', color: '#55514c', align: 'center', valign: 'top', alpha: a, fx: 'fade' });
        });
      },
    };
  },
});
