// 가게 안: 위에서 내려다본 매장에 가장 바쁜 시간의 손님과 직원을 그린다.
// 사람의 움직임은 엔진이 계산한 한 시간 주문 수·처리 수와 테이블 수를 눈으로 보여 주는 그림이고, 결과 계산에는 쓰이지 않는다.
import { walkGrid, footprint, DIMENSIONS } from '../src/space.js';
import { pathLength, pointOnPath } from '../src/service-view.js';

const STEP = 0.08, WALK = 1.3, SLOT = 0.5, QMAX = 7; // 1초 = 가게의 1분. 줄이 7명이면 새 손님은 돌아간다
const SHIRT = ['#d5b967', '#4b7e87', '#727c60', '#8a6fa8', '#c98a5a', '#6d7fa6'], LOST = '#c5583d';

// 캔버스의 width·height(픽셀 수)는 부르는 쪽이 정한다. 크기나 배치가 바뀌면 장면을 새로 짠다.
export function mountShop(canvas) {
  const c = canvas.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, scene = null, groups = [], acc = 0, svc = 0, tick = 0;

  function show(ctx, d, r) {
    const fresh = !scene || scene.layout !== d.layout || W !== canvas.width || H !== canvas.height; // 배치가 같으면 손님을 그대로 둔다
    if (fresh) {
      W = canvas.width; H = canvas.height;
      const room = d.room, S = Math.min((W - 24) / room.w, (H - 36) / room.d), out = { x: room.w / 2, z: room.d + 0.9 };
      const route = walkGrid(room, d.layout), counter = d.layout.find(i => i.kind === 'counter'), path = i => { const p = i && route.pathTo(i); return p && [out, ...p]; };
      const toCounter = path(counter);
      scene = { room, layout: d.layout, S, ox: Math.round((W - room.w * S) / 2), oy: 9, toCounter, len: toCounter ? pathLength(toCounter) : 0,
        tables: d.layout.filter(i => i.kind === 'table').map(t => ({ t, path: path(t), busy: false })).filter(x => x.path), posts: posts(room, d.layout) };
      groups = []; acc = 0.9; svc = 0;
    }
    Object.assign(scene, { kind: ctx.c, peak: r.peak, closed: r.status === 'dead' });
    if (scene.closed) groups = [];
    else if (fresh || calm) for (let i = 0; i < 500; i++) step(); // 빈 가게에서 시작하지 않게 40분쯤 미리 돌려 둔다
    draw();
  }

  // 직원이 서는 자리: 주문 카운터, 커피 작업대 앞, 오븐·조리대 앞 순서
  function posts(room, layout) {
    const front = i => { const dim = DIMENSIONS[i.kind], off = dim.d / 2 + dim.work / 2; return i.rotation === 90 ? { x: i.x + off, z: i.z } : { x: i.x, z: i.z + off }; };
    const of = kind => layout.filter(i => i.kind === kind), [c1, c2] = of('counter'), [m1, m2] = of('machine');
    const list = [c1 && { x: c1.x, z: c1.z - 0.05 }, m1 && front(m1), ...[...of('oven'), ...of('stove')].map(front), m2 && front(m2), c2 && { x: c2.x, z: c2.z - 0.05 }].filter(Boolean);
    while (list.length < 6) list.push({ x: room.w / 2 + (list.length % 2 ? 0.5 : -0.5), z: 1.1 });
    return list;
  }

  // 주문을 마친 손님의 길: 카운터에서 갈림길까지 되돌아가 테이블로
  const via = (from, to) => { let j = 0; while (j < from.length - 1 && j < to.length - 1 && from[j + 1].x === to[j + 1].x && from[j + 1].z === to[j + 1].z) j++; return [...from.slice(j).reverse(), ...to.slice(j + 1)]; };
  const go = (g, path, more) => Object.assign(g, { mode: 'walk', path, len: pathLength(path), at: 0, table: null, cup: false }, more);

  function step() {
    const s = scene; tick++;
    if (s.closed || !s.toCounter || !s.peak.can) return;
    const queue = groups.filter(g => g.mode === 'in');
    for (acc += s.peak.come / 60 * STEP; acc >= 1; acc -= 0.7 + Math.random() * 0.6) {
      const g = { mode: queue.length >= QMAX ? 'balk' : 'in', path: s.toCounter, len: s.len, at: 0, col: SHIRT[Math.random() * SHIRT.length | 0], pair: Math.random() < s.kind.party - 1 };
      groups.push(g); if (g.mode === 'in') queue.push(g); else g.col = LOST;
    }
    queue.forEach((g, k) => { g.at = Math.min(Math.max(0.3, s.len - k * SLOT), g.at + WALK * STEP); });
    svc = Math.min(1.5, svc + s.peak.can / 60 * STEP);
    const head = queue[0];
    if (head && head.at >= s.len - 0.05 && svc >= 1) {
      const sit = Math.random() < s.kind.dine, table = sit && s.tables.find(t => !t.busy);
      if (table) { svc--; table.busy = true; go(head, via(s.toCounter, table.path), { table }); }
      else if (!sit || Math.random() < s.kind.convert) { svc--; go(head, [...s.toCounter].reverse(), { cup: true }); } // 자리가 없으면 일부만 포장으로
      else go(head, [...s.toCounter].reverse(), { col: LOST });
    }
    for (const g of groups) {
      if (g.mode === 'balk') { g.at += WALK * STEP * (g.back ? -1 : 1); if (g.at > 1.6) g.back = true; g.gone = g.back && g.at <= 0; }
      else if (g.mode === 'walk' && (g.at += WALK * STEP) >= g.len) { if (g.table) { g.mode = 'sit'; g.until = tick + s.kind.stay * 60 / STEP; } else g.gone = true; }
      else if (g.mode === 'sit' && tick >= g.until) { const t = g.table; t.busy = false; go(g, [...t.path].reverse()); }
    }
    groups = groups.filter(g => !g.gone);
  }

  function draw() {
    const s = scene, px = x => Math.round(s.ox + x * s.S), pz = z => Math.round(s.oy + z * s.S), m = v => Math.max(1, Math.round(v * s.S));
    const box = (x, z, w, d, color) => { c.fillStyle = color; c.fillRect(px(x - w / 2), pz(z - d / 2), m(w), m(d)); };
    const x0 = px(0), z0 = pz(0), rw = m(s.room.w), rd = m(s.room.d), door = m(1.3), dx = px(s.room.w / 2) - (door >> 1);
    c.fillStyle = '#c9ccbd'; c.fillRect(0, 0, W, H); // 골목 바닥
    c.fillStyle = '#bcc0b0'; for (let x = 6; x < W; x += 14) c.fillRect(x, z0 + rd + 4, 1, H);
    for (const [x, w, awning] of [[0, x0 - 5, '#8f5f49'], [x0 + rw + 5, W - x0 - rw - 5, '#4d7280']]) if (w > 6) { // 양옆 가게의 지붕과 차양
      c.fillStyle = '#4f5d56'; c.fillRect(x, z0 - 4, w, rd + 7);
      c.fillStyle = '#5b6a62'; c.fillRect(x + (x ? 2 : 0), z0 - 2, w - 2, rd);
      c.fillStyle = awning; c.fillRect(x, z0 + rd, w, 3);
    }
    c.fillStyle = '#3d4f47'; c.fillRect(x0 - 3, z0 - 4, rw + 6, rd + 7); // 벽
    c.fillStyle = '#ecd2a4'; c.fillRect(x0, z0, rw, rd); // 마루
    c.fillStyle = '#e0c391'; for (let y = z0 + 5; y < z0 + rd; y += 6) c.fillRect(x0, y, rw, 1);
    c.fillStyle = '#ecd2a4'; c.fillRect(dx, z0 + rd, door, 3); // 문
    c.fillStyle = '#9a7650'; c.fillRect(dx + 2, z0 + rd + 4, door - 4, 3); // 발판
    for (const it of [...s.layout].sort((a, b) => a.z - b.z)) {
      const b = footprint(it), X = px(b.x), Z = pz(b.z), w = m(b.w), d = m(b.d), fill = (color, x = X, z = Z, ww = w, dd = d) => { c.fillStyle = color; c.fillRect(x, z, ww, dd); };
      if (it.kind === 'table') {
        for (const side of [-0.6, 0.6]) it.rotation === 90 ? box(it.x + side, it.z, 0.3, 0.42, '#7b5236') : box(it.x, it.z + side, 0.42, 0.3, '#7b5236');
        fill('#b5763c'); fill('#d39a5c', X + 1, Z + 1, w - 2, d - 2);
      } else if (it.kind === 'counter') { fill('#2f6257'); fill('#4a8676', X, Z, w, 1); fill('#efe7c8', X + (w >> 1) - 2, Z + (d >> 1) - 1, 4, 3); }
      else if (it.kind === 'machine') { fill('#b9c9c1'); fill('#4d5f63', X + 2, Z + 1, w - 4, Math.max(2, d >> 1)); fill('#e9d28a', X + 4, Z + 2, 2, 1); fill('#e9d28a', X + w - 6, Z + 2, 2, 1); }
      else if (it.kind === 'plant') { box(it.x, it.z, 0.3, 0.3, '#a5653d'); box(it.x, it.z, 0.5, 0.22, '#4c8a57'); box(it.x, it.z, 0.22, 0.5, '#4c8a57'); box(it.x, it.z, 0.14, 0.14, '#7ab07c'); }
      else if (it.kind === 'oven') { fill('#b79d80'); fill('#6a5644', X + 2, Z + 2, w - 4, d - 4); fill('#f0b45a', X + 4, Z + 4, w - 8, 2); }
      else { fill('#93a7a6'); for (const k of [0.25, 0.75]) fill('#39474a', X + Math.round(w * k) - 2, Z + (d >> 1) - 2, 4, 4); }
    }
    const p = Math.max(3, Math.round(0.44 * s.S)), h = Math.max(2, Math.round(p * 0.5)), people = [];
    const person = (x, z, shirt, hair, hop, cup) => people.push({ x, z, shirt, hair, hop, cup });
    if (!s.closed && s.peak.can) s.posts.slice(0, s.peak.crew || 1).forEach((q, i) => person(q.x, q.z, '#f4efe0', '#1f5c4d', (tick >> 3) + i & 1 ? 0 : -1));
    for (const g of groups) {
      if (g.mode === 'sit') { const t = g.table.t, at = side => t.rotation === 90 ? [t.x + side, t.z] : [t.x, t.z + side]; person(...at(-0.6), g.col, '#2e2622', 0); if (g.pair) person(...at(0.6), g.col, '#5a4636', 0); continue; }
      const q = pointOnPath(g.path, Math.max(0, g.at)), still = g.mode === 'in' && g.at >= Math.max(0.3, s.len - groups.filter(x => x.mode === 'in').indexOf(g) * SLOT) - 0.01;
      person(q.x, q.z, g.col, '#2e2622', still ? 0 : (tick >> 1 & 1) ? -1 : 0, g.cup);
      if (g.pair && g.mode === 'walk' && g.at > 0.5) { const r = pointOnPath(g.path, g.at - 0.5); person(r.x, r.z, g.col, '#5a4636', (tick >> 1 & 1) ? 0 : -1); }
    }
    for (const q of people.sort((a, b) => a.z - b.z)) {
      const X = px(q.x) - (p >> 1), Z = pz(q.z) - (p >> 1) + q.hop;
      c.fillStyle = 'rgba(40,30,20,.22)'; c.fillRect(X, pz(q.z) + (p >> 1), p, 1);
      c.fillStyle = q.shirt; c.fillRect(X, Z, p, p);
      c.fillStyle = q.hair; c.fillRect(X + (p - h >> 1), Z + (p - h >> 1), h, h);
      if (q.cup) { c.fillStyle = '#fffdf2'; c.fillRect(X + p, Z + 1, 2, 2); }
    }
    if (s.closed) { c.fillStyle = 'rgba(18,28,38,.74)'; c.fillRect(0, 0, W, H); } // 불 꺼진 가게
  }

  // ponytail: 타이머로 그린다(숨은 탭에서 멈추는 requestAnimationFrame과 달리 미리보기 창에서도 돈다). 움직임을 줄인 설정에서는 멈춘 그림만 보여 준다.
  const timer = setInterval(() => { if (scene && !calm && !document.hidden && canvas.offsetParent) { step(); draw(); } }, STEP * 1000);
  return { show, stop: () => clearInterval(timer) };
}
