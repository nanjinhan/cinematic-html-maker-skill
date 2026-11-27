// 05 — Back to the dull template, so the room thinks it is over. Then the footer line bends.
CD.scene({
  id: 'fin',
  title: '질문',
  enterWith: 'glitch',
  bg: '#ffffff',
  hud: { color: '#8c8c8c', font: 'boring', alpha: 1, weight: 400 },
  beats: [
    { dur: .6, hold: 4, page: '1' },
    { dur: 9, delay: 2.5, hold: 8, page: '1' },
  ],
  notes: [
    '질문 있으신가요?\n(처음의 밋밋한 템플릿으로 돌아왔습니다. 끝난 것처럼 두세요.)',
    '(다음을 누르고 화면을 보세요. 아래쪽 선이 천천히 휘어집니다.)\n오늘이 1일차입니다.',
  ],
  create(cd) {
    const BLUE = '#3f6fb5';
    const curve = u => (Math.exp(7 * u) - 1) / (Math.exp(7) - 1);
    return {
      draw(g, s) {
        cd.fill(g, '#ffffff');
        cd.text.draw(g, '질문 있으신가요?', { x: 960, y: 480, size: 92, font: 'boring', color: '#1e1e1e', align: 'center', valign: 'middle', reveal: s.k(0), fx: 'fade' });
        const bend = s.k(1, 0, 9, 'io2');
        cd.text.draw(g, '오늘이 1일차입니다.', { x: 960, y: 600, size: 40, font: 'boring', color: '#7f7f7f', align: 'center', valign: 'middle',
          reveal: s.k(1, 6.5, 8.5), fx: 'fade' });
        const x0 = cd.view.x0 - 10, x1 = cd.view.x1 + 10;
        g.save();
        g.lineCap = 'butt'; g.lineJoin = 'round';
        const path = (dy, w, col) => {
          g.strokeStyle = col; g.lineWidth = w; g.beginPath();
          for (let i = 0; i <= 240; i++) {
            const u = i / 240, x = lerpX(u), y = 1072 + dy - curve(Math.max(0, (u - .35) / .65)) * 1250 * bend;
            i ? g.lineTo(x, y) : g.moveTo(x, y);
          }
          g.stroke();
        };
        const lerpX = u => x0 + (x1 - x0) * u;
        path(-23, 6, '#c9d6ea');
        path(0, 40, BLUE);
        g.restore();
      },
    };
  },
});
