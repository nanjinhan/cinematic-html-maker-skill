// 01 — The deliberately boring template. Beat 3 bends its own chart until it escapes the slide.
// Pure 2D: everything is drawn in draw(); no shader work, no grade.
CD.scene({
  id: 'cover',
  title: '지루한 표지',
  enterWith: 'fade',
  bg: '#ffffff',
  hud: { color: '#8c8c8c', font: 'boring', alpha: 1, weight: 400 },
  beats: [
    { dur: .5, hold: 3, page: '1' },
    { dur: 1, hold: 4, page: '2' },
    { dur: 6.5, hold: 2, page: '4' },
  ],
  notes: [
    '(일부러 밋밋하게.) 안녕하세요. 오늘은 복리에 대해 말씀드리겠습니다.',
    '목차입니다. 복리란 무엇인가, 장점과 한계, 실천 방법, 그리고 질문.\n(천천히 읽다가 다음을 누르고 말을 멈추세요.)',
    '(그래프가 휘어지는 동안 기다리세요.)\n이 선은 직선이 아닙니다. 매일 1%씩 1년이면, 1.01의 365제곱, 약 37.8배입니다.',
  ],
  create(cd) {
    const { ease, lerp, clamp } = cd;
    const INK = '#1e1e1e', GRAY = '#7f7f7f', BLUE = '#3f6fb5', GRID = '#e3e3e3';
    const agenda = ['복리란 무엇인가', '장점과 한계', '실천 방법', '질문'];
    const growth = u => (Math.pow(1.01, 365 * u) - 1) / (Math.pow(1.01, 365) - 1); // normalised 1.01^x

    function footer(g) {
      g.fillStyle = '#c9d6ea'; g.fillRect(-400, 1046, 2720, 6);
      g.fillStyle = BLUE; g.fillRect(-400, 1052, 2720, 40);
    }

    // a stock office line chart; bend 0→1 turns the line exponential, lift > 0 lets it leave the box
    function chart(g, box, bend, lift, axisAlpha, title) {
      const { x, y, w, h } = box;
      g.save();
      g.globalAlpha = axisAlpha;
      g.strokeStyle = GRID; g.lineWidth = 1.5;
      for (let i = 1; i <= 5; i++) { const yy = y + h - h * i / 5; g.beginPath(); g.moveTo(x, yy); g.lineTo(x + w, yy); g.stroke(); }
      g.strokeStyle = '#bdbdbd'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + h); g.lineTo(x + w, y + h); g.stroke();
      g.fillStyle = GRAY; g.textAlign = 'right'; g.textBaseline = 'middle';
      g.font = cd.text.css({ font: 'boring', size: 20 });
      for (let i = 0; i <= 5; i++) g.fillText(String(i * 20), x - 14, y + h - h * i / 5);
      g.textAlign = 'center'; g.textBaseline = 'top';
      ['1일', '90일', '180일', '270일', '365일'].forEach((t, i) => g.fillText(t, x + w * i / 4, y + h + 14));
      g.font = cd.text.css({ font: 'boring', size: 26 });
      g.fillStyle = '#404040'; g.textBaseline = 'bottom';
      g.fillText(title, x + w / 2, y - 22);
      g.restore();
      // the line
      g.save();
      g.strokeStyle = BLUE; g.lineWidth = lerp(3.5, 7, bend); g.lineJoin = 'round'; g.lineCap = 'round';
      g.beginPath();
      const top = h * (1 + lift * 2.4);
      for (let i = 0; i <= 160; i++) {
        const u = i / 160, v = lerp(.08 + u * .7, growth(u), bend);
        const px = x + u * w, py = y + h - v * top;
        i ? g.lineTo(px, py) : g.moveTo(px, py);
      }
      g.stroke();
      g.restore();
    }

    return {
      draw(g, s) {
        cd.fill(g, '#ffffff');
        const t1 = s.p[0], t2 = s.p[1];
        const b3 = s.beat >= 2 || s.p[2] > 0;
        // beat 1: title slide
        if (s.beat === 0 || (s.beat === 1 && t2 < 1)) {
          const a = s.beat === 0 ? 1 : 1 - ease.out2(t2);
          cd.text.draw(g, '복리의 이해', { x: 960, y: 470, size: 92, font: 'boring', color: INK, align: 'center', valign: 'middle', alpha: a * t1, fx: 'fade' });
          cd.text.draw(g, '개요', { x: 960, y: 590, size: 44, font: 'boring', color: GRAY, align: 'center', valign: 'middle', alpha: a * t1, fx: 'fade' });
        }
        // beat 2 + 3: agenda and chart
        if (s.beat >= 1) {
          const fadeOut = 1 - s.k(2, 0, 1.1, 'io2');
          const slide = s.k(2, 0, 1.1, 'in2') * -60;
          const a2 = ease.out2(t2) * fadeOut;
          cd.text.draw(g, '목차', { x: 130 + slide, y: 150, size: 76, font: 'boring', color: INK, valign: 'middle', alpha: a2, fx: 'fade' });
          agenda.forEach((item, i) => {
            cd.text.draw(g, '•   ' + item, { x: 150 + slide, y: 330 + i * 104, size: 44, font: 'boring', color: '#262626', valign: 'middle', alpha: a2, fx: 'fade' });
          });
          const m = s.k(2, .6, 3.2, 'io3');            // chart moves to centre stage
          const box = { x: lerp(1040, 260, m), y: lerp(300, 170, m), w: lerp(700, 1400, m), h: lerp(420, 640, m) };
          const bend = s.k(2, 1.4, 4.4, 'io3');
          const lift = s.k(2, 4.0, 6.5, 'in3');
          chart(g, box, bend, lift, ease.out2(t2) * (1 - s.k(2, 3.6, 5.2) * .85), bend > .5 ? '1.01ˣ (실제)' : '성장 (예상)');
          if (b3) {
            const ex = box.x + box.w, ey = box.y + box.h - box.h * (1 + lift * 2.4);
            cd.text.draw(g, '37.8배', { x: ex - 16, y: Math.max(ey + 20, 120), size: 40, font: 'boring', color: BLUE, align: 'right',
              alpha: s.k(2, 3.4, 4.2) * (1 - lift), fx: 'fade', bleed: true });
            cd.text.draw(g, '이 선은 직선이 아닙니다.', { x: 960, y: 930, size: 56, font: 'boring', color: INK, align: 'center', valign: 'middle',
              reveal: s.k(2, 4.4, 5.6, 'linear'), fx: 'type' });
          }
        }
        footer(g);
      },
    };
  },
});
