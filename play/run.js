// 첫 탭의 '이곳에서 열기': 고른 조건(자치구·업태)으로 가게를 열고 한 장씩 넘긴다.
// 순서(알렉스 2026-12-11): 상권 분석과 후보지 → 메뉴 → 인테리어·집기 → 채용 → 위기 대비 → 위기 네 번(폐업 이유가 흔한 순서로) → 마케팅 → AI 운영 → 출점.
// 장은 전부 무료다(알렉스 2026-12-11 6차). 마케팅과 AI 운영 장은 고른 뒤에 PRO 안내가 붙는다(edu: 안내 글에 들어가는 말).
// 기록에서 온 것: 문을 연 지 1·3·5·10년 안에 닫은 비율, 지금 영업 중인 비율, 사건이 있던 해의 폐업 비율(permits.js).
// 설문에서 온 것: 폐업 이유의 순서와 응답 비율(WHY). 기록 속 가게가 그 이유로 닫았다는 뜻은 아니다(화면에도 적는다).
// 게임 규칙(기록이 아님): '내 가게 자리'. 같은 조건의 가게 100곳을 튼튼한 순서로 세웠을 때 내 가게가 몇 번째인지다.
//   50번째에서 시작해 선택마다 앞뒤로 움직이고, 기록에서 닫은 만큼 뒤에서부터 불이 꺼진다. 실제 생존 확률이 아니다.
// 선택의 좋고 나쁨과 이유는 Claude가 쓴 개념 설명이다(숫자를 맞히는 문제가 아니다, 알렉스 2026-12-11). 실행 중 AI 호출 없음.
import { PERMITS as P } from './permits.js';
import { NOW, num, share, happened } from './life.js';

// 폐업 이유: 중소기업중앙회 '2025년 폐업 소상공인 실태조사'(2025-03-19 발표, 2021년 이후 폐업한 소상공인 820곳, 복수응답).
// 폐업 사유 1위 '수익성 악화, 매출 부진'(86.7%)의 원인을 많이 꼽은 순서다. 다섯째는 숙박·음식점업 응답만 따로 낸 값이다.
export const WHY_SOURCE = '중소기업중앙회 ‘2025년 폐업 소상공인 실태조사’(폐업 소상공인 820곳, 복수응답)';
export const WHY = [
  { name: '손님 감소', full: '내수 부진에 따른 고객 감소', rate: 52.2 },
  { name: '인건비 상승', full: '인건비 상승', rate: 49.4 },
  { name: '원재료비 부담', full: '물가 상승으로 인한 원재료비 부담 증가', rate: 46.0 },
  { name: '임대료 등 고정비', full: '임대료 등 고정비용 상승', rate: 44.6 },
  { name: '플랫폼 수수료·광고비', full: '배달앱 같은 온라인 플랫폼의 수수료·광고비 부담', rate: 35.6, only: '숙박·음식점업' },
];
// 업종(permits.js의 group)에 맞춰 선택지 글에 들어가는 말. staple: 대표 메뉴, gear: 매일 쓰는 집기(Claude가 쓴 예시)
const KIT = {
  food: { staple: '대표 메뉴 두세 가지', gear: '화구, 냉장고, 환기 설비' },
  cafe: { staple: '커피와 대표 음료 한두 가지', gear: '커피 머신, 그라인더, 제빙기' },
  bakery: { staple: '매일 굽는 대표 빵 몇 가지', gear: '오븐, 발효기, 반죽기' },
  quick: { staple: '가장 잘 나가는 품목 몇 가지', gear: '냉장 진열대, 계산대' },
};
export const fill = (text, group) => text.replace(/\{(staple|gear)\}/g, (_, k) => (KIT[group] || KIT.food)[k]);

export const START = 50, BEST = -8, FINE = -2, POOR = 8; // 자리가 움직이는 칸 수(작을수록 앞자리)
// guard: 이 선택이 대비하는 폐업 이유(WHY의 자리). lv: 3D 가게에 반영할 설계 칸 [자리, 값](levels.js BASE의 2 = 일하는 사람, 6 = 마감), crowd: 3D 가게에 보이는 손님 수
// 나중에 붙일 것(알렉스 2026-12-11): 마케팅 장에 메타 광고, 인플루언서 마케팅(인플루언서를 찾고 고르는 법). PRO에 직원 AI·마케팅·메뉴 트렌드 교육 내용을 더 붙인다.
export const STEPS = [
  { id: 'site', topic: '상권 분석과 후보지 비교', when: '개업 전', guard: [3], more: 'calc', ask: '어느 상권의 어느 자리에 여시겠습니까?', learn: '자리는 한 번 정하면 바꾸기 가장 어려운 선택입니다. 상권마다 지나는 사람과 경쟁 가게가 다르니, 후보지의 월세, 지나는 사람, 경쟁 가게를 같은 표에 놓고 견줍니다.', options: [
    { text: '사람이 가장 많이 지나는 큰길가를 잡는다', move: FINE, crowd: 6, why: '손님은 많지만 월세도 가장 높습니다. 매출에서 월세가 차지하는 몫을 먼저 따져야 합니다.' },
    { text: '후보지 세 곳을 같은 표에 놓고 월세, 지나는 사람, 경쟁 가게를 견준다', move: BEST, crowd: 5, why: '같은 기준으로 견줘야 월세가 싼 이유와 비싼 이유가 보입니다.' },
    { text: '마음에 드는 동네에서 먼저 나온 자리를 계약한다', move: POOR, crowd: 2, why: '견줄 대상이 없으면 그 월세가 싼지 비싼지 알 수 없습니다.' }] },
  { id: 'menu', topic: '메뉴', when: '개업 준비', guard: [0, 2], more: 'trend', ask: '메뉴판을 어떻게 짜시겠습니까?', learn: '대표 메뉴는 손님이 다시 오는 이유이고, 메뉴 가짓수는 재료비를 정합니다. 유행 메뉴는 손님을 부르지만 오래가지 않으니 기간을 정해 팔아 보고 남길지 정합니다.', options: [
    { text: '지금 유행하는 메뉴로 메뉴판을 채운다', move: POOR, crowd: 6, why: '유행이 지나면 가게에 남는 것이 없습니다. 같은 유행을 보고 연 가게들과 손님을 나눠야 합니다.' },
    { text: '손님이 찾을 만한 메뉴를 빠짐없이 넣는다', move: FINE, crowd: 4, why: '고를 것은 많아집니다. 다만 재료 가짓수가 늘어 버리는 재료와 손이 함께 늘어납니다.' },
    { text: '{staple}에 힘을 싣고, 유행 메뉴 하나를 기간을 정해 팔아 본다', move: BEST, crowd: 5, why: '대표 메뉴가 재료와 손을 잡아 주고, 유행 메뉴는 작게 팔아 보면 우리 손님이 찾는지 알 수 있습니다.' }] },
  { id: 'fit', topic: '인테리어·집기 예산', when: '개업 준비', guard: [3], ask: '가진 돈을 인테리어와 집기({gear})에 어떻게 나누시겠습니까?', learn: '인테리어에 쓴 돈은 가게를 닫을 때 돌려받지 못합니다. 매일 쓰는 집기와 손님 눈에 닿는 곳을 먼저 정하고, 자리 잡을 때까지 쓸 운영비를 떼어 둡니다.', options: [
    { text: '가진 돈을 거의 다 써서 마감도 집기도 가장 좋은 것으로 한다', move: POOR, crowd: 4, lv: [6, 2], why: '첫인상은 좋지만, 자리 잡는 몇 달 동안 버틸 돈이 남지 않습니다. 빌린 돈이면 이자가 고정비에 더해집니다.' },
    { text: '마감도 집기도 가장 싼 것으로 맞춘다', move: FINE, crowd: 3, lv: [6, 0], why: '돈은 남습니다. 다만 {gear}처럼 매일 쓰는 집기가 멈추면 장사가 멈춥니다.' },
    { text: '매일 쓰는 집기와 손님 눈에 닿는 곳에 먼저 쓰고, 몇 달 치 운영비를 남긴다', move: BEST, crowd: 5, lv: [6, 1], why: '쓰는 곳과 아끼는 곳을 나누면 같은 돈으로 첫인상, 멈추지 않는 주방, 버틸 돈을 함께 챙깁니다.' }] },
  { id: 'hire', topic: '직원 채용', when: '문을 여는 달', guard: [1], ask: '직원을 언제, 몇 명 뽑으시겠습니까?', learn: '사람은 가장 바쁜 시간의 주문 수에 맞춥니다. 한가한 시간까지 채운 인건비는 그대로 적자입니다.', options: [
    { text: '가장 바쁜 시간에 줄이 생기는지 보고, 그 시간만큼 뽑는다', move: BEST, crowd: 5, lv: [2, 1], why: '줄이 생기는 시간에만 사람을 더하면 놓치는 손님과 남는 인건비가 함께 줄어듭니다.' },
    { text: '문을 열기 전에 넉넉히 뽑아 둔다', move: POOR, crowd: 2, lv: [2, 2], why: '손님 수가 정해지기 전에 인건비가 먼저 고정됩니다.' },
    { text: '끝까지 혼자 한다', move: FINE, crowd: 6, lv: [2, 0], why: '인건비는 없습니다. 다만 줄이 길어지면 손님이 돌아가고, 사장이 아프면 가게가 멈춥니다.' }] },
  { id: 'brace', topic: '위기 대비', when: '장사가 되기 시작한 때', guard: [0], ask: '장사가 잘된 달에 남은 돈을 어디에 두시겠습니까?', learn: '위기는 날짜를 알려 주지 않습니다. 손님이 줄어도 나가는 돈(월세, 인건비, 이자)으로 몇 달을 버틸 수 있는지 세어 둡니다.', options: [
    { text: '2호점 보증금으로 쓴다', move: POOR, crowd: 4, why: '한 곳이 흔들릴 때 두 곳의 고정비가 함께 나갑니다.' },
    { text: '몇 달 치 월세와 인건비를 따로 떼어 둔다', move: BEST, crowd: 4, why: '매출이 끊긴 달을 넘길 돈이 있어야 다음 선택을 할 수 있습니다.' },
    { text: '대출을 먼저 갚는다', move: FINE, crowd: 4, why: '이자는 줄지만 손에 쥔 돈도 줄어듭니다. 갚더라도 버틸 돈은 남겨야 합니다.' }] },
  { id: 'ads', topic: '마케팅', when: '위기를 넘긴 뒤', edu: '마케팅', guard: [0, 4], more: 'trend', ask: '홍보에 쓸 돈이 조금 있습니다. 어디에 쓰시겠습니까?', learn: '새 손님 한 명을 데려오는 돈은 왔던 손님을 다시 오게 하는 돈보다 큽니다. 광고와 플랫폼 수수료는 얼마를 써서 몇 명이 왔는지 세면서 씁니다.', options: [
    { text: '지도와 리뷰에 가게 정보를 채우고, 온 손님이 다시 오게 하는 데 쓴다', move: BEST, crowd: 5, why: '검색하는 손님이 처음 보는 곳이 지도와 리뷰입니다. 다시 오는 손님이 늘면 광고비 없이도 매출이 유지됩니다.' },
    { text: '할인 행사를 크게 한다', move: FINE, crowd: 6, why: '줄은 생깁니다. 다만 할인 때 온 손님이 제값에 다시 오는지는 따로 봐야 합니다.' },
    { text: '광고를 맡기고 결과는 묻지 않는다', move: POOR, crowd: 3, why: '몇 명이 왔는지 모르면 그 돈이 광고비인지 그냥 나간 돈인지 알 수 없습니다.' }] },
  { id: 'hours', topic: 'AI 운영', when: '일이 손에 익은 때', edu: 'AI', guard: [1], more: 'ai', ask: '발주, 장부, 홍보 글이 매일 밤 일로 남습니다. 어떻게 하시겠습니까?', learn: '반복하는 일은 AI에게 맡길 수 있습니다. 무엇을, 어떤 자료로, 어떤 모양으로 받을지 정해 주고 결과는 사람이 확인합니다.', options: [
    { text: '직원을 한 명 더 뽑아 맡긴다', move: FINE, crowd: 5, lv: [2, 2], why: '일은 덜지만 인건비가 매달 고정으로 늘어납니다.' },
    { text: '영업이 끝난 뒤 사장이 다 한다', move: POOR, crowd: 4, why: '사장의 시간이 가게에서 가장 비싼 자원입니다. 밤마다 쓰면 메뉴와 손님을 볼 시간이 없습니다.' },
    { text: '반복하는 일 하나를 골라 AI에게 맡기고, 결과는 직접 확인한다', move: BEST, crowd: 5, why: '하나씩 맡겨 보면 어디까지 믿고 맡길 수 있는지 알게 됩니다.' }] },
  { id: 'lots', topic: '출점 손익과 상권 분석', when: '가게가 자리를 잡은 때', guard: [3], more: 'calc', ask: '두 번째 매장을 낼 기회가 왔습니다. 어떻게 정하시겠습니까?', learn: '출점은 고정비를 한 벌 더 지는 일입니다. 새 상권의 손님과 경쟁 가게를 첫 매장과 같은 표로 견주고, 매장마다 손익분기를 따로 셉니다.', options: [
    { text: '첫 매장이 잘되니 같은 방식으로 서둘러 연다', move: POOR, crowd: 6, why: '첫 매장이 잘된 까닭이 자리인지 메뉴인지 모르면 같은 결과가 나오지 않습니다. 흔들리면 두 곳의 고정비가 함께 나갑니다.' },
    { text: '새 상권을 첫 매장과 같은 표로 견주고, 새 매장만의 손익분기를 따로 계산한다', move: BEST, crowd: 5, why: '매장마다 따로 세야 어느 매장이 벌고 어느 매장이 까먹는지 보입니다.' },
    { text: '출점하지 않고 첫 매장만 지킨다', move: FINE, crowd: 4, why: '더 지는 고정비는 없습니다. 다만 매출이 한 자리에만 걸려 있습니다.' }] },
];
const ORDER = ['site', 'menu', 'fit', 'hire', 'brace', 0, 1, 2, 3, 'ads', 'hours', 'lots']; // 숫자는 위기 장: P.spans의 자리이자 WHY의 순위

// 장 목록. left: 그 장이 끝났을 때 100곳 가운데 불이 켜진 가게 수(기록), from: 그 앞 장까지 켜져 있던 수
export function pages(s) {
  const list = ORDER.flatMap(x => typeof x === 'string' ? [{ type: 'pick', step: STEPS.find(t => t.id === x) }]
    : s.within[2 * x] ? [{ type: 'record', why: x, years: P.spans[x], total: s.within[2 * x], closed: s.within[2 * x + 1], left: 100 - Math.round(100 * s.within[2 * x + 1] / s.within[2 * x]) }] : []);
  let lit = 100; for (const p of list) if (p.type === 'record') { p.from = lit; lit = p.left = Math.min(lit, p.left); }
  return [...list, { type: 'end', from: lit, left: Math.min(lit, Math.round(100 * s.alive / s.total)), total: s.total, alive: s.alive }];
}
export const seat = moves => Math.max(1, Math.min(100, START + moves.reduce((a, b) => a + b, 0))); // 내 가게 자리(1이 가장 튼튼)
export const grade = move => move === BEST ? '가장 좋은 선택입니다' : move === FINE ? '나쁘지 않은 선택입니다' : '아쉬운 선택입니다';

export const events = s => happened(s).filter(r => 'prior' in r); // 사건이 있던 해의 폐업 비율(결말 장에서 한꺼번에 본다)

// 선택 장 머리에 붙는 기록 한 줄(없으면 빈 글). label: '마포구 카페' 같은 조건 이름
export function fact(id, s, label) {
  const worst = events(s).reduce((a, r) => !a || r.rate > a.rate ? r : a, null);
  return {
    site: `${label}: 지금까지 ${num(s.total)}곳이 문을 열었고, 지금 ${num(s.alive)}곳(${share(s.alive, s.total)})이 영업 중입니다.`,
    menu: s.open[NOW - 1] ? `${NOW - 1}년 한 해에 같은 조건으로 ${num(s.open[NOW - 1])}곳이 새로 문을 열었습니다.` : '',
    brace: worst ? `기록에서 이 조건의 가게가 가장 많이 문을 닫은 때는 ${worst.name}입니다. ${worst.text}(${share(worst.rate, 1)}).` : '',
    ads: s.close[NOW - 1] ? `${NOW - 1}년 한 해에 같은 조건의 가게 ${num(s.close[NOW - 1])}곳이 문을 닫았습니다.` : '',
  }[id] || '';
}
// 위기 장에 붙는 기록 한 줄: 인건비 장에는 최저임금이 크게 오른 해, 원재료비 장에는 물가가 급등한 해(없으면 빈 글)
export function shock(why, s) {
  const r = events(s).find(e => e.name.includes(['', '최저임금', '물가'][why] || '\0'));
  return r ? `${r.name}: ${r.text}(${share(r.rate, 1)}).` : '';
}
