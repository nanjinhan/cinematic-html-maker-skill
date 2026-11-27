// TEMPLATE · flat 2D slide (exact colours, no grade) — use for the deliberately "boring office
// template" device, for quotes, or for a clean data slide. Everything happens in draw().
CD.scene({
  id: 'flat',
  title: '평범한 슬라이드',
  enterWith: 'glitch',
  bg: '#ffffff',
  hud: { color: '#8c8c8c', font: 'boring', alpha: 1 },
  beats: [
    { dur: .6, hold: 4 },
    { dur: 3, hold: 4 },
  ],
  notes: ['(평범하게 읽기.)', '(목록이 떨어지는 동안 말을 멈추기.)'],
  create(cd) {
    const items = ['첫 번째 항목', '두 번째 항목', '세 번째 항목'];
    return {
      draw(g, s) {
        cd.fill(g, '#ffffff');
        cd.text.draw(g, '평범한 제목', { x: 130, y: 150, size: 76, font: 'boring', color: '#1e1e1e', valign: 'middle', reveal: s.k(0), fx: 'fade' });
        items.forEach((t, i) => {
          const fall = s.k(1, i * .25, 1.6 + i * .25, 'in3');
          cd.text.draw(g, '•   ' + t, { x: 150, y: 330 + i * 104 + fall * 900, size: 44, font: 'boring', color: '#262626', valign: 'middle', reveal: s.k(0), fx: 'fade', bleed: true });
        });
        g.fillStyle = '#c9d6ea'; g.fillRect(-400, 1046, 2720, 6);
        g.fillStyle = '#3f6fb5'; g.fillRect(-400, 1052, 2720, 40);
      },
    };
  },
});
