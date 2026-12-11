// 레벨 열 개의 규칙. 주제는 사업계획서(상권분석, 메뉴 트렌드, 출점 손익, 마케팅, AI)와 활동보고서(직원 채용·인테리어 예산)에서 가져왔다.
// 위기 대비, 후보지 비교, 간판 불 지키기는 서류에 없어서 Claude가 정했다.
//   무료: 1 직원 채용 → 2 인테리어 예산 → 3 위기 대비 → 4 후보지 비교
//   프로: 5 메뉴 트렌드 → 6 마케팅 → 7 AI 운영 → 8 출점 손익 → 9 상권 분석 → 10 간판 불 지키기
// 숫자를 맞히는 문제는 두지 않는다(2026-12-11 알렉스): 선택이 좋은지 아닌지와 그 이유를 알려 주는 것이 목적이다.
// 메뉴 트렌드와 마케팅은 화면에 밝힌 게임 설정만으로, 나머지는 ../survive/engine.js의 36개월 계산으로 판정한다. 난수·AI 호출 없음.
import { DIMS, context, build, run, cliff, setup, stats, evaluate } from '../survive/engine.js';
import { MENUS, WAGE } from '../src/game.js';
import { spots, verdict } from './game.js';

export const FREE = 10;         // 무료로 여는 레벨 수. 2026-12-12 알렉스: 레벨은 전부 무료(그 전에는 4). PRO는 계산기에 내 숫자 넣기, 인테리어, 자유 플레이만 잠근다.
// 계산기 탭의 예시 화면(프로가 아닐 때 보인다, 알렉스 2026-12-11): calc/planner.js의 기본값으로 계산한 결과를 옮겨 적었다.
// 웹에는 계산기 파일을 올리지 않아 숫자만 둔다. tests/calc.test.js가 계산기와 같은지 본다. months: 월별 매출(만 원)
export const CALC_DEMO = { where: '성동구 성수2가3동 · 카페 · 1층 12평',
  input: { pyeong: 12, seats: 18, openDays: 7, openHours: 11, rent: 2007000, maintenance: 180000, utilities: 600000, telecom: 100000, keeping: 120000, insurance: 50000, marketing: 300000, cardRate: 0.015, suppliesRate: 0.05, socialInsurance: 0.1, loan: 0, loanRate: 0.065, deposit: 20070000, keyMoney: 14049000, interior: 7200000, facility: 16000000, equipment: 7000000, openingAdmin: 180000, initialStock: 700000, ownerHoursPerDay: 9, ownerDaysPerWeek: 6 },
  ticket: 8907, customers: 36, staff: { role: '파트타이머', amount: 10320, hoursPerDay: 5, daysPerWeek: 5, count: 2 }, menu: [{ name: '음료', share: 0.75, costRate: 0.25 }, { name: '디저트', share: 0.25, costRate: 0.35 }],
  out: { revenue: 8862505, profit: -704883, breakevenCustomers: 41, initial: 65199000, paybackMonths: null, ownerHourly: -3004 }, months: [925, 836, 925, 896, 926, 896, 865, 865, 837, 897, 868, 897] };
export const PRO_PRICE = 29000; // 프로 모드 1회 결제(사업계획서 기준). 앱에서는 스토어가 알려 주는 값을 보여 준다.

const MAN = 1e4, SPOT = Object.fromEntries(spots().map(s => [s.name, s.id]));
export const won = n => { const m = Math.round(Math.abs(n) / MAN), s = m >= 1e4 ? `${Math.floor(m / 1e4)}억${m % 1e4 ? ' ' + (m % 1e4).toLocaleString() + '만' : ''}` : m.toLocaleString() + '만'; return (n < 0 ? '−' : '') + s + ' 원'; };
export const pct = x => Math.round(x * 100) + '%';
const coin = n => Math.round(n).toLocaleString() + '원';
const at = (name, o = {}) => context({ areaId: SPOT[name], cat: 'coffee', pyeong: 12, capital: 7000 * MAN, ...o });
const BASE = [1, 0, 0, 1, 1, 1, 1, 0]; // 좌석 보통, 작업대 1, 사장 혼자, 기준 가격, 표준 재료, 종일 12시간, 평당 200만, 홍보 없음
const shopOf = (ctx, lv = BASE) => { const d = build(ctx, lv); return { ctx, d, r: run(ctx, d) }; };
const priced = (d, price) => ({ ...d, menus: d.menus.map((m, i) => ({ ...m, price: Math.round(MENUS[i].price * price / MENUS[0].price / 100) * 100 })) });
const payback = (r, invest) => Math.max(0, r.cashLine.findIndex((v, m) => m && v - r.cashLine[0] >= invest)); // 번 돈이 투자금을 넘는 첫 달. 0 = 36개월 안에 못 넘음
const unit = (ctx, n) => `하루 ${n}${ctx.c.unit}`;
const monthly = (r, total) => total / Math.max(1, r.cashLine.length - 1); // 문을 닫은 가게는 버틴 달까지만 평균을 낸다

// ── 상권 분석
const SITES = ['성수동카페거리', '뱅뱅사거리', '성수역'], CUP = [3500, 4000, 4500, 5000, 5500, 6000];
const site = {
  name: '상권 분석', title: '첫 가게 자리', stage: '커피 전문점 12평, 사장 혼자, 가진 돈 7,000만 원',
  mission: '후보지 한 곳과 커피 한 잔 값을 정하세요. 하루에 팔릴 양이, 3년을 버티는 데 필요한 양보다 많아야 합니다.',
  knobs: [
    { label: '후보지', options: SITES.map(n => { const c = at(n); return { name: n, note: `월세 ${won(c.rent)}<br>점포당 하루 결제 ${Math.round(c.baseTxn / 30)}건<br>결제 1건에 ${coin(c.ticket)}` }; }) },
    { label: '오늘의 커피 한 잔 값', hint: '싸면 손님이 늘고 한 잔에 남는 돈이 줄어듭니다. 비싸면 그 반대입니다. 다른 메뉴 값도 같은 비율로 움직입니다.', options: CUP.map(p => ({ name: coin(p), note: p === MENUS[0].price ? '기준 값' : '' })) },
  ],
  start: [0, 2],
  play([s, p]) {
    const ctx = at(SITES[s]), d = priced(build(ctx, BASE), CUP[p]), r = run(ctx, d), c = cliff(ctx, d);
    return {
      ok: r.status === 'alive', score: r.monthlyNet, head: verdict(r), line: r.cashLine, shop: { ctx, d, r },
      why: c ? `3년을 버티려면 ${unit(ctx, c.daily)}을 팔아야 하고, 이 값이면 ${unit(ctx, c.nowDaily)}쯤 팔립니다.` : '손님이 세 배로 늘어도 버티기 어려운 자리입니다.',
      nums: [['팔아야 하는 양', c ? unit(ctx, c.daily) : '계산 안 됨'], ['팔릴 것으로 보는 양', unit(ctx, Math.round(r.dailyServed))], ['월세', won(ctx.rent)], ['월평균 손익', won(r.monthlyNet)]],
    };
  },
  learn: '하루에 팔아야 하는 양은 매달 나가는 돈을 한 잔에 남는 돈으로 나눈 값입니다. 지나가는 손님 수만 보지 말고 결제 1건 금액과 월세를 함께 봅니다.',
  source: '월세는 행정동 평균 임대료, 하루 결제 건수와 1건 금액은 그 상권 커피 점포의 평균 추정값입니다(서울시 상권분석서비스 2026년 2분기). 한 잔은 결제 1건으로 셉니다.',
};

// ── 메뉴 트렌드 (전부 게임 설정)
const DISH = [
  { name: '오늘의 커피', price: 4500, cost: 1100, sold: 38, trend: 0, unit: '잔' },
  { name: '우유 커피', price: 5500, cost: 1700, sold: 20, trend: 0, unit: '잔' },
  { name: '말차 디저트', price: 6500, cost: 3400, sold: 26, trend: 1, unit: '개' },
  { name: '제로 슈거 음료', price: 5000, cost: 1400, sold: 22, trend: 1, unit: '잔' },
  { name: '소금빵', price: 4000, cost: 1400, sold: 24, trend: -1, unit: '개' },
];
const MENU_GOAL = 290000, next = m => m.sold * (1 + 0.2 * m.trend);
const menu = {
  name: '메뉴 트렌드', title: '메뉴판 세 칸', stage: '성수역 커피 전문점, 메뉴판에 세 가지만 올릴 수 있음',
  mission: `메뉴 다섯 가지 가운데 세 가지를 골라 메뉴판에 올리세요. 다음 달 하루에 남는 돈이 ${coin(MENU_GOAL)} 이상이어야 합니다.`,
  knobs: [{ label: '메뉴판에 올릴 메뉴', pick: 3, options: DISH.map(m => ({ name: m.name + (m.trend > 0 ? ' ▲' : m.trend < 0 ? ' ▼' : ''), note: `${coin(m.price)}, 재료비 ${coin(m.cost)}<br>지금 하루 ${m.sold}${m.unit}${m.trend ? `, 다음 달 20% ${m.trend > 0 ? '늘어남' : '줄어듦'}` : ', 다음 달도 그대로'}` })) }],
  start: [[0, 2, 4]],
  board: ([on]) => [['다음 달 메뉴판', `${on.length} / 3`], ...on.map(i => [DISH[i].name + (DISH[i].trend > 0 ? ' ▲' : DISH[i].trend < 0 ? ' ▼' : ''), coin(DISH[i].price)]), ...Array(3 - on.length).fill(['빈 칸', ''])],
  play([on]) {
    const rows = on.map(i => DISH[i]).map(m => ({ m, each: m.price - m.cost, n: next(m) })), total = rows.reduce((a, x) => a + x.each * x.n, 0);
    return {
      ok: total >= MENU_GOAL, score: total, crowd: Math.max(1, Math.min(6, Math.round((rows.reduce((a, x) => a + x.n, 0) - 55) / 7))), head: `다음 달 하루에 ${coin(total)}이 남습니다`,
      why: total >= MENU_GOAL ? '목표를 채웠습니다.' : `목표 ${coin(MENU_GOAL)}에 ${coin(MENU_GOAL - total)}이 모자랍니다.`,
      rows: rows.map(x => `${x.m.name}: 한 ${x.m.unit}에 ${coin(x.each)} × 하루 ${Math.round(x.n * 10) / 10}${x.m.unit} = ${coin(x.each * x.n)} (재료비 비율 ${pct(x.m.cost / x.m.price)})`),
      nums: [['하루에 남는 돈', coin(total)], ['목표', coin(MENU_GOAL)], ['하루 판매', `${Math.round(rows.reduce((a, x) => a + x.n, 0))}개`], ['평균 재료비 비율', pct(rows.reduce((a, x) => a + x.m.cost * x.n, 0) / rows.reduce((a, x) => a + x.m.price * x.n, 0))]],
    };
  },
  learn: '많이 팔리는 메뉴나 한 개에 많이 남는 메뉴가 늘 답은 아닙니다. 한 개에 남는 돈에 팔리는 수를 곱해서 보고, 흐름이 오르는지 내리는지도 넣어 봅니다.',
  source: '메뉴 값, 재료비, 판매량, 화살표는 게임 설정입니다. 실제 조사 자료가 아닙니다.', more: 'trend',
};

// ── 마케팅 (전부 게임 설정)
const ADS = [{ name: '지도 앱 광고', spend: 20, sales: 120 }, { name: 'SNS 광고', spend: 30, sales: 105 }, { name: '전단지', spend: 40, sales: 60 }];
const AD_CAP = 90, KEEP = 0.65, TIMES = [0, 1, 2]; // 광고비 한도(만 원), 매출에서 재료비·수수료를 빼고 남는 비율, 지난달 대비 배수
const adSales = (a, t) => a.sales * Math.pow(t, 0.7);  // 두 배를 써도 매출은 약 1.6배(게임 설정)
const adGain = pick => ADS.reduce((n, a, i) => n + adSales(a, TIMES[pick[i]]) * KEEP - a.spend * TIMES[pick[i]], 0);
const AD_LAST = adGain([1, 1, 1]);
const ads = {
  name: '마케팅', title: '광고비 90만 원', stage: '성수역 커피 전문점, 매출 100원에서 재료비와 수수료를 빼면 65원이 남음',
  mission: `다음 달 광고비를 채널마다 정하세요. 한도는 ${AD_CAP}만 원이고, 광고비를 빼고 남는 돈이 지난달(${Math.round(AD_LAST)}만 원)보다 많아야 합니다.`,
  knobs: ADS.map(a => ({ label: a.name, options: [{ name: '안 함', note: '광고비 0원' }, { name: '지난달만큼', note: `${a.spend}만 원을 써서<br>매출 ${a.sales}만 원 (ROAS ${pct(a.sales / a.spend)})` }, { name: '두 배로', note: `${a.spend * 2}만 원을 쓰면<br>매출 ${Math.round(adSales(a, 2))}만 원 예상` }] })),
  start: [1, 1, 1],
  board: pick => [['다음 달 광고비', `${ADS.reduce((n, a, i) => n + a.spend * TIMES[pick[i]], 0)}만 / 한도 ${AD_CAP}만`], ...ADS.map((a, i) => [a.name, TIMES[pick[i]] ? `${a.spend * TIMES[pick[i]]}만 원` : '안 함'])],
  play(pick) {
    const spend = ADS.reduce((n, a, i) => n + a.spend * TIMES[pick[i]], 0), sales = ADS.reduce((n, a, i) => n + adSales(a, TIMES[pick[i]]), 0), gain = adGain(pick), over = spend > AD_CAP;
    return {
      ok: !over && gain > AD_LAST + 0.5, score: gain, crowd: Math.min(6, Math.round(sales / 75)), head: over ? `광고비 한도 ${AD_CAP}만 원을 넘었습니다` : `광고비를 빼고 ${Math.round(gain)}만 원이 남습니다`,
      why: over ? `${spend}만 원을 골랐습니다. 채널 하나를 줄이세요.` : gain > AD_LAST + 0.5 ? `지난달보다 ${Math.round(gain - AD_LAST)}만 원 더 남습니다.` : `지난달(${Math.round(AD_LAST)}만 원)보다 많이 남아야 합니다.`,
      rows: ADS.map((a, i) => { const t = TIMES[pick[i]], s = adSales(a, t); return t ? `${a.name}: ${a.spend * t}만 원 → 매출 ${Math.round(s)}만 원 (ROAS ${pct(s / (a.spend * t))}), 남는 돈 ${Math.round(s * KEEP - a.spend * t)}만 원` : `${a.name}: 안 함`; }),
      nums: [['쓴 광고비', `${spend}만 원`], ['광고로 생긴 매출', `${Math.round(sales)}만 원`], ['전체 ROAS', spend ? pct(sales / spend) : '없음'], ['광고비를 빼고 남는 돈', `${Math.round(gain)}만 원`]],
    };
  },
  learn: 'ROAS가 100%를 넘어도 손해일 수 있습니다. 재료비를 빼고 남는 비율로 본전 ROAS를 먼저 구하고, 그보다 낮은 광고는 줄입니다.',
  source: '채널 이름과 광고 성과는 게임 설정입니다. 실제 광고 상품의 성과가 아닙니다.', more: 'trend',
};

// ── AI 운영 (근무시간과 사장 시급)
const OWN = [6, 8, 11], CHORE = 130; // 사장이 가게에 서는 시간(하루), 문 닫은 뒤 하는 일(분, 게임 설정)
const TOOL = [{ name: '맡기지 않음', save: 0, note: '발주·장부·홍보 글에 하루 130분' }, { name: '발주', save: 50, note: '하루 60분 → 10분' }, { name: '장부 정리', save: 30, note: '하루 40분 → 10분' }, { name: '홍보 글', save: 15, note: '하루 30분 → 15분' }];
const PAY_GOAL = 400 * MAN;
const hours = {
  name: 'AI 운영', title: '사장 시급', stage: '성수역 커피 전문점 12평, 가진 돈 7,000만 원',
  mission: `영업시간과 사장이 일하는 시간을 정하고, 반복되는 일 하나를 AI 도구에 맡기세요. 한 달에 ${won(PAY_GOAL)} 이상 가져가면서 사장 시급이 가장 높은 조합을 찾습니다.`,
  knobs: [
    { label: '영업시간', options: DIMS[5].levels.map(l => ({ name: l.name, note: '' })) },
    { label: '사장이 가게에 서는 시간', options: [{ name: '하루 6시간', note: '나머지는 시급 인력' }, { name: '하루 8시간', note: '나머지는 시급 인력' }, { name: '문 여는 내내', note: '최대 11시간' }] },
    { label: 'AI 도구에 맡길 일', options: TOOL.map(t => ({ name: t.name, note: t.note })) },
  ],
  start: [2, 2, 0],
  play([h, o, t]) {
    const ctx = at('성수역'), d = build(ctx, BASE.map((v, i) => i === 5 ? h : v)), r = run(ctx, d);
    const full = Math.min(DIMS[5].levels[h].v, 11), own = Math.min(OWN[o], full); // 엔진은 사장이 문 여는 내내(최대 11시간) 선다고 본다
    const pay = r.monthlyNet + 200 * MAN - (full - own) * 26 * WAGE * 1.3;         // 생활비로 꺼낸 200만 원을 되돌리고, 줄인 시간만큼 시급 인력 값을 뺀다
    const time = own * 26 + (CHORE - TOOL[t].save) / 60 * 30, wage = pay / time;   // 사장은 한 달에 4일 쉰다(엔진과 같은 가정)
    return {
      ok: r.status === 'alive' && pay >= PAY_GOAL, score: wage, head: `사장 시급 ${coin(wage)}`, line: r.cashLine, shop: { ctx, d, r },
      why: pay >= PAY_GOAL ? `최저시급(${coin(WAGE)})의 ${(wage / WAGE).toFixed(1)}배입니다.` : `한 달에 가져가는 돈이 ${won(pay)}이라 목표 ${won(PAY_GOAL)}에 못 미칩니다.`,
      nums: [['월 매출', won(monthly(r, r.sum.revenue))], ['사장이 가져가는 돈', won(pay)], ['사장이 일하는 시간', `월 ${Math.round(time)}시간`], ['사장 시급', coin(wage)]],
    };
  },
  learn: '매출이 늘어도 사장 시급은 내려갈 수 있습니다. 가져가는 돈을 일한 시간으로 나눠 보고, 반복되는 일은 도구에 맡겨 시간을 줄입니다.',
  source: `문 닫은 뒤 하는 일의 시간과 도구로 줄어드는 시간은 게임 설정입니다. 발주 1시간 → 10분은 OPEN IN SEOUL 운영자가 교육한 외식업체에서 확인한 사례입니다. 최저시급은 2026년 ${coin(WAGE)}, 시급 인력 값에는 주휴수당·보험 30%를 더했습니다.`,
};

// ── 출점 손익 (출점계산기의 세 숫자: 월 손익, 버티는 데 필요한 양, 투자금 회수 기간)
const LOTS = [ // hidden: 계약 전에 확인해야 나오는 값(게임 설정)
  { name: '1층 12평', o: {}, open: '임대료 면제 기간', zero: '임대료 면제 기간을 확인하지 않아 면제가 없다고 계산했습니다.', found: '확인해 보니 첫 두 달은 임대료를 내지 않습니다.', hidden: { rentFree: 2 } },
  { name: '1층 18평', o: { pyeong: 18 }, open: '권리금', zero: '권리금을 확인하지 않아 0원으로 계산했습니다.', found: '확인해 보니 권리금이 3,000만 원입니다.', hidden: { extra: 3000 * MAN } },
  { name: '2층 12평', o: { floor: 'upper' }, open: '간판·환기 공사비', zero: '간판·환기 공사비를 확인하지 않아 0원으로 계산했습니다.', found: '확인해 보니 간판·환기 공사비가 600만 원입니다.', hidden: { extra: 600 * MAN } },
];
const lot = (i, checked) => { const L = LOTS[i], ctx = at('성수역', { ...L.o, ...(checked ? L.hidden : {}) }), d = build(ctx, BASE), r = run(ctx, d), s = setup(ctx, d), invest = s.cost - s.deposit; return { L, ctx, d, r, s, invest, back: r.status === 'dead' ? 0 : payback(r, invest), need: cliff(ctx, d) }; };
const back = x => x.back ? `${x.back}개월` : '3년 넘게 걸림';
const lots = {
  name: '출점 손익', title: '매물 세 곳', stage: '성수역 커피 전문점, 사장 혼자, 가진 돈 7,000만 원',
  mission: '매물 세 곳 가운데 투자금을 가장 빨리 되찾는 곳을 고르세요. 매물마다 아직 확인하지 않은 항목이 하나씩 있습니다.',
  knobs: [
    { label: '매물', options: LOTS.map((L, i) => { const x = lot(i, false); return { name: L.name, note: `개업 비용 ${won(x.s.cost)}<br>월세 ${won(x.ctx.rent)}<br>확인 안 된 것: ${L.open}` }; }) },
    { label: '확인하지 않은 항목', options: [{ name: '확인 없이 계산한다', note: '모르는 값은 0으로 둠' }, { name: '확인하고 계산한다', note: '계약 전에 숫자로 받아 봄' }] },
  ],
  start: [1, 0],
  play([i, c]) {
    const real = lot(i, true), seen = c ? real : lot(i, false);
    return {
      ok: real.back > 0, score: -real.back + real.r.monthlyNet / 1e12, cap: c ? 3 : 1, line: seen.r.cashLine, shop: seen,
      head: seen.back ? `투자금을 ${seen.back}개월 만에 되찾습니다` : '3년 안에 투자금을 되찾지 못합니다',
      why: c ? real.L.found : `${real.L.zero} ${real.L.found} 그 숫자로는 ${real.back ? `투자금을 되찾는 데 ${real.back}개월이 걸립니다.` : '3년 안에 투자금을 되찾지 못합니다.'}`,
      nums: [['월평균 손익', won(seen.r.monthlyNet)], ['팔아야 하는 양', seen.need ? unit(seen.ctx, seen.need.daily) : '계산 안 됨'], ['투자금(보증금 빼고)', won(seen.invest)], ['투자금 회수', back(seen)]],
    };
  },
  learn: '견적을 받지 못한 비용을 0원으로 두면 회수 기간이 실제보다 짧게 나옵니다. 권리금, 공사비, 임대료 면제 기간은 계약 전에 숫자로 확인합니다.',
  source: '권리금, 공사비, 임대료 면제 기간은 게임 설정입니다. 월세는 행정동 평균이고 실제 매물 견적이 아닙니다. 손익은 사장 생활비 월 200만 원을 뺀 뒤의 숫자입니다.',
};

// ── 직원 채용 (한가한 가게와 바쁜 가게)
const QUIET = () => at('성수역'), BUSY = () => at('르네상스호텔사거리', { pyeong: 18, capital: 9000 * MAN });
const quietLv = st => BASE.map((v, i) => i === 2 ? st : v), busyLv = (st, h) => [1, 0, st, 1, 1, h, 1, 1];
const peak = (ctx, lv) => { const r = run(ctx, build(ctx, lv)); return `가장 바쁜 시간에 주문 ${Math.round(r.peak.come)}건, 혼자 처리 ${Math.round(r.peak.can)}건`; };
const HIRE_GOAL = 900 * MAN, staffNames = DIMS[2].levels.map(l => ({ name: l.name, note: '' }));
const hire = {
  name: '직원 채용', title: '두 가게의 채용', stage: '한가한 가게(성수역 12평)와 바쁜 가게(르네상스호텔사거리 18평, 홍보비 월 30만)',
  mission: `두 가게에 직원을 몇 명 둘지 정하세요. 두 가게의 월평균 손익을 더해 ${won(HIRE_GOAL)} 이상이어야 합니다.`,
  knobs: [
    { label: '한가한 가게 직원', hint: peak(QUIET(), quietLv(0)), options: staffNames },
    { label: '바쁜 가게 직원', hint: peak(BUSY(), busyLv(0, 1)), options: staffNames },
    { label: '바쁜 가게 영업시간', options: [1, 2].map(h => ({ name: DIMS[5].levels[h].name, note: '' })) },
  ],
  start: [0, 0, 0],
  play([a, b, h]) {
    const q = shopOf(QUIET(), quietLv(a)), y = shopOf(BUSY(), busyLv(b, h + 1)), sum = q.r.monthlyNet + y.r.monthlyNet, alive = q.r.status !== 'dead' && y.r.status !== 'dead';
    return {
      ok: alive && sum >= HIRE_GOAL, score: sum, head: alive ? `두 가게 합쳐 월 ${won(sum)}` : `${q.r.status === 'dead' ? '한가한 가게' : '바쁜 가게'}가 ${(q.r.status === 'dead' ? q : y).r.bankruptAt}개월차에 문을 닫습니다`,
      why: !alive ? '인건비가 번 돈보다 커서 처음 준비한 돈이 바닥났습니다.' : sum >= HIRE_GOAL ? '목표를 채웠습니다.' : `목표 ${won(HIRE_GOAL)}에 ${won(HIRE_GOAL - sum)}이 모자랍니다.`,
      line: y.r.cashLine, shop: y, shops: [{ ...q, name: '한가한 가게' }, { ...y, name: '바쁜 가게' }, { ...y, name: '바쁜 가게' }], // shops: 고르는 칸마다 3D로 보여 줄 가게
      nums: [['한가한 가게 월 손익', won(q.r.monthlyNet)], ['바쁜 가게 월 손익', won(y.r.monthlyNet)], ['바쁜 가게 주문 / 처리', `${Math.round(y.r.peak.come)}건 / ${Math.round(y.r.peak.can)}건`], ['바쁜 가게 인건비', won(monthly(y.r, y.r.sum.labor))]],
    };
  },
  learn: '직원은 가장 바쁜 시간의 주문이 처리할 수 있는 양을 넘을 때 뽑습니다. 놓치는 손님이 없는 가게에서 사람을 늘리면 인건비만 늘어납니다.',
  source: '한 사람이 한 시간에 받는 주문 수는 게임 가정입니다. 인건비는 2026년 최저시급에 주휴수당·보험 30%를 더했습니다. 그림과 현금 그래프는 바쁜 가게입니다.',
};

// ── 인테리어 예산 (같은 돈으로 평수·좌석·마감 가운데 어디에 쓸까)
const ROOMS = [12, 18, 24], FIT_GOAL = 500 * MAN, kitchen = py => at('역삼역', { cat: 'restaurant', pyeong: py, capital: 9000 * MAN });
const fit = {
  name: '인테리어 예산', title: '같은 돈, 다른 가게', stage: '역삼역 한식 음식점, 가진 돈 9,000만 원, 대출은 가진 돈만큼까지',
  mission: `평수, 좌석 배치, 마감을 정하세요. 월평균 손익이 ${won(FIT_GOAL)} 이상이어야 합니다.`,
  knobs: [
    { label: '평수', options: ROOMS.map(py => ({ name: `${py}평`, note: `월세 ${won(kitchen(py).rent)}` })) },
    { label: '좌석 배치', options: DIMS[0].levels.map(l => ({ name: l.name, note: l.gap < 0.9 ? '테이블 사이 65cm' : l.gap > 0.9 ? '테이블 사이 120cm' : '테이블 사이 90cm' })) },
    { label: '인테리어 마감', options: DIMS[6].levels.map(l => ({ name: l.name, note: '' })) },
  ],
  start: [2, 3, 0],
  play([p, seat, fin]) {
    const ctx = kitchen(ROOMS[p]), d = build(ctx, [seat, 0, 0, 1, 1, 1, fin, 0]), s = setup(ctx, d), r = run(ctx, d);
    const nums = [['좌석', `${stats(d).seats}석`], ['개업 비용', won(s.cost)], ['대출', won(s.loan)], ['월평균 손익', s.feasible ? won(r.monthlyNet) : '열 수 없음']];
    if (!s.feasible) return { ok: false, score: 0, head: '이 돈으로는 열 수 없습니다', why: s.overBudget ? `대출이 ${won(s.loan)} 필요해 한도 ${won(ctx.loanCap)}을 넘습니다.` : s.problems[0], nums };
    return {
      ok: r.status === 'alive' && r.monthlyNet >= FIT_GOAL, score: r.monthlyNet, head: verdict(r), line: r.cashLine, shop: { ctx, d, r }, nums,
      why: `가장 바쁜 시간에 ${Math.round(r.peak.come)}팀이 오고, 자리는 ${Math.round(r.peak.seats)}팀을 받을 수 있습니다.` + (r.monthlyNet >= FIT_GOAL ? '' : ` 목표 ${won(FIT_GOAL)}에 못 미칩니다.`),
    };
  },
  learn: '넓고 자리가 많다고 더 버는 것은 아닙니다. 빽빽하게 놓으면 통로가 좁아 일이 느려지고, 넓은 가게는 월세와 공사비가 함께 늘어납니다. 바쁜 시간에 오는 손님 수에 자리를 맞춥니다.',
  guide: { title: '인테리어 읽는 법', items: ['평수가 크면 월세와 공사비가 함께 큽니다. 마감은 평당 값이라 같은 마감도 넓은 가게에서 더 비쌉니다.', '좌석을 빽빽하게 놓으면 더 앉히지만, 주 통로 1.2m와 의자 뒤 0.9m가 막히면 일이 느려집니다. 3D 가게에서 통로를 직접 확인해 보세요.', '마감 수준은 손님을 끄는 힘을 바꿉니다. 평당 120만, 200만, 300만 원 가운데 번 돈으로 갚을 수 있는 만큼만 고릅니다.'] },
  source: '집기는 실제 치수로 놓고 주통로 120cm, 의자 뒤 90cm 규칙으로 검사합니다. 마감 수준이 손님을 끄는 정도는 게임 가정입니다. 월세는 행정동 평균입니다.',
};

// ── 위기 대비, 후보지 비교, 간판 불 지키기는 고르는 방식이 달라 화면(app.js)이 따로 다룬다. 여기서는 무대와 별 기준만 정한다.
const lit = (ctx, d) => evaluate(ctx, d).cells.filter(r => r.status !== 'dead').length;
const brace = {
  kind: 'fix', name: '위기 대비', title: '약한 곳 찾기', stage: '뱅뱅사거리 커피 전문점 18평, 밤까지 영업, 가진 돈 7,000만 원', steps: 3,
  mission: '위기가 없으면 버티는 가게입니다. 하지만 위기 20개를 하나씩 따로 만나면 8개에서만 불이 켜집니다. 세 번까지 고쳐서 켜진 창을 늘리세요.',
  shop: () => { const ctx = at('뱅뱅사거리', { pyeong: 18 }); return { ctx, d: build(ctx, [1, 0, 0, 1, 1, 2, 1, 0]) }; }, lit,
  rate: n => n >= 20 ? 3 : n >= 18 ? 2 : n >= 15 ? 1 : 0, goal: '창 15개부터 ★, 18개 ★★, 20개 ★★★',
  learn: '위기 하나하나에 어디가 먼저 무너지는지 보면 가게의 약한 곳이 보입니다. 한 번에 한 가지만 바꿔야 무엇이 효과였는지 알 수 있습니다.',
  source: '위기 20개의 크기와 시기는 게임 가정입니다. 창 하나는 그 위기 하나만 겪은 36개월입니다.',
};
const town = {
  kind: 'alley', name: '후보지 비교', title: '가게 500곳', stage: '서울 다섯 동네의 상권, 가진 돈 7,000만 원', capital: 7000, spots: spots(),
  mission: '가게 500곳을 열 동네를 고르세요. 가게마다 위기 20개를 겪은 창 10,000개 가운데 3,000개 이상 불이 켜진 동네를 찾습니다. 여러 번 열어 봐도 됩니다.',
  rate: n => n >= 8000 ? 3 : n >= 5000 ? 2 : n >= 3000 ? 1 : 0, goal: '켜진 창 3,000개부터 ★, 5,000개 ★★, 8,000개 ★★★',
  learn: '같은 돈과 같은 설계라도 동네에 따라 결과가 크게 갈립니다. 후보지는 한 곳만 보지 말고 같은 조건으로 나란히 놓고 비교합니다.',
  source: '상권의 점포당 매출, 결제 1건 금액, 시간대는 서울시 상권분석서비스 2026년 2분기 자료이고, 나머지는 게임 가정입니다. 실제 성공 확률이 아닙니다.',
};
const final = {
  kind: 'duel', name: '간판 불 지키기', title: '겹쳐 오는 위기', stage: '성수역 커피 전문점 8평, 가진 돈 7,000만 원',
  mission: '싸게 파는 작은 가게입니다. 이 가게에 가장 아픈 위기가 하나씩 겹칩니다. 위기가 올 때마다 세 번까지 고쳐서 8개 이상 버티세요.',
  shop: () => { const ctx = at('성수역', { pyeong: 8 }); return { ctx, d: build(ctx, [1, 0, 0, 0, 0, 1, 0, 1]) }; },
  rate: (n, rival) => n >= rival ? 3 : n >= rival - 2 ? 2 : n >= 8 ? 1 : 0, goal: '위기 8개부터 ★, 컴퓨터 기록에 2개 차이면 ★★, 컴퓨터 기록 이상이면 ★★★',
  learn: '위기는 하나씩 오지 않고 겹쳐서 옵니다. 지금 버티는 선택이 다음 위기에서 짐이 되기도 하므로, 고칠 때마다 남은 현금을 함께 봅니다.',
  source: '컴퓨터는 매번 결과를 미리 계산해 보고, 불이 꺼졌을 때만 가장 나은 한 칸을 고르는 정해진 방식입니다.',
};

// 순서(2026-12-11 알렉스): 앞의 넷은 무료, 메뉴 트렌드·마케팅·AI 운영·출점 손익부터는 프로. 상권 분석과 간판 불 지키기를 프로 끝에 둔 것은 Claude가 정했다.
export const LEVELS = [hire, fit, brace, town, menu, ads, hours, lots, site, final];
// 가게 그림이 없는 레벨(메뉴 트렌드, 마케팅)이 3D로 보여 줄 가게. 손님 수(crowd)만 선택에 따라 달라진다.
export const DEMO = shopOf(at('성수역'));
export const demoDesign = (set = {}) => build(DEMO.ctx, BASE.map((v, i) => set[i] ?? v)); // 첫 탭의 한 장씩 넘기기에서 쓰는 3D 가게: set = { 2: 일하는 사람, 6: 마감 }

// ── 별: 통과한 선택 가운데 가장 좋은 것(1% 안쪽 동점 포함)이 ★★★, 위쪽 절반이 ★★, 나머지 통과가 ★
const combos = (n, k) => k === 0 ? [[]] : n < k ? [] : [...combos(n - 1, k - 1).map(c => [...c, n - 1]), ...combos(n - 1, k)];
export const picks = level => level.knobs.reduce((all, knob) => all.flatMap(p => (knob.pick ? combos(knob.options.length, knob.pick) : knob.options.map((_, i) => i)).map(v => [...p, v])), [[]]);
const boards = new Map();
export function stars(level, pick, r = level.play(pick)) {
  if (!r.ok) return 0;
  if (!boards.has(level)) boards.set(level, picks(level).map(p => level.play(p)).filter(x => x.ok).map(x => x.score).sort((a, b) => b - a));
  const s = boards.get(level), best = s[0];
  return Math.min(r.cap ?? 3, r.score >= best - Math.abs(best) * 0.01 ? 3 : r.score >= s[s.length >> 1] ? 2 : 1);
}
// 레벨 n(1부터)을 할 수 있는가: 앞 레벨을 별 하나 이상으로 마쳤고, 무료 레벨이거나 프로 모드를 열었을 때
export const canPlay = (got, n, pro) => (n === 1 || got[n - 2] > 0) && (n <= FREE || pro);
