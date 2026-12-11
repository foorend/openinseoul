// 36개월 버티기 시험: 설계안 500개 × 위기 20개 = 10,000번의 가상 개업.
// 계산은 전부 아래의 정해진 식이다(난수·AI 호출 없음). 상권 매출·객단가·시간대·임차료는
// 서울시 공공데이터(2026년 2분기)이고, 나머지 계수는 게임 가정이다. 성공 확률이 아니다.
import DATA from '../data/market-map.js';
import { PUBLIC_DISTRICTS } from '../src/public-data.js';
import { ECON } from '../src/econ-data.js';
import { leaseFor } from '../src/market.js';
import { WAGE, ITEMS, MENUS, ROLES } from '../src/game.js';
import { roomSpec, footprint, gap, overlap, inside, inspectSpace } from '../src/space.js';

export const MONTHS = 36;
export const DESIGN_COUNT = 500;
const BAND_HOURS = [6, 5, 3, 3, 4, 3]; // 00-06, 06-11, 11-14, 14-17, 17-21, 21-24
const MAN = 10000;
const PEAK = 1.5;

// stage: 캠페인 단계(쓸 수 있는 집기·메뉴·역할). gear·role: 그 업종에 꼭 있어야 하는 집기와 직원.
// equip: 캠페인 집기 값에 들어 있지 않은 주방·설비(게임 가정).
export const CATS = {
  coffee: { label: '커피 전문점', unit: '잔', stage: 0, gear: 'machine', role: null, rate: 32, dine: 0.5, stay: 0.9, party: 1.6, convert: 0.6, equip: 1580 * MAN },
  bakery: { label: '베이커리 카페', unit: '건', stage: 1, gear: 'oven', role: 2, roleHours: 4, rate: 38, dine: 0.4, stay: 0.8, party: 1.6, convert: 0.7, equip: 2760 * MAN },
  restaurant: { label: '한식 음식점', unit: '팀', stage: 2, gear: 'stove', role: 3, roleHours: 8, rate: 16, dine: 0.92, stay: 0.75, party: 2.2, convert: 0.1, equip: 2120 * MAN },
};
export const SIGHT = { unknown: 1, visible: 1.05, hidden: 0.8 }; // 캠페인의 '가게 앞 가시성' 가설과 같은 값

// 설계안을 만드는 8가지 선택. levels 순서가 곧 '한 칸 올리기/내리기'다.
// 좌석·주문 제조 자리·인테리어는 캠페인과 같은 집기(2인 테이블, 카운터, 작업대, 화분)를 실제 치수로 놓는다.
export const DIMS = [
  { key: 'seats', label: '좌석 배치', levels: [{ name: '포장 위주', v: 0.5, gap: 1.2 }, { name: '보통', v: 1, gap: 0.9 }, { name: '많이', v: 1.5, gap: 0.9 }, { name: '빽빽하게', v: 2, gap: 0.65 }] },
  { key: 'work', label: '주문·제조 자리', levels: [{ name: '카운터 1 · 작업대 1', add: [] }, { name: '카운터 1 · 작업대 2', add: ['machine'] }, { name: '카운터 2 · 작업대 2', add: ['machine', 'counter'] }] },
  { key: 'staff', label: '직원', levels: [{ name: '사장 혼자', v: [0, 0], h: [6, 6] }, { name: '바리스타 1명', v: [1, 0], h: [6, 6] }, { name: '바리스타·홀 담당 1명씩', v: [1, 1], h: [8, 6] }] },
  { key: 'price', label: '가격', levels: [{ name: '10% 싸게', v: -0.1 }, { name: '기준 가격', v: 0 }, { name: '10% 비싸게', v: 0.1 }, { name: '20% 비싸게', v: 0.2 }] },
  { key: 'grade', label: '재료', levels: [{ name: '가성비', k: 0.82, pull: 0.88 }, { name: '표준', k: 1, pull: 1 }, { name: '고급', k: 1.2, pull: 1.15 }] },
  { key: 'hours', label: '영업시간', levels: [{ name: '낮 9시간', v: 9, open: [0, 0.7, 1, 1, 0, 0] }, { name: '종일 12시간', v: 12, open: [0, 0.5, 1, 1, 1, 0] }, { name: '밤까지 15시간', v: 15, open: [0, 0.7, 1, 1, 1, 0.7] }] },
  { key: 'interior', label: '인테리어 마감', levels: [{ name: '평당 120만', v: 120 * MAN, pull: 0.9, plants: 0 }, { name: '평당 200만', v: 200 * MAN, pull: 0.98, plants: 2 }, { name: '평당 300만', v: 300 * MAN, pull: 1.11, plants: 4 }] },
  { key: 'marketing', label: '월 홍보비', levels: [{ name: '없음', v: 0, pull: 1 }, { name: '30만', v: 30 * MAN, pull: 1.1 }, { name: '60만', v: 60 * MAN, pull: 1.18 }] },
];
const COMBOS = DIMS.reduce((n, d) => n * d.levels.length, 1); // 11,664
const lv = (d, i) => DIMS[i].levels[d.lv[i]];
const onMenus = d => d.menus.map((m, i) => m.enabled ? i : -1).filter(i => i >= 0);
export const priceRatio = d => { const on = onMenus(d); return on.length ? on.reduce((n, i) => n + d.menus[i].price / MENUS[i].price, 0) / on.length : 1; };
const hired = d => d.staff.reduce((a, b) => a + b, 0);

// 위기 20개. at(m, cal, design)은 그 달에 바뀌는 값만 돌려준다. m=개업 후 개월, cal=달력 월(3월 개업 가정).
const between = (m, a, b) => m >= a && m <= b;
export const CRISES = [
  { id: 'rain', name: '긴 장마·폭우', text: '7·8월 손님 22% 감소', at: (m, cal) => (cal === 7 || cal === 8) && { demand: 0.78 } },
  { id: 'heat', name: '폭염', text: '7·8월 손님 8% 감소, 공과금 30% 증가', at: (m, cal) => (cal === 7 || cal === 8) && { demand: 0.92, util: 1.3 } },
  { id: 'cold', name: '한파·폭설', text: '1·2월 손님 15% 감소', at: (m, cal) => (cal === 1 || cal === 2) && { demand: 0.85 } },
  { id: 'bean', name: '주재료값 급등', text: '7~18개월차 재료비 30% 증가', at: m => between(m, 7, 18) && { cogs: 1.3 } },
  { id: 'pack', name: '부재료·포장재 인상', text: '4개월차부터 재료비 8% 증가', at: m => m >= 4 && { cogs: 1.08 } },
  { id: 'lease', name: '재계약 임차료 인상', text: '25개월차부터 임차료 5%, 공과금 10% 증가', at: m => m >= 25 && { rent: 1.05, util: 1.1 } },
  { id: 'wage', name: '인건비 상승', text: '13개월차 4%, 25개월차 8% 증가', at: m => m >= 25 ? { wage: 1.08 } : m >= 13 && { wage: 1.04 } },
  { id: 'quit', name: '직원 갑작스러운 퇴사', text: '10~11개월차 처리량 35% 감소, 채용비 80만 원', at: (m, cal, d) => between(m, 10, 11) && { cap: hired(d) ? 0.65 : 0.85, cost: m === 10 && hired(d) ? 80 * MAN : 0 } },
  { id: 'rival', name: '옆 건물 경쟁점 입점', text: '8개월차부터 손님 18% 감소, 반년 뒤 9% 감소로 회복', at: m => m >= 14 ? { demand: 0.91 } : m >= 8 && { demand: 0.82 } },
  { id: 'lowprice', name: '저가 프랜차이즈 입점', text: '12개월차부터 손님 10% 감소, 비싼 가게일수록 더 감소', at: (m, cal, d) => m >= 12 && { demand: 0.9 - 0.4 * Math.max(0, priceRatio(d) - 0.9) } },
  { id: 'decline', name: '상권 유동 감소', text: '7개월차부터 매달 1%씩, 최대 24% 감소', at: m => m >= 7 && { demand: 1 - Math.min(0.24, 0.01 * (m - 6)) } },
  { id: 'fade', name: '오픈 효과 소멸', text: '4~9개월차 손님 15% 감소', at: m => between(m, 4, 9) && { demand: 0.85 } },
  { id: 'broken', name: '핵심 설비 고장', text: '14개월차 수리비 300만 원, 5일 휴업', at: m => m === 14 && { cost: 300 * MAN, demand: 25 / 30 } },
  { id: 'review', name: '별점 하락', text: '9~12개월차 손님 15% 감소', at: m => between(m, 9, 12) && { demand: 0.85 } },
  { id: 'fee', name: '결제·배달 수수료 인상', text: '매출의 1.5%p 추가 부담', at: () => ({ fee: 0.015 }) },
  { id: 'rate', name: '금리 인상', text: '대출 금리 2%p 상승', at: () => ({ rate: 0.02 }) },
  { id: 'road', name: '가게 앞 도로 공사', text: '15~18개월차 손님 30% 감소', at: m => between(m, 15, 18) && { demand: 0.7 } },
  { id: 'distance', name: '감염병 거리두기', text: '20~22개월차 좌석 절반, 손님 30% 감소', at: m => between(m, 20, 22) && { demand: 0.7, seat: 0.5 } },
  { id: 'energy', name: '전기·가스 요금 인상', text: '10개월차부터 공과금 25% 증가', at: m => m >= 10 && { util: 1.25 } },
  { id: 'sick', name: '사장 병가', text: '16~17개월차 사장 자리를 시급 인력으로 대체', at: m => between(m, 16, 17) && { ownerOut: 1 } },
];

export const areasFor = cat => DATA.areas.filter(a => { const m = a.metrics[cat]; return m && m.monthlySales >= 100 * MAN && m.stores >= 3 && m.ticket && m.bands; });

export function context({ areaId, cat = 'coffee', pyeong = 12, shape = 'wide', floor = 'first', sight = 'unknown', capital = 7000 * MAN, extra = 0, rentFree = 0 }) { // extra: 권리금 같은 추가 개업 비용, rentFree: 임대료 면제 개월(play/levels.js의 출점 손익 레벨이 쓴다)
  const area = DATA.areas.find(a => a.id === areaId), m = area?.metrics[cat];
  if (!m || !CATS[cat] || !SIGHT[sight] || !(capital >= 0)) throw Error('상권·업종·면적·자기자본을 확인하세요.');
  const bandSum = m.bands.reduce((a, b) => a + b, 0);
  return {
    area, cat, c: CATS[cat], pyeong, floor, sight, capital, extra, rentFree, room: roomSpec(pyeong, shape),
    rent: leaseFor(area.district, pyeong, floor),
    baseTxn: m.monthlySales / m.ticket, ticket: m.ticket, share: m.bands.map(b => b / bandSum),
    baseRate: ECON.baseRate.value / 100, loanCap: capital, survival3y: PUBLIC_DISTRICTS[area.district].area.survival3y,
  };
}

// ── 배치: 캠페인의 공간 규칙(주통로 120cm, 의자 뒤 90cm, 접근 경로)을 그대로 쓴다.
const tidy = n => Math.round(n * 10) / 10;
// 뒤쪽 벽부터 한 번 훑으며 들어가는 자리에 차례로 놓는다. top은 사용 영역의 위쪽 끝이다.
function fill(room, placed, kind, count, { gapT = 0.9, rots = [0], side = 'both', from = 0 } = {}) {
  const out = [], boxes = placed.map(p => [footprint(p, true), p.kind]), aisle = { x: room.w / 2 - 0.6, z: 1.6, w: 1.2, d: room.d - 1.6 };
  for (let top = from; count > 0 && top < room.d; top = tidy(top + 0.1)) for (let k = 0; k * (side === 'both' ? 0.05 : 0.1) <= room.w; k++) {
    const x = side === 'left' ? k * 0.1 : side === 'right' ? room.w - k * 0.1 : k % 2 ? room.w - (k >> 1) * 0.1 : (k >> 1) * 0.1;
    for (const rotation of rots) {
      const at0 = footprint({ kind, x, z: 0, rotation }, true), it = { kind, x: tidy(x), z: tidy(top - at0.z), rotation }, o = footprint(it, true);
      if (!inside(o, room) || !inside(footprint(it), room) || overlap(o, aisle)) continue;
      if (boxes.some(([b, bk]) => overlap(o, b) || kind === 'table' && bk === 'table' && gap(o, b) < gapT - 1e-6)) continue;
      out.push(it); boxes.push([o, kind]); if (out.length === count) return out; break;
    }
  }
  return out;
}
export const freeSpot = (room, layout, kind) => fill(room, layout, kind, 1, { rots: [90, 0], from: kind === 'table' ? 1.6 : 0 })[0] || null;
// 겹침·막힌 통로·닿을 수 없는 자리가 남으면 문제 집기에 가장 가까운 테이블·화분부터 뺀다.
function clean(room, layout) {
  layout.forEach((it, i) => it.id = i + 1);
  for (;;) {
    const bad = inspectSpace(room, layout).errors.flatMap(e => e.ids).map(id => footprint(layout.find(i => i.id === id), true));
    const near = i => Math.min(...bad.map(b => gap(b, footprint(i, true))));
    const out = bad.length && layout.filter(i => i.kind === 'table' || i.kind === 'plant').sort((a, b) => near(a) - near(b) || b.id - a.id)[0];
    if (!out) return layout; layout = layout.filter(i => i !== out);
  }
}
// 의자 방향 네 가지로 놓아 보고, 규칙을 지킨 뒤 테이블이 가장 많이 남는 쪽을 고른다.
const packTables = (room, work, count, gapT) => [[90], [0], [0, 90], [90, 0]].map(rots => clean(room, [...work, ...fill(room, work, 'table', count, { gapT, rots, from: 1.6 })]).filter(i => i.kind === 'table')).sort((a, b) => b.length - a.length)[0];

export const layouts = new Map(); // 내보내는 까닭: 미리 만들어 둔 배치를 넣어 첫 계산을 줄인다(play/layouts.js)
function autoLayout(ctx, d) { // 같은 선택이면 같은 배치
  const key = [ctx.room.pyeong, ctx.room.shape, ctx.cat, d[0], d[1], d[6]].join();
  if (layouts.has(key)) return layouts.get(key);
  const { room, c } = ctx, seat = DIMS[0].levels[d[0]], want = Math.round(ctx.pyeong * seat.v / 2), work = [];
  const put = (kind, side) => work.push(...fill(room, work, kind, 1, { side }));
  put('machine', 'left'); put('counter', 'right'); if (c.gear !== 'machine') put(c.gear, 'left');
  for (const kind of DIMS[1].levels[d[1]].add) put(kind, kind === 'counter' ? 'right' : 'left');
  let tables = packTables(room, work, want, Math.max(seat.gap, 0.9));
  if (seat.gap < 0.9) { const tight = packTables(room, work, want, seat.gap); if (tight.length > tables.length) tables = tight; } // 붙여도 더 안 들어가면 붙이지 않는다
  let layout = [...work, ...tables]; layout.push(...fill(room, layout, 'plant', DIMS[6].levels[d[6]].plants));
  layout = clean(room, layout); layout.forEach((it, i) => it.id = i + 1);
  layouts.set(key, layout); return layout;
}

// 가게 하나: 캠페인 저장과 같은 모양(room, layout, staff, staffHours, menus)에 선택 단계 lv를 붙인다.
const staffFor = (ctx, l) => { const s = DIMS[2].levels[l], staff = [s.v[0], s.v[1], 0, 0], staffHours = [s.h[0], s.h[1], 6, 6]; if (ctx.c.role != null) { staff[ctx.c.role] = 1; staffHours[ctx.c.role] = ctx.c.roleHours; } return { staff, staffHours }; };
const menusFor = (ctx, l, old) => MENUS.map((m, i) => ({ enabled: old ? old[i].enabled : m.stage <= ctx.c.stage, price: Math.round(m.price * (1 + DIMS[3].levels[l].v) / 100) * 100 }));
export function build(ctx, levels) {
  const lv = [...levels], same = (a, b) => stats({ room: ctx.room, layout: a }).seats === stats({ room: ctx.room, layout: b }).seats && stats({ room: ctx.room, layout: a }).warnings === stats({ room: ctx.room, layout: b }).warnings;
  while (lv[0] > 0 && same(autoLayout(ctx, lv), autoLayout(ctx, lv.map((v, i) => i ? v : v - 1)))) lv[0]--; // 더 놓으려 해도 같은 배치면 낮은 단계로 적는다
  const layout = autoLayout(ctx, lv);
  return { lv, room: ctx.room, layout, nextItemId: layout.length + 1, ...staffFor(ctx, lv[2]), menus: menusFor(ctx, lv[3]) };
}
// 선택 하나를 바꾼 새 가게. 좌석·주문 제조 자리를 바꾸면 배치를 다시 잡고, 직원·가격은 그 부분만 바꾼다.
export function tweak(ctx, d, i, level) {
  const n = { ...d, lv: d.lv.map((v, j) => j === i ? level : v) };
  if (i < 2) { const b = build(ctx, n.lv); n.lv = b.lv; n.layout = b.layout; n.nextItemId = b.nextItemId; }
  if (i === 2) Object.assign(n, staffFor(ctx, level));
  if (i === 3) n.menus = menusFor(ctx, level, d.menus);
  return n;
}
// 캠페인에서 만든 가게(저장 v2)를 그대로 시험대에 올린다. 영업시간·재료·마감·홍보는 가운데 값으로 둔다.
export function fromSave(ctx, s) {
  return { lv: [1, 0, 0, 1, 1, 1, 1, 0], room: ctx.room, layout: s.layout.map(i => ({ ...i })), nextItemId: s.nextItemId, staff: [...s.staff], staffHours: [...s.staffHours], menus: s.menus.map((m, i) => ({ enabled: m.enabled && MENUS[i].stage <= ctx.c.stage, price: m.price })) };
}

// 카페에서 많이 쓰는 인테리어 다섯 가지. 인기 순위 자료는 없어서 순서에 뜻은 없다(화면에서는 이 자리에서 버틴 순으로 세운다).
// 각 스타일은 좌석 간격·마감 수준·화분 수의 묶음이고(게임 가정), look은 3D 매장의 벽·바닥 색이다.
export const INTERIORS = [
  { id: 'wood', name: '우드 내추럴', text: '원목과 따뜻한 색. 테이블 사이를 넉넉히 둡니다.', seats: 1, finish: 1, plants: 2, look: { wall: '#efe4cc', side: '#e6dcc4', panel: '#a67c4e', floor: '#fff4e0' } },
  { id: 'minimal', name: '화이트 미니멀', text: '흰 벽에 집기를 줄여 넓어 보이게. 포장 손님 위주입니다.', seats: 0, finish: 1, plants: 2, look: { wall: '#f7f6f1', side: '#eeeeea', panel: '#e3e2dc', floor: '#ffffff' } },
  { id: 'industrial', name: '인더스트리얼', text: '마감을 덜어 내고 콘크리트를 드러냅니다. 자리를 많이 놓습니다.', seats: 2, finish: 0, plants: 0, look: { wall: '#b9b9b4', side: '#a9aaa6', panel: '#4a4d4c', floor: '#b8b4ac' } },
  { id: 'plant', name: '플랜테리어', text: '화분을 많이 두고 마감에 돈을 씁니다.', seats: 1, finish: 2, plants: 6, look: { wall: '#eef0e2', side: '#dfe7d6', panel: '#557a55', floor: '#f4f0dc' } },
  { id: 'retro', name: '레트로 빈티지', text: '짙은 나무와 붉은 벽돌색. 작은 테이블을 촘촘히 놓습니다.', seats: 3, finish: 1, plants: 2, look: { wall: '#e6d3bd', side: '#d9c3aa', panel: '#8a4a36', floor: '#d9b48c' } },
];
export function applyInterior(ctx, d, id) {
  const s = INTERIORS.find(x => x.id === id), n = tweak(ctx, { ...d, lv: d.lv.map((v, i) => i === 6 ? s.finish : v) }, 0, s.seats);
  n.layout = [...n.layout]; n.look = id;
  for (let have = stats(n).plants; have < s.plants; have++) { const spot = freeSpot(n.room, n.layout, 'plant'); if (!spot) break; n.layout = [...n.layout, { ...spot, id: n.nextItemId++ }]; }
  return n;
}

const statCache = new WeakMap(); // 배치 배열이 바뀌면 새로 센다(고칠 때는 배열을 새로 만든다)
export function stats(d) {
  if (statCache.has(d.layout)) return statCache.get(d.layout);
  const n = kind => d.layout.filter(i => i.kind === kind).length, rep = inspectSpace(d.room, d.layout);
  const st = { tables: n('table'), seats: n('table') * 2, counters: n('counter'), machines: n('machine'), ovens: n('oven'), stoves: n('stove'), plants: n('plant'), warnings: rep.warnings.length, errors: rep.errors.length, cost: d.layout.reduce((a, i) => a + ITEMS[i.kind].cost, 0) };
  st.positions = Math.max(1, st.counters + st.machines + Math.max(0, st.ovens - 1) + Math.max(0, st.stoves - 1) - 1); // 동시에 주문을 처리할 수 있는 자리
  statCache.set(d.layout, st); return st;
}
export const seatsOf = (ctx, d) => stats(d).seats;
export function problems(ctx, d) {
  const st = stats(d), c = ctx.c, on = onMenus(d), out = [];
  if (!st.counters) out.push('주문 카운터가 있어야 합니다.');
  if (!st.machines && on.some(i => i < 2) || c.gear === 'machine' && !st.machines) out.push('커피를 팔려면 커피 작업대가 있어야 합니다.');
  if (c.gear === 'oven' && !st.ovens) out.push('베이킹 오븐이 있어야 합니다.');
  if (c.gear === 'stove' && !st.stoves) out.push('조리 작업대가 있어야 합니다.');
  if (c.role != null && !d.staff[c.role]) out.push(`${ROLES[c.role].name}가 한 명은 있어야 합니다.`);
  if (!on.length) out.push('판매할 메뉴를 하나 이상 고르세요.');
  if (st.errors) out.push('배치에 겹치거나 통로를 막은 집기가 있습니다.');
  return out;
}
export function setup(ctx, d) {
  const deposit = ctx.rent * 10, interior = lv(d, 6).v * ctx.pyeong, equip = ctx.c.equip + stats(d).cost;
  const cost = deposit + interior + equip + 300 * MAN + (ctx.extra || 0); // 300만: 개업 행정·초도 재료
  const loan = Math.max(0, cost + 1000 * MAN - ctx.capital); // 운영자금 1,000만 원은 남겨 둔다
  const issues = problems(ctx, d);
  return { deposit, interior, equip, cost, loan, problems: issues, overBudget: loan > ctx.loanCap, feasible: loan <= ctx.loanCap && !issues.length, cash: ctx.capital + loan - cost };
}

// 가장 싼 마감에 집기를 하나도 안 놓아도 예산을 넘는 자리인지. 배치를 만들어 보기 전에 거르는 데 쓴다(setup과 같은 식의 하한).
export const reachable = ctx => ctx.rent * 10 + DIMS[6].levels[0].v * ctx.pyeong + ctx.c.equip + 1300 * MAN <= ctx.capital + ctx.loanCap;

// 예산 안에서 가능한 가게 500개를 11,664개 조합에서 고르게 뽑는다(항상 같은 순서). 결과가 같은 가게는 한 번만 넣는다.
export function designs(ctx, count = DESIGN_COUNT) {
  const out = [], seen = new Set();
  for (let i = 0; i < COMBOS && out.length < count; i++) {
    let n = (i * 9973 + 4321) % COMBOS; // 9973은 11,664와 서로소라 전 조합을 한 번씩 지난다
    const d = build(ctx, DIMS.map(dim => { const v = n % dim.levels.length; n = Math.floor(n / dim.levels.length); return v; }));
    const sig = d.lv.join();
    if (seen.has(sig) || !setup(ctx, d).feasible) continue;
    seen.add(sig); out.push(d);
  }
  return out;
}

// 한 가게를 36개월 운영한다. crisisIds가 여러 개면 같은 달의 효과가 겹친다. scale은 손님 수 배율.
export function run(ctx, d, crisisIds = [], scale = 1) {
  const { c } = ctx, s = setup(ctx, d), st = stats(d), hours = lv(d, 5), seats = st.seats, on = onMenus(d), ratio = priceRatio(d);
  const crises = crisisIds.map(id => CRISES.find(x => x.id === id));
  // 재료비율: 켠 메뉴의 원가÷기준 가격(캠페인 메뉴표) × 재료 등급 + 부재료·포장 7%
  const cogsRate = on.length ? on.reduce((n, i) => n + MENUS[i].cost, 0) / on.reduce((n, i) => n + MENUS[i].price, 0) * lv(d, 4).k + 0.07 : 0;
  const offMenus = MENUS.filter((m, i) => m.stage <= c.stage && !d.menus[i].enabled).length;
  const pull = !on.length ? 0 : Math.min(2.5, Math.pow(ctx.pyeong / 12, 0.6) * Math.pow(ratio, -1.8) * lv(d, 4).pull * lv(d, 6).pull * (1 + 0.01 * Math.min(4, st.plants)) * lv(d, 7).pull * (1 - 0.04 * offMenus) * (ctx.floor === 'upper' ? 0.72 : 1) * SIGHT[ctx.sight]);
  const crowd = 1 - Math.min(0.3, st.warnings * 0.05); // 의자 뒤 여유가 90cm보다 좁은 곳마다 5%씩 느려진다(캠페인과 같은 식)
  const perHour = n => c.rate * (n === 1 ? 0.6 : Math.min(n, st.positions) + 0.25 * Math.max(0, n - st.positions)) * crowd; // 혼자면 주문·제조·정리를 다 해서 60%
  const openHours = hours.open.map((f, i) => f * BAND_HOURS[i]);
  const density = b => openHours[b] ? ctx.share[b] * hours.open[b] / openHours[b] : 0;
  const busiest = openHours.map((h, b) => b).filter(b => openHours[b]).sort((a, b) => density(b) - density(a));
  const crew = openHours.map(() => 1); // 시간대별 응대 인원(사장 포함). 직원은 근무 시간만큼 바쁜 시간대부터 선다
  d.staff.forEach((n, i) => { const serving = n - (i === c.role ? 1 : 0); let left = d.staffHours[i]; if (serving > 0) for (const b of busiest) { if (left < openHours[b] / 2) break; crew[b] += serving; left -= openHours[b]; } });
  const hiredHours = Math.max(0, hours.v - 11) + d.staff.reduce((a, n, i) => a + n * d.staffHours[i] * ROLES[i].multiplier, 0) + Math.min(hours.v, 11) * 4 / 30; // 마지막 항: 사장이 쉬는 월 4일의 대체 인력
  let cash = s.cash, minCash = cash, bankruptAt = 0, peakWait = 0, turnedAway = 0, peak = { come: 0, can: 0, seats: 0 };
  const cashLine = [cash], nets = [], sum = { revenue: 0, cogs: 0, labor: 0, rent: 0, other: 0, served: 0, lost: 0 };
  for (let m = 1; m <= MONTHS; m++) {
    const cal = (m + 1) % 12 + 1, f = { demand: 1, cogs: 1, rent: 1, wage: 1, util: 1, cap: 1, seat: 1, fee: 0, rate: 0, cost: 0, ownerOut: 0 };
    for (const x of crises) { const e = x.at(m, cal, d) || {}; for (const k in e) f[k] = (k === 'fee' || k === 'rate' || k === 'cost' || k === 'ownerOut') ? f[k] + e[k] : f[k] * e[k]; }
    const ramp = 0.7 + 0.3 * Math.min(1, (m - 1) / 5); // 개업 뒤 반년에 걸쳐 자리를 잡는다
    const want = ctx.baseTxn * pull * ramp * f.demand * scale * (1 - 0.7 * turnedAway); // 못 받은 손님이 많으면 다음 달 발길이 준다
    let served = 0, wait = 0;
    for (const b of busiest) {
      const lambda = want * ctx.share[b] * hours.open[b] / 30 / openHours[b] * PEAK; // 시간대 안에서도 한때 몰린다고 가정
      const mu = perHour(crew[b]) * f.cap;
      const seatCap = seats * f.seat / (c.stay * c.party);
      const dine = lambda * c.dine, seated = Math.min(dine, seatCap);
      const offered = lambda - dine + seated + (dine - seated) * c.convert; // 자리가 없으면 일부만 포장으로 바꾼다
      const busy = offered / mu, done = Math.min(offered, mu) * (1 - 0.5 * Math.max(0, Math.min(busy, 1) - 0.8)); // 줄이 길면 일부는 그냥 간다
      served += done / PEAK * openHours[b] * 30;
      if (busiest[0] === b) { wait = offered >= mu ? 15 : Math.min(15, offered / mu / (mu - offered) * 60); if (m === 12) peak = { come: lambda, can: mu, seats: seatCap, crew: crew[b] }; }
    }
    peakWait = Math.max(peakWait, wait); turnedAway = want > 0 ? 0.5 * turnedAway + 0.5 * (want - served) / want : 0;
    const revenue = served * ctx.ticket * ratio;
    const cogs = served * ctx.ticket * cogsRate * f.cogs;
    const labor = (hiredHours + (f.ownerOut ? Math.min(hours.v, 11) : 0)) * 30 * WAGE * 1.3 * f.wage; // 1.3: 주휴수당·보험 가정
    const rent = m <= (ctx.rentFree || 0) ? 0 : ctx.rent * f.rent;
    const other = (25000 * ctx.pyeong + 150000) * hours.v / 12 * f.util + revenue * (0.013 + f.fee) + 300000 + lv(d, 7).v + s.loan * (ctx.baseRate + 0.025 + f.rate) / 12 + f.cost;
    const net = revenue - cogs - labor - rent - other - 2000000; // 200만: 사장 생활비 인출
    cash += net; minCash = Math.min(minCash, cash); cashLine.push(cash); nets.push(net);
    sum.revenue += revenue; sum.cogs += cogs; sum.labor += labor; sum.rent += rent; sum.other += other; sum.served += served; sum.lost += want - served;
    if (cash < 0 && !bankruptAt) { bankruptAt = m; break; }
  }
  const last12 = nets.slice(-12).reduce((a, b) => a + b, 0) / Math.min(12, nets.length);
  const status = bankruptAt ? 'dead' : last12 < 0 ? 'weak' : 'alive';
  const lostRate = sum.lost / (sum.lost + sum.served || 1), r = sum.revenue || 1;
  const cause = status === 'alive' ? '' : lostRate > 0.15 ? '피크 대기·좌석 부족으로 손님 이탈' : sum.labor / r > 0.33 ? '인건비 부담' : sum.rent / r > 0.22 ? '임차료 부담' : sum.cogs / r > 0.42 ? '재료비 부담' : '손님 부족';
  return { status, bankruptAt, cash, minCash, cashLine, monthlyNet: nets.reduce((a, b) => a + b, 0) / nets.length, last12, lostRate, peakWait, peak, dailyServed: sum.served / nets.length / 30, cause, setup: s, sum };
}

const POINT = { alive: 1, weak: 0.5, dead: 0 };
export function evaluate(ctx, d, scale = 1) {
  const cells = CRISES.map(x => run(ctx, d, [x.id], scale));
  return { design: d, cells, score: cells.reduce((a, r) => a + POINT[r.status], 0), cashAvg: cells.reduce((a, r) => a + r.cash, 0) / cells.length };
}
const better = (a, b) => b.score - a.score || b.cashAvg - a.cashAvg;

// 가게 500개 × 위기 20개. columns는 잘 버틴 순서.
export function matrix(ctx, scale = 1) {
  const columns = designs(ctx).map(d => evaluate(ctx, d, scale)).sort(better);
  const count = { alive: 0, weak: 0, dead: 0 };
  const byCrisis = CRISES.map(() => 0);
  for (const col of columns) col.cells.forEach((r, i) => { count[r.status]++; if (r.status === 'alive') byCrisis[i]++; });
  return { columns, count, byCrisis, total: columns.length * CRISES.length };
}

// 잘 버틴 50개와 못 버틴 50개에서 선택이 어떻게 갈렸는지.
export function traits(columns) {
  const n = Math.min(50, Math.floor(columns.length / 2)), top = columns.slice(0, n), bottom = columns.slice(-n);
  return DIMS.map((dim, i) => {
    const freq = set => dim.levels.map((_, l) => set.filter(c => c.design.lv[i] === l).length / set.length);
    const t = freq(top), b = freq(bottom), gap = t.map((v, l) => v - b[l]), best = gap.indexOf(Math.max(...gap));
    return { label: dim.label, level: dim.levels[best].name, top: t[best], bottom: b[best], gap: gap[best] };
  }).sort((a, b) => b.gap - a.gap);
}

// 흔드는 쪽과 고치는 쪽. 흔드는 쪽은 가장 아픈 위기를 하나씩 겹치고, 고치는 쪽은 선택을 한 칸씩 바꿔 버틴다.
export const hurt = r => r.bankruptAt ? r.bankruptAt - 1e12 : r.cash; // 작을수록 아프다: 빨리 망할수록, 남은 현금이 적을수록
export function duel(ctx, start, maxRounds = CRISES.length) {
  let d = start; const active = [], log = [];
  for (let round = 1; round <= maxRounds; round++) {
    const pick = CRISES.filter(x => !active.includes(x.id)).map(x => ({ x, r: run(ctx, d, [...active, x.id]) })).sort((a, b) => hurt(a.r) - hurt(b.r))[0];
    active.push(pick.x.id);
    let r = pick.r; const entry = { round, attack: pick.x.name, before: r, changes: [], after: null };
    for (let step = 0; step < 3 && r.status === 'dead'; step++) {
      let best = null;
      DIMS.forEach((dim, i) => [-1, 1].forEach(delta => {
        const l = d.lv[i] + delta; if (l < 0 || l >= dim.levels.length) return;
        const nd = tweak(ctx, d, i, l); if (!setup(ctx, nd).feasible) return;
        const nr = run(ctx, nd, active);
        if (!best || hurt(nr) > hurt(best.r)) best = { d: nd, r: nr, text: `${dim.label} ${dim.levels[d.lv[i]].name} → ${dim.levels[l].name}${i === 0 ? `(${stats(d).seats}석 → ${stats(nd).seats}석)` : ''}` };
      }));
      if (!best || hurt(best.r) <= hurt(r)) break;
      d = best.d; r = best.r; entry.changes.push(best.text);
    }
    entry.after = r; log.push(entry);
    if (r.status === 'dead') return { log, design: d, withstood: round - 1, collapsed: true };
  }
  return { log, design: d, withstood: maxRounds, collapsed: false };
}

// 결정 문턱: 위기가 없을 때 하루 몇 건을 팔아야 36개월을 버티는가.
export function cliff(ctx, d) {
  const ok = s => run(ctx, d, [], s).status !== 'dead';
  if (!ok(3)) return null;
  let lo = 0.05, hi = 3;
  if (ok(lo)) hi = lo; else for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
  const at = run(ctx, d, [], hi), now = run(ctx, d, [], 1);
  return { scale: hi, daily: Math.ceil(at.dailyServed), nowDaily: Math.round(now.dailyServed), areaDaily: Math.round(ctx.baseTxn / 30), margin: 1 - hi };
}
