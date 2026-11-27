// TEMPLATE · raymarched SDF world — ground, one object, soft shadows, AO, sky, distance fog.
// Rendered at 0.75 scale into its own target, then copied into hdr (cheap way to stay fast).
CD.scene({
  id: 'monolith',
  title: '레이마칭 장면',
  enterWith: { type: 'iris', x: .5, y: .5 },
  hud: { color: '#ffffff', font: 'mono', alpha: .55 },
  grade: { tone: 'agx', exposure: 1.1, bloom: .4, threshold: 1.2, vignette: .35, grain: .035, contrast: 1.05 },
  beats: [
    { dur: 3.5, delay: .4, hold: 3 },
    { dur: 5, hold: 4 },
  ],
  notes: ['(무엇이 나타나는지 말하기.)', '(카메라가 다가가는 동안 의미를 말하기.)'],
  create(cd) {
    const rt = cd.gfx.target({ scale: .75 });
    const march = cd.gfx.pass(`
uniform vec3 uRo,uTa; uniform float uRise;
vec2 map(vec3 p){
  float ground=p.y+.03*fbm(p.xz*.5,3);
  float mono=sdRoundBox(p-vec3(0.,1.6*uRise-.02,0.),vec3(.5,1.6*uRise+.001,.14),.02);
  return ground<mono? vec2(ground,0.) : vec2(mono,1.);
}
vec3 nrm(vec3 p){vec2 e=vec2(.0015,0.);return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x));}
float shadow(vec3 ro,vec3 rd){float r=1.,t=.02;for(int i=0;i<48;i++){float h=map(ro+rd*t).x;r=min(r,10.*h/t);t+=clamp(h,.02,.4);if(r<.001||t>30.)break;}return sat(r);}
float occl(vec3 p,vec3 n){float a=0.,s=1.;for(int i=1;i<=5;i++){float h=.08*float(i);a+=(h-map(p+n*h).x)*s;s*=.6;}return sat(1.-2.*a);}
vec3 skyc(vec3 rd,vec3 L){vec3 c=mix(vec3(.62,.62,.66),vec3(.1,.2,.42),pow(sat(rd.y),.5));
  c+=vec3(1.,.66,.4)*pow(max(dot(rd,L),0.),20.)*.7;c+=vec3(9.,6.,4.)*smoothstep(.9993,.9997,dot(rd,L));return c;}
void main(){
  vec3 L=normalize(vec3(-.55,.32,-.75));
  vec3 rd=camRay(vUv,uRes,camLook(uRo,uTa,0.),1.8);
  float t=0.; vec2 h=vec2(0.); bool hit=false;
  for(int i=0;i<128;i++){h=map(uRo+rd*t);if(h.x<.0008*t){hit=true;break;}t+=h.x*.9;if(t>90.)break;}
  vec3 col=skyc(rd,L);
  if(hit){
    vec3 p=uRo+rd*t,n=nrm(p);
    vec3 alb=h.y>.5? vec3(.03) : vec3(.4,.36,.31);
    float dif=max(dot(n,L),0.)*shadow(p+n*.01,L);
    vec3 c=alb*(vec3(3.,2.5,2.)*dif+vec3(.36,.42,.55)*(.5+.5*n.y)*occl(p,n));
    if(h.y>.5) c+=vec3(1.)*pow(max(dot(reflect(rd,n),L),0.),80.)*dif;
    col=mix(c,skyc(normalize(vec3(rd.x,0.,rd.z)),L),1.-exp(-t*.05));
  }
  o=vec4(col,1.);
}`, { uRo: [0, 1, 9], uTa: [0, 1.4, 0], uRise: 0 });
    return {
      update(s) {
        const k = s.k(1, 0, 5, 'io3');
        march.u.uRise = s.k(0, 0, 3.5, 'io3');
        march.u.uRo = [cd.lerp(0, 2.2, k) + s.mouse.x * .3, cd.lerp(1.1, .9, k), cd.lerp(9.5, 4.8, k)];
        march.u.uTa = [0, cd.lerp(1.3, 1.6, k), 0];
      },
      render(hdr) { march.render(rt); cd.gfx.copy(rt, hdr); },
      draw(g, s) {
        cd.text.draw(g, '무엇이 나타났는가', { x: 140, y: 140, size: 84, weight: 650, reveal: s.k(0, 1, 3), shadow: { color: 'rgba(0,0,0,.35)', blur: 30 } });
        cd.text.draw(g, '카메라가 다가가는 동안 한 문장.', { x: 144, y: 260, size: 40, color: 'rgba(255,255,255,.8)', reveal: s.k(1, 1, 3) });
      },
    };
  },
});
