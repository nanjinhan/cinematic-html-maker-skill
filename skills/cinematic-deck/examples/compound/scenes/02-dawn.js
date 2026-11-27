// 02 — Dawn over the sea. One full-screen fragment shader (sky, clouds, ocean, sun glitter);
// the sun's elevation is driven by the beats, the numbers count up in the 2D layer.
CD.scene({
  id: 'dawn',
  title: '하루 1%',
  enterWith: 'burn',
  hud: { color: '#ffffff', font: 'mono', alpha: .55 },
  grade: s => ({ tone: 'agx', exposure: .95 + .3 * s.k(1), bloom: .7, threshold: 1.2, vignette: .42, grain: .045, ca: .012, saturation: 1.12, contrast: 1.1 }),
  beats: [
    { dur: 3, delay: .4, hold: 3, page: '8' },
    { dur: 6, hold: 4, page: '16' },
    { dur: 3.5, hold: 5, page: '32' },
  ],
  notes: [
    '하루 1%. 아주 작은 차이입니다. 오늘과 내일을 비교하면 거의 구분이 안 됩니다.',
    '그런데 매일 1%씩 나아지면, 1년 뒤에는 1.01의 365제곱, 약 37.8배가 됩니다.',
    '반대로 매일 1%씩 나빠지면 0.99의 365제곱, 0.03배. 같은 1%가 양쪽으로 이만큼 벌어집니다.',
  ],
  create(cd) {
    const sea = cd.gfx.pass(`
uniform float uSun, uT; uniform vec2 uCam;
vec3 sky(vec3 rd, vec3 sd, float day){
  float h=max(rd.y,0.), mu=dot(rd,sd), rise=smoothstep(-.2,.08,sd.y);
  vec3 zen=mix(vec3(.003,.006,.028),vec3(.025,.08,.28),day);
  vec3 mid=mix(vec3(.012,.016,.05),vec3(.16,.25,.5),day);
  vec3 hor=mix(vec3(.32,.1,.09),vec3(1.5,.62,.28),rise);
  hor=mix(hor,vec3(.95,.88,.86),smoothstep(.25,.6,sd.y));
  vec3 c=mix(mid,zen,smoothstep(0.,.55,h));
  c=mix(c,hor,exp(-h*mix(16.,6.5,rise))*(.4+.6*rise));
  float side=pow(max(mu,0.),4.);
  c+=vec3(1.,.38,.14)*side*exp(-h*4.5)*1.1*smoothstep(-.25,.05,sd.y);
  c+=vec3(1.,.6,.3)*pow(max(mu,0.),70.)*1.6*smoothstep(-.1,.02,sd.y);
  c+=vec3(1.,.85,.6)*pow(max(mu,0.),1400.)*10.;
  c+=vec3(60.,40.,22.)*smoothstep(.99965,.9998,mu)*smoothstep(-.003,.004,rd.y);
  vec2 sp=rd.xz/(rd.y+.2)*110.; vec2 cell=floor(sp);
  float star=step(.9965,hash12(cell))*smoothstep(.45,.0,length(fract(sp)-.5))*(1.-day)*(1.-side)*smoothstep(.06,.35,rd.y);
  return c+vec3(star)*1.6;
}
float waves(vec2 q){
  float h=.11*sin(dot(q,vec2(.2,.98))*1.1+uT*1.0)+.06*sin(dot(q,vec2(-.62,.78))*1.9+uT*1.6)
        +.03*sin(dot(q,vec2(.9,.44))*3.6+uT*2.4);
  return h+.09*gnoise(q*.7+vec2(0.,uT*.25))+.035*gnoise(q*2.6-vec2(uT*.45,0.))+.012*gnoise(q*7.-uT*.8);
}
void main(){
  vec2 p=(vUv*2.-1.)*vec2(uRes.x/uRes.y,1.);
  vec3 ro=vec3(0.,1.15,0.);
  vec3 rd=normalize(vec3(p.x+uCam.x*.04,p.y+.36+uCam.y*.03,-2.1));
  vec3 sd=normalize(vec3(.5,uSun,-1.));
  float day=smoothstep(-.14,.4,uSun);
  vec3 col;
  if(rd.y>0.){
    col=sky(rd,sd,day);
    float t=40./rd.y; vec2 cp=(ro+rd*t).xz*.012+vec2(uT*.004,0.);
    float d=smoothstep(.5,.86,fbm(cp,6)), thin=smoothstep(.45,.95,fbm(cp*3.1+7.,4));
    float mu=max(dot(rd,sd),0.);
    vec3 lit=mix(vec3(.028,.022,.04),vec3(1.2,.5,.26),smoothstep(-.16,.1,uSun));
    lit=mix(lit,vec3(1.,.96,.94),smoothstep(.25,.55,uSun));
    lit*=.4+1.3*pow(mu,6.)+.35*thin;
    col=mix(col,lit,d*.8*smoothstep(.0,.16,rd.y));
  } else {
    float t=-ro.y/rd.y; vec3 ps=ro+rd*t; vec2 q=ps.xz;
    float e=.03+t*.0025;
    float h0=waves(q),hx=waves(q+vec2(e,0.)),hz=waves(q+vec2(0.,e));
    vec3 n=normalize(vec3(-(hx-h0)/e,1.,-(hz-h0)/e));
    n=normalize(mix(n,vec3(0,1,0),smoothstep(30.,260.,t)));
    vec3 rr=reflect(rd,n); rr.y=abs(rr.y);
    float fr=.02+.98*pow(1.-max(dot(n,-rd),0.),5.);
    vec3 water=mix(vec3(.001,.003,.008),vec3(.008,.03,.05),day);
    col=mix(water,sky(rr,sd,day),fr);
    col+=vec3(40.,27.,15.)*pow(max(dot(rr,sd),0.),700.)*smoothstep(-.04,.02,uSun);
    col=mix(col,sky(normalize(vec3(rd.x,.002,rd.z)),sd,day),1.-exp(-t*.004));
  }
  o=vec4(col,1.);
}`, { uSun: -.1, uT: 0, uCam: [0, 0] });

    const pow = Math.pow;
    return {
      update(s) {
        sea.u.uSun = -.11 + .07 * s.k(0, 0, 3, 'io2') + .2 * s.k(1, 0, 6, 'io3') + .03 * s.k(2);
        sea.u.uT = s.t + 20;
        sea.u.uCam = [s.mouse.x, s.mouse.y];
      },
      render(hdr) { sea.render(hdr); },
      draw(g, s) {
        const shadow = { color: 'rgba(0,0,0,.35)', blur: 30 };
        cd.text.draw(g, '하루 1%.', { x: 140, y: 150, size: 150, weight: 250, tracking: -.02, reveal: s.k(0, 0, 1.8), shadow });
        cd.text.draw(g, '아주 작은 차이입니다.', { x: 146, y: 345, size: 40, weight: 400, color: 'rgba(255,255,255,.78)', reveal: s.k(0, 1, 3), fx: 'blur' });
        if (s.beat >= 1 || s.p[1] > 0) {
          const k = s.k(1, .4, 5.2, 'io3');
          const v = pow(1.01, 365 * k);
          cd.text.draw(g, '1.01' + cd.fmt.sup(Math.round(365 * k)), { x: 146, y: 470, size: 46, font: 'mono', color: '#ffd9a8', reveal: s.k(1, 0, .8), tabular: true });
          cd.text.draw(g, cd.fmt.num(v, 1), { x: 136, y: 520, size: 230, weight: 700, tracking: -.03, tabular: true, color: '#fff4e6', reveal: s.k(1, .2, 1.2), shadow });
          cd.text.draw(g, '매일 1%씩 나아지면, 1년 뒤', { x: 146, y: 790, size: 38, weight: 500, color: 'rgba(255,240,225,.9)', reveal: s.k(1, 4.4, 6) });
        }
        if (s.beat >= 2 || s.p[2] > 0) {
          const k = s.k(2, .2, 3, 'io3');
          cd.text.draw(g, '0.99' + cd.fmt.sup(Math.round(365 * k)) + ' = ' + pow(.99, 365 * k).toFixed(2), {
            x: 146, y: 880, size: 48, font: 'mono', color: '#a9bfe6', tabular: true, reveal: s.k(2, 0, 1), shadow });
          cd.text.draw(g, '매일 1%씩 나빠지면', { x: 146, y: 950, size: 32, weight: 500, color: 'rgba(200,214,240,.85)', reveal: s.k(2, 1.6, 3.2) });
        }
      },
    };
  },
});
