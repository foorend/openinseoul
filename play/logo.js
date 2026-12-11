// OPEN IN SEOUL 로고. 푸렌드 로고(검은 타원 위의 흰 튜브 글자)와 한 벌이 되게 만들었다.
// 글꼴을 쓰지 않고 굵은 선으로만 글자를 그려서, 화면(SVG)·공유 카드(캔버스)·앱 아이콘(app/icon.mjs)이 같은 모양을 쓴다.
const ell = (cx, cy, rx, ry, a0, a1, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
// 글자 하나: [폭, 선 여러 개]. 높이는 1이고 y는 아래로 자란다.
const GLYPH = {
  O: [0.66, [ell(0.33, 0.5, 0.33, 0.5, 0, 360, 24)]],
  P: [0.52, [[[0, 1], [0, 0], ...ell(0.26, 0.28, 0.26, 0.28, -90, 90, 10), [0, 0.56]]]],
  E: [0.48, [[[0.48, 0], [0, 0], [0, 1], [0.48, 1]], [[0, 0.5], [0.4, 0.5]]]],
  N: [0.6, [[[0, 1], [0, 0], [0.6, 1], [0.6, 0]]]],
  I: [0, [[[0, 0], [0, 1]]]],
  S: [0.54, [[...ell(0.27, 0.25, 0.27, 0.25, -25, -270, 12), ...ell(0.27, 0.75, 0.27, 0.25, -90, 155, 12).slice(1)]]],
  U: [0.6, [[[0, 0], ...ell(0.3, 0.7, 0.3, 0.3, 180, 0, 12), [0.6, 0]]]],
  L: [0.44, [[[0, 0], [0, 1], [0.44, 1]]]],
  ' ': [0.26, []],
};
export const THICK = 0.25, GAP = 0.36, LEAD = 1.46, LEAN = -0.14; // 선 굵기, 글자 사이, 줄 사이, 기울기(푸렌드 글자처럼 살짝 눕힌다)

// 글을 선 묶음으로 바꾼다. 줄마다 가운데로 맞추고, 전체 폭 w와 높이 h를 함께 돌려준다.
export function strokes(lines = ['OPEN IN', 'SEOUL']) {
  const rows = lines.map(text => { let x = 0; const paths = []; for (const ch of text) { const [w, ps] = GLYPH[ch]; for (const p of ps) paths.push(p.map(([px, py]) => [x + px, py])); x += w + GAP; } return { w: x - GAP, paths }; });
  const w = Math.max(...rows.map(r => r.w)), h = 1 + (rows.length - 1) * LEAD;
  return { w, h, paths: rows.flatMap((r, i) => r.paths.map(p => p.map(([x, y]) => [x + (w - r.w) / 2 + (y - 0.5) * LEAN, y + i * LEAD]))) }; // 줄마다 제 가운데를 축으로 눕힌다
}

const S = strokes(), PADX = 1.25, PADY = 0.95, W = S.w + PADX * 2, H = S.h + PADY * 2; // 타원은 글자 둘레에 여백을 둔다
export const RATIO = W / H;
const d = p => 'M' + p.map(([x, y]) => `${(x + PADX).toFixed(3)} ${(y + PADY).toFixed(3)}`).join('L');
// 화면에 넣는 SVG. 글자는 세 겹으로 그려 튜브처럼 보이게 한다(아래 그늘, 몸통, 위쪽 빛).
export function logoSVG(title = 'OPEN IN SEOUL') {
  const all = S.paths.map(d).join(''), line = (color, width, dx = 0, dy = 0) => `<path d="${all}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" transform="translate(${dx} ${dy})"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W.toFixed(3)} ${H.toFixed(3)}" role="img" aria-label="${title}"><defs><radialGradient id="ois-oval" cx="35%" cy="22%" r="85%"><stop offset="0" stop-color="#34342f"/><stop offset=".55" stop-color="#0d0d0c"/><stop offset="1" stop-color="#000"/></radialGradient></defs>`
    + `<ellipse cx="${W / 2}" cy="${H / 2}" rx="${W / 2}" ry="${H / 2}" fill="url(#ois-oval)"/><ellipse cx="${W / 2}" cy="${H / 2}" rx="${W / 2 - 0.09}" ry="${H / 2 - 0.09}" fill="none" stroke="#ffffff" stroke-opacity=".16" stroke-width=".035"/>`
    + line('#8f8d85', THICK, 0.025, 0.045) + line('#f1f0ea', THICK) + line('#ffffff', THICK * 0.42, -0.02, -0.035) + '</svg>';
}
// 캔버스에 그린다(공유 카드). x, y는 왼쪽 위, w는 타원의 폭.
export function drawLogo(c, x, y, w) {
  const k = w / W;
  c.save(); c.translate(x, y); c.scale(k, k);
  c.fillStyle = '#0b0b0b'; c.beginPath(); c.ellipse(W / 2, H / 2, W / 2, H / 2, 0, 0, Math.PI * 2); c.fill();
  c.lineCap = c.lineJoin = 'round';
  for (const [color, width, dx, dy] of [['#8f8d85', THICK, 0.025, 0.045], ['#f1f0ea', THICK, 0, 0], ['#ffffff', THICK * 0.42, -0.02, -0.035]]) {
    c.strokeStyle = color; c.lineWidth = width; c.beginPath();
    for (const p of S.paths) p.forEach(([px, py], i) => c[i ? 'lineTo' : 'moveTo'](px + PADX + dx, py + PADY + dy));
    c.stroke();
  }
  c.restore();
}
