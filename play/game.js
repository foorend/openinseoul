// 간판 불 지키기의 규칙. 가게 계산은 ../survive/engine.js를 그대로 쓰고,
// 여기서는 어떤 가게를 열고 어떻게 겨루는지만 정한다. 난수·AI 호출 없음.
import { CATS, DIMS, CRISES, areasFor, context, designs, evaluate, run, setup, stats, tweak, duel, hurt, reachable, layouts } from '../survive/engine.js';
import { ROLES } from '../src/game.js';
import SAVED from './layouts.js';

// 미리 만들어 둔 자동 배치를 엔진 캐시에 넣는다. 없는 열쇠는 엔진이 그 자리에서 만든다(처음 한 번 약 5초).
for (const [key, items] of SAVED) if (!layouts.has(key)) layouts.set(key, items.map(([kind, x, z, rotation], i) => ({ kind, x, z, rotation, id: i + 1 })));

export const SIZES = [8, 12, 18, 24, 30], STORES = 500, FIXES = 3;

// 업종 자료가 하나라도 있는 상권
export function spots() {
  const out = new Map();
  for (const cat of Object.keys(CATS)) for (const a of areasFor(cat)) {
    if (!out.has(a.id)) out.set(a.id, { id: a.id, name: a.name, district: a.district, cats: [] });
    out.get(a.id).cats.push(cat);
  }
  return [...out.values()];
}

// 한 자리에 가게 500곳을 연다: 자료가 있는 업종 × 평수 다섯 가지에서 돌아가며 뽑고, 한 곳마다 위기 20개를 따로 겪게 한다.
// 업종·평수 하나를 끝낼 때마다 진행 상황을 내놓는다(처음 한 번은 배치를 만드느라 느려서 화면이 멈추지 않게).
export function* opening(areaId, capital) {
  const spot = spots().find(s => s.id === areaId);
  if (!spot) throw Error('자료가 있는 동네를 골라 주세요.');
  const ctxs = spot.cats.flatMap(cat => SIZES.map(pyeong => context({ areaId, cat, pyeong, capital }))).filter(reachable);
  const pools = [];
  for (const [n, ctx] of ctxs.entries()) {
    const quota = Math.ceil(STORES / ctxs.length);
    pools.push({ ctx, quota, list: designs(ctx, quota) });
    yield { done: n + 1, of: ctxs.length, label: `${ctx.c.label} ${ctx.pyeong}평` };
  }
  // 예산 때문에 덜 나온 곳이 있으면, 꽉 채운 곳에서 더 받아 500곳을 맞춘다
  for (let need; (need = STORES - pools.reduce((n, p) => n + p.list.length, 0)) > 0;) {
    const full = pools.filter(p => p.list.length === p.quota);
    if (!full.length) break;
    for (const p of full) { p.quota += Math.ceil(need / full.length); p.list = designs(p.ctx, p.quota); }
  }
  const picked = [];
  for (let i = 0; picked.length < STORES && pools.some(p => i < p.list.length); i++)
    for (const p of pools) if (i < p.list.length && picked.length < STORES) picked.push({ ctx: p.ctx, ...evaluate(p.ctx, p.list[i]) });
  picked.sort((a, b) => b.score - a.score || b.cashAvg - a.cashAvg);
  return town(spot, capital, picked);
}
export function open(areaId, capital) { const it = opening(areaId, capital); let s; while (!(s = it.next()).done); return s.value; }

// 동네 한 곳의 결과. stores는 잘 버틴 순서, 불 켜짐 = 36개월 동안 현금이 바닥나지 않음(마지막 1년 적자인 곳 포함).
function town(spot, capital, stores) {
  const byCat = spot.cats.map(cat => ({ cat, label: CATS[cat].label, stores: 0, lit: 0 }));
  const out = CRISES.map((crisis, i) => ({ crisis, i, out: 0 }));
  let lit = 0, weak = 0;
  for (const s of stores) {
    const c = byCat.find(x => x.cat === s.ctx.cat); c.stores++;
    s.cells.forEach((r, i) => { if (r.status === 'dead') out[i].out++; else { lit++; c.lit++; if (r.status === 'weak') weak++; } });
  }
  return { spot, capital, stores, total: stores.length * CRISES.length, lit, weak, byCat, byCrisis: out.sort((a, b) => b.out - a.out) };
}

export const litCount = s => s.cells.filter(r => r.status !== 'dead').length;
export const staffText = d => { const t = d.staff.map((n, i) => n ? `${ROLES[i].name} ${n}명` : '').filter(Boolean).join(', '); return t ? `사장과 ${t}` : '사장 혼자'; };
export const verdict = r => r.status === 'alive' ? '36개월 뒤에도 불이 켜져 있음' : r.status === 'weak' ? '불은 켜져 있지만 마지막 1년은 적자' : `${r.bankruptAt}개월차에 불이 꺼짐`;
export function describe(ctx, d) {
  const name = i => DIMS[i].levels[d.lv[i]].name;
  return { title: `${ctx.c.label} ${ctx.pyeong}평`, seats: stats(d).seats, staff: staffText(d), choices: [name(3), `재료 ${name(4)}`, name(5), `마감 ${name(6)}`, `홍보 ${name(7)}`] };
}

// ── 버티기: 흔드는 쪽이 위기를 하나씩 겹치고, 고치는 쪽(플레이어)이 선택을 한 칸씩 바꾼다.
// 흔드는 쪽은 아직 안 쓴 위기 가운데 지금 가게에 가장 아픈 것을 고른다(엔진의 duel과 같은 기준).
export function shake(ctx, d, active) {
  return CRISES.filter(x => !active.includes(x.id)).map(x => ({ crisis: x, result: run(ctx, d, [...active, x.id]) })).sort((a, b) => hurt(a.result) - hurt(b.result))[0];
}
// 지금 가게에서 한 칸 옮길 수 있는 선택. 좌석은 더 놓아도 같은 배치가 되는 단계를 건너뛴다.
export function fixes(ctx, d) {
  return DIMS.map((dim, i) => {
    const levels = dim.levels.map((_, j) => j).filter(j => i > 0 || tweak(ctx, d, 0, j).lv[0] === j), at = levels.indexOf(d.lv[i]);
    const to = [levels[at - 1], levels[at + 1]].map(level => {
      if (level === undefined) return null;
      const design = tweak(ctx, d, i, level), s = setup(ctx, design);
      return { level, name: dim.levels[level].name + (i ? '' : ` ${stats(design).seats}석`), design, ok: s.feasible, why: s.overBudget ? '가진 돈과 대출 한도를 넘음' : s.problems[0] || '' };
    });
    return { i, key: dim.key, label: dim.label, now: dim.levels[d.lv[i]].name + (i ? '' : ` ${stats(d).seats}석`), to };
  });
}
export function newGame(ctx, design) {
  return { ctx, start: design, design, active: [], crisis: null, result: run(ctx, design), prev: null, fixesLeft: 0, log: [] };
}
export function attack(g) {
  const pick = shake(g.ctx, g.design, g.active);
  g.active.push(pick.crisis.id); g.crisis = pick.crisis; g.prev = g.result; g.result = pick.result; g.fixesLeft = FIXES;
  g.log.push({ crisis: pick.crisis, hit: pick.result.status === 'dead', changes: [] });
}
export function fix(g, dim, option) {
  if (!g.fixesLeft || !option?.ok) throw Error('지금은 고칠 수 없습니다.');
  g.log.at(-1).changes.push(`${dim.label}: ${dim.now} → ${option.name}`);
  g.design = option.design; g.prev = g.result; g.result = run(g.ctx, g.design, g.active); g.fixesLeft--;
}
export const dead = g => g.result.status === 'dead';
export const over = g => dead(g) ? g.fixesLeft === 0 : g.active.length === CRISES.length; // 못 살리고 기회를 다 썼거나, 20개를 다 버텼거나
export const withstood = g => g.active.length - (dead(g) ? 1 : 0);
// 같은 가게를 컴퓨터가 고쳤다면(매번 결과를 미리 보고 가장 나은 한 칸을 고르는 방식) 몇 개까지 버티는가
export const machine = (ctx, design) => duel(ctx, design).withstood;
