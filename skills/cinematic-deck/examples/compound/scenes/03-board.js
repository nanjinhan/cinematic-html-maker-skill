// 03 — Rice on a chessboard. Instanced boxes (no vertex buffers: geometry comes from gl_VertexID),
// a sky pass drawn first, real ray-box shadows in the fragment shader, and 3D→2D labels via cd.project.
CD.scene({
  id: 'board',
  title: '체스판의 쌀',
  enterWith: { type: 'iris', x: .8, y: .52 },
  hud: { color: '#2a2622', font: 'mono', alpha: .6 },
  grade: { tone: 'agx', exposure: 1.0, bloom: .35, threshold: 1.1, vignette: .32, grain: .03, contrast: 1.06, saturation: 1.05 },
  beats: [
    { dur: 4.6, delay: .3, hold: 3, page: '64' },
    { dur: 6.5, hold: 3, page: '128' },
    { dur: 8, hold: 5, page: '2⁶⁴' },
  ],
  notes: [
    '오래된 이야기입니다. 체스판 첫 칸에 쌀 한 톨, 다음 칸에 두 톨, 그다음 네 톨. 칸마다 두 배.',
    '첫 줄은 귀엽습니다. 그런데 32번째 칸에 오면 21억 톨이 넘습니다.',
    '64칸을 다 채우면 2의 64제곱 빼기 1, 약 1,845경 톨. 한 톨을 0.02g으로 치면 3,700억 톤쯤 됩니다.\n(숫자가 다 올라갈 때까지 기다리세요.)',
  ],
  create(cd) {
    const { m4, lerp, color } = cd;
    const BASE = .012, CAP = 3000;
    const H = new Float32Array(64);
    const L = (() => { const v = [-.62, .72, .42], l = Math.hypot(...v); return v.map(x => x / l); })();
    const shared = { uL: L, uSunC: [3.1, 2.65, 2.15], uSkyC: color.lin('#5b8fd8'), uFogC: color.lin('#ecd2b4'), uFogK: .011 };

    const sky = cd.gfx.pass(`
uniform vec3 uF,uR,uU,uL,uSkyC,uFogC,uSunC; uniform float uTan,uT;
void main(){
  vec2 p=(vUv*2.-1.)*vec2(uRes.x/uRes.y,1.);
  vec3 rd=normalize(uF+(p.x*uR+p.y*uU)*uTan);
  float h=rd.y;
  vec3 c=mix(uFogC,uSkyC,pow(sat(h*1.7),.5));
  if(h<0.) c=mix(uFogC,uFogC*.72,sat(-h*2.5));
  float mu=max(dot(rd,uL),0.);
  c+=uSunC*(pow(mu,400.)*5.+pow(mu,10.)*.18);
  if(h>0.){ vec2 cp=rd.xz/h*.9+vec2(uT*.01,0.);
    float cl=smoothstep(.55,.92,fbm(cp,6))*sat(h*6.);
    c=mix(c,vec3(1.08,1.04,1.)*(.8+.5*pow(mu,4.)),cl*.7); }
  o=vec4(c,1.);
}`, Object.assign({ uF: [0, 0, -1], uR: [1, 0, 0], uU: [0, 1, 0], uTan: .4, uT: 0 }, shared));

    const SHADOW = `
uniform float uH[64];
float shadow(vec3 p,vec3 L,int self){
  vec3 inv=1./L;
  for(int j=0;j<64;j++){
    if(j==self) continue;
    float h=uH[j]; if(h<.0005) continue;
    vec2 c=vec2(float(j%8)-3.5,3.5-float(j/8));
    vec3 t0=(vec3(c.x-.31,0.,c.y-.31)-p)*inv,t1=(vec3(c.x+.31,h,c.y+.31)-p)*inv;
    vec3 a=min(t0,t1),b=max(t0,t1);
    float tn=max(max(a.x,a.y),a.z),tf=min(min(b.x,b.y),b.z);
    if(tf>max(tn,0.)) return 0.;
  }
  return 1.;
}
uniform vec3 uL,uSunC,uSkyC,uFogC,uEye; uniform float uFogK;
vec3 shade(vec3 base,vec3 n,vec3 w,float sh,float gloss){
  float dif=max(dot(n,uL),0.)*sh;
  vec3 amb=mix(uFogC*.32,uSkyC*.55,n.y*.5+.5);
  vec3 c=base*(uSunC*dif+amb);
  vec3 V=normalize(uEye-w),Hh=normalize(uL+V);
  c+=uSunC*pow(max(dot(n,Hh),0.),70.)*gloss*dif;
  return c;
}`;
    const tiles = cd.gfx.draw({
      instances: 66,                                   // 64 tiles, the frame, the table
      uniforms: Object.assign({ uH: H, uEye: [0, 0, 0] }, shared),
      vert: `out vec3 vW; out vec3 vN; flat out int vId;
void main(){
  int id=gl_InstanceID; vec3 v=boxVertex(gl_VertexID);
  vec3 pos=id<64? v*vec3(.985,.14,.985)+vec3(float(id%8)-3.5,-.07,3.5-float(id/8))
         : id==64? v*vec3(8.9,.3,8.9)+vec3(0.,-.165,0.) : v*vec3(900.,.02,900.)+vec3(0.,-.33,0.);
  vW=pos; vN=boxNormal(gl_VertexID); vId=id;
  gl_Position=uProj*uView*vec4(pos,1.);
}`,
      frag: SHADOW + `in vec3 vW; in vec3 vN; flat in int vId;
void main(){
  vec3 n=normalize(vN);
  bool dark=vId<64 && ((vId%8)+(vId/8))%2==1;
  vec3 base=vId==65? vec3(.33,.29,.25) : vId==64? vec3(.09,.055,.035) : dark? vec3(.17,.10,.06) : vec3(.78,.70,.56);
  if(vId<65) base*=.86+.28*vnoise(vec2(vW.x*2.,vW.z*38.)+float(vId)*3.1);
  float ao=1.;
  if(vId==65){ float d=sdBox2(vW.xz,vec2(4.45)); ao=1.-.6*exp(-max(d,0.)*1.6); }
  if(vId<64 && uH[vId]>.0005){ vec2 c=vec2(float(vId%8)-3.5,3.5-float(vId/8)); float d=sdBox2(vW.xz-c,vec2(.31)); ao=1.-.5*exp(-max(d,0.)*12.); }
  vec3 col=shade(base,n,vW,shadow(vW+n*.003,uL,-1),dark? .35:.18)*ao;
  col=mix(col,uFogC,1.-exp(-length(uEye-vW)*uFogK));
  o=vec4(col,1.);
}`,
    });
    const cols = cd.gfx.draw({
      instances: 64,
      uniforms: Object.assign({ uH: H, uEye: [0, 0, 0] }, shared),
      vert: `uniform float uH[64]; out vec3 vW; out vec3 vN; flat out int vId;
void main(){
  int id=gl_InstanceID; float h=uH[id]; vec3 v=boxVertex(gl_VertexID);
  vec2 c=vec2(float(id%8)-3.5,3.5-float(id/8));
  vec3 pos=vec3(v.x*.62+c.x,(v.y+.5)*h,v.z*.62+c.y);
  if(h<.0005) pos=vec3(0.,-50.,0.);
  vW=pos; vN=boxNormal(gl_VertexID); vId=id;
  gl_Position=uProj*uView*vec4(pos,1.);
}`,
      frag: SHADOW + `in vec3 vW; in vec3 vN; flat in int vId;
void main(){
  vec3 n=normalize(vN);
  vec3 base=vec3(.93,.89,.81)*(.86+.22*hash13(floor(vW*vec3(70.,110.,70.))));
  vec3 col=shade(base,n,vW,shadow(vW+n*.003,uL,vId),.08);
  col=mix(col,uFogC,1.-exp(-length(uEye-vW)*uFogK));
  col=mix(col,mix(uFogC,uSkyC,.55),smoothstep(25.,700.,vW.y));
  o=vec4(col,1.);
}`,
    });

    const cams = [
      { eye: [-.2, 1.75, 10.8], at: [.1, .45, 2.6] },
      { eye: [10.5, 9.5, 16.5], at: [0, 5, -.5] },
      { eye: [-1.2, 1.4, 4.6], at: [3.5, 70, -3.5] },
    ];
    let mvp = m4.ident(), eye = [0, 0, 0];
    const grains = n => (2n ** BigInt(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

    return {
      update(s) {
        for (let i = 0; i < 64; i++) {
          const g = i < 8 ? s.k(0, .4 + i * .45, 1.0 + i * .45, 'out3')
            : i < 32 ? s.k(1, .3 + (i - 8) * .2, 1.4 + (i - 8) * .2, 'io2')
            : s.k(2, .3 + (i - 32) * .085, 1.3 + (i - 32) * .085, 'in2');
          H[i] = Math.min(CAP, BASE * 2 ** i) * g;
        }
        const k1 = s.k(1, 0, 4.5, 'io3'), k2 = s.k(2, 0, 6.5, 'io3');
        const lerp3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
        eye = lerp3(lerp3(cams[0].eye, cams[1].eye, k1), cams[2].eye, k2);
        eye[0] += s.mouse.x * .25; eye[1] += s.mouse.y * .15;
        const at = lerp3(lerp3(cams[0].at, cams[1].at, k1), cams[2].at, k2);
        const fov = lerp(lerp(36, 46, k1), 62, k2);
        const proj = m4.perspective(fov, cd.view.aspect, .3, 6000), view = m4.lookAt(eye, at);
        mvp = m4.mul(proj, view);
        for (const d of [tiles, cols]) Object.assign(d.u, { uProj: proj, uView: view, uEye: eye });
        const f = at.map((v, i) => v - eye[i]), fl = Math.hypot(...f), F = f.map(v => v / fl);
        const rl = Math.hypot(F[2], F[0]), R = [-F[2] / rl, 0, F[0] / rl];   // normalize(cross(F, up))
        const U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
        Object.assign(sky.u, { uF: F, uR: R, uU: U, uTan: Math.tan(fov * Math.PI / 360), uT: s.t });
      },
      render(hdr) { sky.render(hdr); tiles.render(hdr); cols.render(hdr); },
      draw(g, s) {
        const ink = '#191512', shadow = { color: 'rgba(255,245,230,.45)', blur: 24 };
        const labelA = s.p[0] * (1 - s.k(1, 0, 1.2));
        if (labelA > 0) for (let i = 0; i < 8; i++) {
          const c = [i - 3.5, H[i] + .12, 3.5];
          const [x, y, w] = cd.project(mvp, c);
          if (w <= 0) continue;
          cd.text.draw(g, String(2 ** i), { x, y: y - 10, size: 34, weight: 600, align: 'center', valign: 'bottom', color: ink,
            alpha: labelA * s.k(0, .5 + i * .45, 1.1 + i * .45), fx: 'fade', tabular: true });
        }
        const out = 1 - s.k(1, 0, .8);
        cd.text.draw(g, '체스판 첫 칸에 쌀 한 톨.', { x: 140, y: 120, size: 68, weight: 650, color: ink, reveal: s.k(0, 0, 1.4), alpha: out, shadow });
        cd.text.draw(g, '다음 칸에는 두 배씩.', { x: 142, y: 215, size: 44, weight: 450, color: '#3b342d', reveal: s.k(0, 1.4, 2.6), alpha: out });
        const a2 = 1 - s.k(2, 0, .8);
        if (s.beat >= 1 && a2 > 0) {
          const n = 8 + Math.round(24 * s.k(1, .3, 1.4 + 23 * .2, 'linear'));
          const a = a2;
          cd.text.draw(g, `${n}번째 칸`, { x: 140, y: 120, size: 56, weight: 600, color: ink, reveal: s.k(1, .2, 1.2), alpha: a, shadow, tabular: true });
          cd.text.draw(g, grains(n - 1) + ' 톨', { x: 136, y: 190, size: 104, weight: 750, color: ink, tracking: -.02, reveal: s.k(1, .4, 1.4), alpha: a, shadow, tabular: true });
        }
        if (s.beat === 2 || s.p[2] > 0) {
          const n = 32 + Math.round(32 * s.k(2, .3, 1.3 + 31 * .085, 'linear'));
          cd.text.draw(g, '64칸을 모두 채우면', { x: 140, y: 110, size: 52, weight: 600, color: '#ffffff', reveal: s.k(2, .3, 1.3), shadow: { color: 'rgba(0,0,0,.25)', blur: 30 } });
          cd.text.draw(g, (2n ** BigInt(n) - 1n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','), { x: 136, y: 180, size: 76, font: 'mono', color: '#ffffff',
            reveal: s.k(2, .5, 1.5), tabular: true, shadow: { color: 'rgba(0,0,0,.3)', blur: 30 } });
          cd.text.draw(g, '≈ 1,845경 톨 · 한 톨 0.02g이면 약 3,700억 톤', { x: 140, y: 300, size: 36, weight: 500, color: 'rgba(255,255,255,.92)',
            reveal: s.k(2, 5.6, 7.2), shadow: { color: 'rgba(0,0,0,.3)', blur: 24 } });
        }
      },
    };
  },
});
