// 둘째 탭 'N분의 1'과 첫 탭 깔때기의 계산. 서울 외식업 인허가 기록(permits.js) 한 건을 뽑아 그 가게의 한살이를 쓴다.
// 기록에서 온 것: 가게 번호가 가리키는 업태·개업 연도·폐업 연도(또는 영업 중), 자치구(그 해 그 업태가 문을 연 자치구 비율로 뽑음), 모든 통계 문장.
// 지어낸 것: 가게 이름, 달(月), 크기, 대표 메뉴, 사연. 시대 사건은 실제 있었던 일이고, 그 일이 '이 가게'에 미친 영향은 지어냈다.
// 번호가 같으면 늘 같은 가게와 같은 글이 나온다. 실행 중 AI 호출 없음. 참고한 것은 1in8b.life의 '기록 → 통계 → 돌아보며' 순서뿐이고 글은 새로 썼다.
import { PERMITS as P } from './permits.js';
import { drawLogo, RATIO } from './logo.js';

export const TRIES = P.total >= 1e6 ? '백만' : P.total.toLocaleString('ko-KR'); // 둘째 탭과 공유 카드의 이름 'TRIES번의 도전'. 기록이 100만 건을 넘으면 '백만번의 도전'이 된다(알렉스 2026-12-11)
export const SEOUL = P.seoul ?? P.gus.length, WHERE = P.gus.length > SEOUL ? '서울과 경기 일곱 도시' : '서울'; // 자치구 목록의 앞 SEOUL개가 서울이고, 그 뒤는 둘째 탭에만 쓰는 경기 도시다(알렉스 2026-12-11)
export const N = P.total, ALIVE = P.alive, NOW = +P.asOf.slice(0, 4), NOW_MONTH = +P.asOf.slice(5, 7);
export const num = n => Math.round(n).toLocaleString('ko-KR');
export const share = (a, b, digits = 1) => (b ? a / b * 100 : 0).toFixed(digits) + '%';
const rng = seed => () => { let t = seed += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const jong = w => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0; };
const j = (w, a, b) => w + (jong(w) ? a : b); // j('김밥', '을', '를')

// ── 조건에 맞는 기록만 추린다(첫 탭). gu: 자치구 번호, group: 'food' 같은 묶음, kind: 업태 번호. 안 고른 것은 서울 전체이고, all이면 경기 도시까지 넣는다(둘째 탭).
export function slice({ gu = -1, group = '', kind = -1, all = false } = {}) {
  const open = {}, close = {}, within = Array(P.spans.length * 2).fill(0); let total = 0, shut = 0;
  for (let g = 0; g < P.gus.length; g++) if (gu < 0 ? all || g < SEOUL : g === gu) for (let k = 0; k < P.kinds.length; k++) {
    if (kind >= 0 ? k !== kind : group && P.kinds[k].group !== group) continue;
    for (const [y, n] of P.opened[g][k]) { open[y] = (open[y] || 0) + n; total += n; }
    for (const [y, n] of P.closed[g][k]) { close[y] = (close[y] || 0) + n; shut += n; }
    P.within[g][k].forEach((v, i) => within[i] += v);
  }
  return { total, alive: total - shut, open, close, within };
}
const CITY = slice({ all: true });
// 그 해 첫날에 영업 중이던 가게 수(폐업일이 없는 31곳은 닫은 해를 몰라 계속 연 것으로 센다)
const stock = (s, year) => Object.entries(s.open).reduce((a, [y, n]) => a + (y < year ? n : 0), 0) - Object.entries(s.close).reduce((a, [y, n]) => a + (y > 1 && y < year ? n : 0), 0);

// 실제 있었던 일. bad: 가게에 어려웠던 일. only: 그 업태에만 쓴다. pass: 지나간 이야기, fall: 그 일로 문을 닫는 이야기(둘 다 지어낸 사연)
const EVENTS = [
  { y: 1973, to: 1974, name: '1차 석유파동', bad: 1, pass: '연탄과 밀가루 값이 뛰어 한 달 사이에 가격표를 두 번 고쳐 썼습니다.', fall: '연탄값과 재료값이 한꺼번에 뛰었습니다. 값을 올리자 손님이 줄었고, 올리지 않은 달에는 팔수록 손해였습니다.' },
  { y: 1974, name: '지하철 1호선 개통', pass: '역이 생긴 쪽으로 사람들의 발길이 옮겨 가는 것을 가게 문 앞에서 지켜봤습니다.' },
  { y: 1979, to: 1980, name: '2차 석유파동', bad: 1, pass: '재료값이 다시 뛰었고 손님들의 주문이 조심스러워졌습니다.', fall: '재료값은 뛰는데 손님들은 주문을 줄였습니다. 외상 장부만 두꺼워졌습니다.' },
  { y: 1982, name: '야간 통행금지 해제', pass: '자정이면 닫던 문을 처음으로 새벽까지 열어 두었습니다.' },
  { y: 1988, name: '서울올림픽', pass: '경기가 있는 저녁이면 손님들이 가게 TV 앞으로 모였습니다.' },
  { y: 1997, to: 1998, name: '외환위기', bad: 1, pass: '회식이 끊기고 점심값을 아끼는 손님이 늘었습니다. 값을 내리고 반찬 가짓수를 줄여 버텼습니다.', fall: '단골 회사 두 곳이 차례로 문을 닫았습니다. 점심 손님이 절반으로 줄었고, 대출 이자는 두 배가 됐습니다.' },
  { y: 2002, name: '한일 월드컵', pass: '경기가 있는 날에는 거리 응원을 마친 손님들이 밤늦게 몰려왔습니다.' },
  { y: 2003, to: 2004, name: '카드 대란', bad: 1, pass: '손님들이 지갑을 닫았습니다. 저녁 매출이 반년 가까이 돌아오지 않았습니다.', fall: '카드를 긁던 손님들이 발길을 끊었습니다. 사장의 카드 대출도 한도가 줄었습니다.' },
  { y: 2004, name: '주5일 근무 시작', pass: '토요일 손님의 얼굴이 직장인에서 가족으로 바뀌었습니다.' },
  { y: 2008, to: 2009, name: '세계 금융위기', bad: 1, pass: '회식 예약이 먼저 끊겼습니다. 메뉴를 줄이고 가장 잘 팔리는 것만 남겼습니다.', fall: '예약 장부가 비었습니다. 재료값은 환율을 따라 올랐고, 값을 올릴 수는 없었습니다.' },
  { y: 2010, to: 2013, name: '배달 앱 등장', pass: '전단지 대신 배달 앱에 가게를 올렸습니다. 주문은 늘었고 수수료가 새로 생겼습니다.' },
  { y: 2015, name: '메르스', bad: 1, pass: '한 달 넘게 거리가 비었습니다. 그 여름 매출은 장부에서 가장 낮은 줄로 남았습니다.', fall: '한 달 넘게 거리가 비었습니다. 여름 장사로 한 해를 버티던 가게에는 그 한 달이 컸습니다.' },
  { y: 2016, name: '청탁금지법 시행', bad: 1, only: ['korean', 'japanese'], pass: '접대 자리 예약이 줄어 저녁 코스의 값을 다시 짰습니다.', fall: '저녁 접대 예약이 끊겼습니다. 방을 채우던 손님들이 돌아오지 않았습니다.' },
  { y: 2018, to: 2019, name: '최저임금 16.4% 인상', bad: 1, pass: '근무표를 다시 짰습니다. 직원이 서던 시간에 사장이 섰습니다.', fall: '근무표를 다시 짜도 인건비가 맞지 않았습니다. 사장이 하루 열네 시간을 서도 남는 돈이 없었습니다.' },
  { y: 2020, to: 2021, name: '코로나19', bad: 1, pass: '밤 아홉 시면 불을 꺼야 했고, 손님을 받을 수 있는 시간과 자리가 줄었습니다. 포장과 배달로 그 두 해를 넘겼습니다.', fall: '밤 아홉 시면 불을 꺼야 했고, 손님을 받을 수 있는 시간과 자리가 줄었습니다. 월세는 그대로였습니다.' },
  { y: 2022, to: 2024, name: '물가와 금리 인상', bad: 1, pass: '식재료 견적서와 대출 이자가 같은 달에 올랐습니다. 가격표를 고쳐 적으며 단골의 얼굴을 살폈습니다.', fall: '식재료 견적서와 대출 이자가 같은 달에 올랐습니다. 가격을 올리자 손님이 줄었고, 버틸 돈이 먼저 바닥났습니다.' },
];

const KIND = { // 지어낸 사연의 재료. sig: 대표 메뉴, rise: 자리 잡는 이야기, hard: 그 업태의 어려움
  korean: { suffix: ['식당', '집', '회관', '밥상'], sig: ['된장찌개', '김치찌개 백반', '제육볶음', '설렁탕', '순두부'], rise: s => [`점심에 내던 ${j(s.sig, '이', '가')} 먼저 알려졌습니다. 근처 사무실 사람들이 장부에 이름을 적어 두고 먹었습니다.`, '반찬은 아침마다 새로 무쳤습니다. 반찬만 더 달라는 손님이 늘 때마다 원가를 다시 계산했습니다.'], hard: ['배추값이 오른 해에는 김치를 담글 때마다 손해를 봤습니다.', '점심에는 줄을 섰지만 저녁에는 테이블이 비었습니다.'] },
  snackbar: { suffix: ['분식', '김밥', '만두'], sig: ['떡볶이', '김밥', '라면', '순대', '쫄면'], rise: s => [`학교가 끝나는 오후 네 시가 가장 바빴습니다. ${s.sig} 값은 학생들 용돈에 맞췄습니다.`, '포장해 가는 손님이 늘어 아침마다 재료를 두 번 받았습니다.'], hard: ['한 접시 값이 싸서, 재료값이 오르면 남는 돈이 먼저 사라졌습니다.', '근처 학교의 학생 수가 해마다 줄었습니다.'] },
  western: { suffix: ['레스토랑', '그릴', '키친'], sig: ['돈가스', '함박스테이크', '오므라이스', '파스타'], rise: s => [`주말이면 ${j(s.sig, '을', '를')} 먹으러 온 가족 손님이 창가 자리부터 채웠습니다.`, '수프와 빵을 먼저 내는 순서를 지켰습니다. 생일과 기념일 예약이 달력에 적혔습니다.'], hard: ['유행하는 메뉴가 바뀔 때마다 메뉴판을 새로 찍어야 했습니다.', '한 테이블이 오래 앉아 있어 하루에 받을 수 있는 손님 수가 정해져 있었습니다.'] },
  chinese: { suffix: ['반점', '각', '루', '원'], sig: ['짜장면', '짬뽕', '탕수육', '볶음밥'], rise: s => ['배달 오토바이 한 대가 동네 골목을 다 외웠습니다. 이삿날과 졸업식 날에는 전화가 끊이지 않았습니다.', `${s.sig} 맛이 알려져 점심에는 모르는 사람끼리 한 상에 앉았습니다.`], hard: ['배달하던 직원이 그만두면 그날 매출의 절반이 사라졌습니다.', '밀가루와 식용유 값이 오를 때마다 한 그릇 값을 올릴지 망설였습니다.'] },
  japanese: { suffix: ['스시', '횟집', '초밥', '수산'], sig: ['모둠회', '초밥', '회덮밥', '매운탕'], rise: s => ['새벽마다 수산시장에 나가 그날 쓸 생선을 직접 골랐습니다.', `회식 예약이 들어오면 방 두 칸의 문을 떼어 한 방으로 만들었습니다. ${j(s.sig, '이', '가')} 가장 많이 나갔습니다.`], hard: ['팔리지 않은 생선은 다음 날 쓸 수 없어 그대로 손실이 됐습니다.', '수산물값이 오른 해에는 한 접시를 팔아도 남는 것이 없었습니다.'] },
  chicken: { suffix: ['호프', '통닭', '치킨'], sig: ['후라이드', '양념통닭', '생맥주', '골뱅이무침'], rise: s => ['큰 경기가 있는 날에는 TV 앞자리부터 예약이 찼습니다.', `퇴근 시간이면 근처 회사 사람들이 2차로 들렀습니다. ${s.sig} 주문이 가장 많았습니다.`], hard: ['같은 골목에 치킨집이 세 곳으로 늘었습니다.', '닭값과 식용유값이 함께 오른 해가 있었습니다.'] },
  pub: { suffix: ['주점', '포차', '소주방'], sig: ['파전', '어묵탕', '두부김치', '계란말이'], rise: s => [`비 오는 날이면 ${s.sig} 주문이 평소의 두 배였습니다.`, '단골들은 자리에 앉기도 전에 늘 마시던 것을 먼저 받았습니다.'], hard: ['손님은 밤 열 시가 넘어야 찼고, 문을 닫으면 새벽이었습니다.', '회식이 줄면서 평일 매출이 눈에 띄게 빠졌습니다.'] },
  fast: { suffix: ['버거', '토스트', '핫도그'], sig: ['햄버거', '토스트', '핫도그', '감자튀김'], rise: s => ['출근 시간 30분 동안 하루 매출의 3분의 1이 나왔습니다.', `${s.sig} 세트를 만든 뒤로 계산이 빨라졌습니다.`], hard: ['큰 브랜드 매장이 같은 사거리에 들어왔습니다.', '싸게 파는 만큼 많이 팔아야 했고, 시급이 오를 때마다 계산이 달라졌습니다.'] },
  etcfood: { suffix: ['식당', '키친', '상회'], sig: ['오늘의 메뉴', '도시락', '국수', '덮밥'], rise: s => [`메뉴를 두 번 바꾼 끝에 ${s.sig} 하나로 자리를 잡았습니다.`, '점심 한 시간 동안 같은 자리에 손님이 세 번 바뀌었습니다.'], hard: ['무엇을 파는 집인지 한마디로 설명하기 어려웠습니다.', '단골은 생겼지만 새 손님이 늘지 않았습니다.'] },
  cafe: { suffix: ['커피', '카페', '커피집'], sig: ['아메리카노', '라테', '핸드드립 커피', '당근케이크'], rise: s => ['아침 여덟 시면 줄이 생겼습니다. 이름을 묻지 않아도 주문을 아는 손님이 늘었습니다.', `창가 자리는 늘 먼저 찼습니다. ${j(s.sig, '이', '가')} 가장 많이 나갔습니다.`], hard: ['걸어서 3분 안에 카페가 일곱 곳으로 늘었습니다.', '한 잔을 시키고 네 시간 앉아 있는 손님을 내보낼 수 없었습니다.'] },
  dabang: { suffix: ['다방', '다실'], sig: ['쌍화차', '모닝커피', '율무차', '냉커피'], rise: s => [`아침이면 근처 사무실로 ${s.sig} 배달이 나갔습니다.`, '약속 장소로 다방 이름을 대는 사람이 많았습니다. 전화기 옆 자리가 가장 먼저 찼습니다.'], hard: ['자판기 커피와 커피 전문점이 늘면서 낮 손님이 줄었습니다.', '오래 앉아 있는 단골은 많았지만 찻값은 그대로였습니다.'] },
  bakery: { suffix: ['제과', '베이커리', '빵집', '당'], sig: ['단팥빵', '소보로빵', '식빵', '생크림 케이크'], rise: s => [`새벽 네 시에 불을 켜고 첫 판을 구웠습니다. 문을 열기 전에 ${s.sig} 냄새가 골목에 먼저 나갔습니다.`, '크리스마스 전날에는 케이크 예약만으로 하루가 갔습니다.'], hard: ['큰 프랜차이즈 빵집이 길 건너에 문을 열었습니다.', '버터와 밀가루 값이 오른 해에는 식빵 값을 두 번 고쳐 적었습니다.'] },
  quick: { suffix: ['마트', '스낵', '상회'], sig: ['컵라면', '김밥', '어묵', '커피'], rise: s => [`계산대 옆 조리대에서 ${j(s.sig, '을', '를')} 팔았습니다. 지나가다 들르는 손님이 대부분이었습니다.`, '출퇴근 시간에 손님이 몰리고 낮에는 한가했습니다.'], hard: ['같은 길에 비슷한 매장이 하나 더 생겼습니다.', '하루 종일 문을 열어 두는 인건비가 가장 큰 돈이었습니다.'] },
};
const PREFIX = [[1990, ['고향', '은하', '중앙', '만복', '은성', '동해', '진미', '삼거리', '한강', '남산', '형제', '오복', '제일', '우정', '평화']], [2010, ['소문난', '할매', '이모네', '우리', '옛날', '골목', '보람', '다정', '서울', '길목']], [9999, ['봄날', '달빛', '모퉁이', '첫눈', '온기', '오늘', '낮잠', '보통', '동네', '느린']]];
const OLD = Object.entries(CITY.open).reduce((a, [y, n]) => a + (y < 1960 ? n : 0), 0); // 1960년보다 앞선 날짜로 적힌 기록 수
const ERA = [ // 개업하던 무렵(실제 있었던 일)
  [1960, y => `대장에는 ${y}년으로 적혀 있습니다. 1960년보다 앞선 기록은 ${OLD}건뿐이라, 날짜가 정확한지는 확인할 수 없습니다.`],
  [1970, () => '쌀이 모자라 나라에서 분식을 권하던 때였고, 1963년에 처음 나온 라면이 식탁에 오르기 시작한 1960년대입니다.'],
  [1980, () => '1970년대입니다. 1974년에 지하철 1호선이 다니기 시작했고, 석유파동이 두 번 있었습니다.'],
  [1988, () => '1980년대입니다. 1982년 1월에 야간 통행금지가 풀려 밤 장사가 길어졌습니다.'],
  [1997, () => '1988년 서울올림픽과 1989년 해외여행 자유화가 있었던 시기입니다.'],
  [2000, () => '1997년 11월 나라가 IMF에 구제금융을 신청한 무렵입니다.'],
  [2008, () => '2002년 월드컵이 있었고, 2004년부터 주5일 근무가 차례로 시작된 시기입니다.'],
  [2015, () => '2008년 세계 금융위기가 있었고, 스마트폰과 배달 앱이 주문하는 방식을 바꾸기 시작한 시기입니다.'],
  [2020, () => '2015년 메르스와 2018년 최저임금 16.4% 인상이 있었던 시기입니다.'],
  [2023, () => '코로나19로 영업시간과 모임 인원이 제한되던 때입니다.'],
  [9999, () => '거리두기는 끝났고, 금리와 식재료값과 전기·가스 요금이 함께 오른 뒤입니다.'],
];
const WHO = ['스물아홉, 남의 가게에서 9년을 일한 뒤였습니다.', '마흔둘, 다니던 회사를 그만둔 지 석 달 만이었습니다.', '쉰하나, 모아 둔 돈에 대출을 얹었습니다.', '서른넷, 부부가 번갈아 가게를 보기로 했습니다.', '서른일곱, 형제가 돈을 반씩 냈습니다.', '예순, 평생 해 보고 싶던 일이었습니다.', '스물여섯, 부모님 집 보증금을 빌렸습니다.', '마흔여덟, 두 번째 가게였습니다. 첫 가게는 3년 만에 접었습니다.'];
const TOKEN = [ // [처음, 문을 닫을 때, 지금도 열려 있을 때]
  ['개업 날 받은 화분을 창가에 놓았습니다.', '개업 날 받은 화분은 마지막 날까지 창가에 있었습니다. 집으로 가져갔습니다.', '개업 날 받은 화분은 지금도 창가에서 자랍니다.'],
  ['첫 손님이 낸 지폐를 계산대 유리 밑에 끼워 두었습니다.', '계산대 유리 밑에 끼워 둔 첫 손님의 지폐를 마지막에 꺼냈습니다.', '첫 손님이 낸 지폐는 지금도 계산대 유리 밑에 있습니다.'],
  ['가격표는 사장이 손으로 썼습니다.', '손으로 쓴 가격표는 떼어서 서랍에 넣었습니다. 버리지 못했습니다.', '손으로 쓴 첫 가격표는 액자에 넣어 벽에 걸어 두었습니다.'],
  ['개업 날 가게 앞에서 가족사진을 찍었습니다.', '개업 날 찍은 가족사진 속 간판은 이제 그 자리에 없습니다.', '개업 날 찍은 가족사진이 주방 문 옆에 붙어 있습니다.'],
  ['열쇠는 두 벌을 만들어 하나는 집에 두었습니다.', '열쇠 두 벌을 건물 주인에게 돌려주었습니다.', '집에 둔 열쇠 한 벌은 한 번도 쓸 일이 없었습니다.'],
];
const span = m => m < 1 ? '한 달을 채우지 못한 채' : m < 12 ? `${m}개월` : m % 12 ? `${Math.floor(m / 12)}년 ${m % 12}개월` : `${m / 12}년`;

// ── 번호 한 개가 기록 한 건이다. 번호가 업태 순서로 몰리지 않게 자리만 섞는다(N과 서로소인 수를 곱함: 번호와 기록이 일대일).
const gcd = (a, b) => b ? gcd(b, a % b) : a;
let STEP = 482711; while (gcd(STEP, N) > 1) STEP++;
export function store(no) {
  let left = (no % N) * STEP % N, kind = 0, oy = 0, cy = 0;
  find: for (; kind < P.kinds.length; kind++) for (let c = P.cells[kind], i = 0; i < c.length; i += 3) { if (left < c[i + 2]) { oy = c[i]; cy = c[i + 1]; break find; } left -= c[i + 2]; }
  const r = rng(no), pick = list => list[Math.floor(r() * list.length)], K = KIND[P.kinds[kind].id];
  // 자치구: 그 해 그 업태가 문을 연 자치구 비율대로
  const w = P.gus.map((_, g) => (P.opened[g][kind].find(([y]) => y === oy) || [0, 0])[1]); let at = r() * w.reduce((a, b) => a + b, 0), gu = 0;
  while (gu < w.length - 1 && (at -= w[gu]) >= 0) gu++;
  const alive = cy === 0, lost = cy === 1; // lost: 폐업했지만 날짜가 기록에 없음
  const om = oy === NOW ? 1 + Math.floor(r() * NOW_MONTH) : 1 + Math.floor(r() * 12);
  const cm = alive ? NOW_MONTH : cy === oy ? om + Math.floor(r() * (13 - om)) : 1 + Math.floor(r() * 12);
  const end = alive ? NOW : lost ? oy : cy, months = Math.max(0, (end - oy) * 12 + cm - om);
  const sig = pick(K.sig), name = pick(PREFIX.find(([y]) => oy < y)[1]) + (oy < 2010 ? '' : ' ') + pick(K.suffix);
  const [a25, a50, a75] = P.area[kind], area = pick([a25, a50, a50, a75]), pyeong = Math.max(2, Math.round(area / 3.3058));
  // 같은 해 문을 연 같은 업태(동기)
  let cohort = 0, cohortAlive = 0, before = 0;
  for (let c = P.cells[kind], i = 0; i < c.length; i += 3) if (c[i] === oy) { cohort += c[i + 2]; if (!c[i + 1]) cohortAlive += c[i + 2]; else if (!alive && c[i + 1] > 1 && c[i + 1] < cy) before += c[i + 2]; }
  return { no, kind, kindName: P.kinds[kind].name, gu: P.gus[gu], oy, om, cy: alive || lost ? 0 : cy, cm, alive, lost, months, life: span(months), name, sig, pyeong, cohort, cohortAlive, before, K };
}

// ── 한살이. chapters: 기승전결 네 문단, timeline: 연표, stats: 기록에서 온 문장, facts: 표, reflect: 돌아보며
export function story(s) {
  const r = rng(s.no * 7 + 1), pick = list => list[Math.floor(r() * list.length)], { K } = s, years = s.months / 12, end = s.alive ? NOW : s.cy || s.oy;
  const lived = EVENTS.filter(e => e.y >= s.oy && e.y <= end && !(e.y === s.oy && s.months < 12) && (!e.only || e.only.includes(P.kinds[s.kind].id)));
  const fatal = !s.alive && !s.lost ? lived.filter(e => e.bad && (e.to ?? e.y) >= s.cy - 1).pop() : null;
  const passed = lived.filter(e => e !== fatal).filter((e, i, all) => all.length <= 4 || e.bad || r() < 0.5).slice(-5);
  const tables = Math.max(2, Math.round(s.pyeong / 2.2)), rise = K.rise(s), hard = [...K.hard], token = pick(TOKEN);
  const motive = [
    ...WHO, ...(s.oy >= 1997 && s.oy <= 2000 ? ['마흔다섯, 다니던 회사를 나오며 받은 퇴직금이 밑천이었습니다.', '쉰둘, 명예퇴직 서류에 도장을 찍은 그해였습니다.', '마흔다섯, 다니던 회사를 나오며 받은 퇴직금이 밑천이었습니다.'] : []),
    ...(s.oy < 1985 ? ['스물넷, 시골에서 올라와 모은 돈에 친척에게 빌린 돈을 합쳤습니다.', '서른, 시장 좌판에서 시작해 처음 얻은 가게였습니다.'] : []),
    ...(s.oy >= 2010 ? ['서른셋, 창업 강의를 두 달 듣고 상권 지도를 인쇄해 벽에 붙여 두었습니다.'] : []),
    ...(s.oy >= 2020 ? ['서른아홉, 권리금 없는 자리를 찾아 석 달을 돌아다녔습니다.'] : []),
  ];
  const place = pick(['버스 정류장에서 걸어서 3분', '시장 입구에서 두 번째 골목', '사거리 모퉁이 건물 1층', '지하철역 출구에서 200m', '학교 정문 맞은편', '주택가로 들어가는 길목', '사무실 건물 뒤편 골목']);
  const opened = CITY.open[s.oy], closedThat = CITY.close[s.cy];
  const ki = [
    `${s.oy}년 ${s.om}월, ${s.gu}에서 ${s.kindName} ‘${s.name}’의 영업 신고를 했습니다.`,
    ERA.find(([y]) => s.oy < y)[1](s.oy), pick(motive), `자리는 ${j(place, '이었습니다', '였습니다')}. 계약서에 도장을 찍고 보증금 영수증을 지갑에 접어 넣었습니다.`,
    `가게는 ${s.pyeong}평, ${s.K === KIND.quick ? '계산대 하나와 조리대 하나' : `테이블 ${tables}개`}였습니다. 대표 메뉴는 ${j(s.sig, '이었습니다', '였습니다')}.`,
    token[0], `그해 ${WHERE}에서는 외식업 가게 ${num(opened)}곳이 함께 문을 열었습니다. ${s.kindName}만 ${num(s.cohort)}곳입니다.`,
  ];
  const seung = years < 1 ? [
    '첫 달은 아는 사람들이 찾아와 북적였습니다. 화환이 시들 무렵부터 하루 매출이 눈에 띄게 줄었습니다.', rise[0],
    '하루에 팔아야 하는 양을 계산해 둔 종이가 계산대 아래에 붙어 있었습니다. 그 숫자를 넘긴 날은 손에 꼽았습니다.',
  ] : [
    rise[0], pick(['석 달째에 처음으로 월세를 내고도 돈이 남았습니다.', '여섯 달째에 처음으로 재료가 모자라 일찍 문을 닫았습니다.', '첫 해가 끝날 때 손익을 맞춰 보니, 사장 몫으로 한 달 생활비가 겨우 남았습니다.', '옆 가게 사장이 점심마다 손님을 한 팀씩 보내 주었습니다. 그 팀들이 단골이 됐습니다.', '처음 석 달은 하루도 쉬지 않았습니다. 넉 달째에 일요일 하루를 닫았습니다.', '개업 때 돌린 전단지를 들고 오는 손님이 반년 뒤에도 있었습니다.']), rise[1],
    ...passed.filter(e => !e.bad).slice(-2).map(e => `${e.y}년 ${e.name}. ${e.pass}`),
    ...(years >= 3 ? [pick(['3년째에 직원을 한 명 들였습니다. 처음으로 하루를 쉬었습니다.', '계약을 한 번 갱신했습니다. 월세가 올랐고, 그만큼 메뉴 값을 올렸습니다.', '3년째에 개업 때 빌린 돈을 다 갚았습니다. 그날은 일찍 문을 닫았습니다.', '낡은 냉장고를 새것으로 바꿨습니다. 처음으로 가게에 다시 돈을 넣은 날이었습니다.'])] : []),
    ...(years >= 10 ? ['간판을 한 번 새로 달았고, 메뉴판의 가격은 여러 번 고쳐 적었습니다.'] : []),
    ...(years >= 20 ? ['단골의 아이가 자라, 제 아이를 데리고 왔습니다.'] : []),
    ...(years >= 30 ? ['건물 주인이 두 번 바뀌는 동안 가게는 그 자리에 있었습니다.'] : []),
  ];
  const personal = years < 1 ? [
    '처음 계산한 하루 매출의 절반도 나오지 않았습니다. 준비한 돈은 인테리어와 보증금에 거의 다 들어간 뒤였습니다.',
    '문을 열고 나서야, 그 길에는 저녁에 지나다니는 사람이 거의 없다는 것을 알았습니다.',
  ] : [
    `계약 갱신 날, 건물 주인이 월세를 ${15 + Math.floor(r() * 4) * 5}% 올려 달라고 했습니다.`,
    '건물이 재건축에 들어간다는 통보를 받았습니다. 옮겨 갈 자리의 권리금은 감당할 수 없었습니다.',
    '길 건너에 같은 메뉴를 더 싸게 파는 큰 가게가 들어왔습니다.',
    '주방을 맡던 직원이 독립해 두 블록 옆에 가게를 냈습니다. 단골 몇이 따라갔습니다.',
    '사장의 허리가 먼저 탈이 났습니다. 가게를 대신 볼 사람이 없었습니다.',
    '근처 큰 회사가 사옥을 옮기면서 단골의 절반이 한꺼번에 사라졌습니다.',
    '가게 앞 도로 공사가 여덟 달 동안 이어졌습니다. 가림막 뒤의 가게를 찾아오는 손님은 적었습니다.',
    '가까운 곳에 큰 상가가 문을 열자 사람들의 동선이 그쪽으로 옮겨 갔습니다.',
    '함께 일하던 가족이 아파서 가게에 설 수 없게 됐습니다. 혼자서는 문 여는 시간을 지킬 수 없었습니다.',
    ...(end >= 2014 ? ['배달 앱 수수료와 광고비를 빼고 나면, 한 건에 남는 돈이 재료값보다 적었습니다.'] : []),
  ];
  const fix = pick(['메뉴를 절반으로 줄이고 가장 잘 팔리는 것만 남겼습니다.', '영업시간을 줄이고 손님이 몰리는 시간에만 문을 열었습니다.', '직원을 줄이고 사장이 주방과 계산대를 함께 맡았습니다.', '옆 가게들과 함께 골목 이름을 붙이고 안내판을 세웠습니다. 발길이 조금씩 돌아왔습니다.', '값을 올리는 대신 양을 그대로 두었습니다. 단골은 떠나지 않았습니다.', '건물 주인과 석 달을 이야기한 끝에 인상 폭을 절반으로 줄였습니다.']);
  const trouble = pick(personal), kindHard = hard.splice(Math.floor(r() * hard.length), 1)[0];
  const jeon = s.alive ? [
    kindHard, ...passed.filter(e => e.bad).slice(-2).map(e => `${e.y}년 ${e.name}. ${e.pass}`), years >= 1 ? `${trouble} ${fix}` : trouble,
    years >= 1 ? '통장 잔고가 두 달 치 월세 아래로 내려간 적이 있습니다. 그 달을 넘긴 뒤로는 매달 말에 숫자를 먼저 봅니다.' : '아직 첫 해입니다. 매달 말, 남은 돈으로 몇 달을 더 버틸 수 있는지부터 셉니다.',
  ] : [
    kindHard, ...passed.filter(e => e.bad).slice(-1).map(e => `${e.y}년 ${e.name}. ${e.pass}`),
    fatal ? `${fatal.y}년 ${fatal.name}. ${fatal.fall}` : trouble,
    ...(fatal && closedThat ? [`${s.cy}년 한 해에 ${WHERE}에서 ${num(closedThat)}곳이 폐업 신고를 했습니다.`] : []),
    years < 1 ? '카드 대출로 한 달을 더 열었습니다.' : `${j(pick(['석 달', '반년', '여덟 달', '한 해']), '을', '를')} 더 버텼습니다. 모아 둔 돈과 카드 대출이 차례로 들어갔습니다.`,
  ];
  const gyeol = s.alive ? [
    s.months < 1 ? `${NOW}년 ${NOW_MONTH}월, 이제 막 문을 열었습니다.` : `${NOW}년 ${NOW_MONTH}월 지금도 영업 중입니다. 문을 연 지 ${s.life}입니다.`,
    pick(['오늘 아침에도 같은 시간에 셔터를 올렸습니다.', '가격표는 올해도 한 번 고쳐 적었습니다.', `다음 계약 갱신은 ${2 + Math.floor(r() * 16)}달 뒤입니다.`]), token[2],
    `같은 해 문을 연 ${s.kindName} ${num(s.cohort)}곳 가운데 지금 남은 곳은 ${num(s.cohortAlive)}곳입니다. 당신의 가게가 그 가운데 하나입니다.`,
  ] : s.lost ? [
    '폐업 신고는 했지만, 언제였는지는 기록에 남아 있지 않습니다.', `대장에는 ‘폐업’ 두 글자만 적혀 있습니다. 이런 기록이 ${WHERE}에 ${CITY.close[1]}건 있습니다.`,
  ] : [
    `${s.cy}년 ${s.cm}월, 구청에 폐업 신고서를 냈습니다. 문을 연 지 ${s.life} 만입니다.`.replace('채 만입니다', '채였습니다'),
    pick(['마지막 날에는 남은 재료로 단골들에게 한 상을 그냥 냈습니다.', '집기는 중고 업자가 트럭 한 대에 실어 갔습니다. 받은 돈은 처음 산 값의 10분의 1이었습니다.', '간판을 내리던 날, 옆 가게 사장이 말없이 사다리를 잡아 주었습니다.', '보증금에서 밀린 월세와 원상복구 비용을 빼고 남은 돈을 받았습니다.', '폐업 안내문을 문에 붙이자, 단골 몇이 포스트잇에 인사를 적어 옆에 붙였습니다.', '마지막 영업을 마치고 불을 끈 뒤에도 한참 가게 안에 앉아 있었습니다.']), token[1],
    s.before ? `같은 해 문을 연 ${s.kindName} ${num(s.cohort)}곳 가운데 ${num(s.before)}곳은 이미 먼저 문을 닫은 뒤였습니다.` : `같은 해 문을 연 ${s.kindName} ${num(s.cohort)}곳 가운데 가장 먼저 문을 닫은 축에 듭니다.`,
  ];
  const kept = share(s.cohortAlive, s.cohort);
  const reflect = s.alive
    ? years < 3 ? `아직 첫 고비를 지나는 중입니다. 같은 해 문을 연 ${s.kindName} 가운데 ${share(s.cohort - s.cohortAlive, s.cohort)}가 벌써 문을 닫았습니다.` : `같은 해에 문을 연 ${s.kindName} 100곳 가운데 ${Math.round(s.cohortAlive / s.cohort * 100)}곳만 지금 남아 있습니다. 당신이 그 가운데 하나입니다.`
    : s.lost ? '기록에 날짜조차 남지 않은 가게도 누군가에게는 몇 해의 생계였습니다.'
      : years < 1 ? '가게를 준비한 시간보다 가게를 연 시간이 짧았습니다.' : years < 3 ? '손익분기를 넘긴 달은 있었지만, 넘긴 채로 버틴 해는 없었습니다.' : years < 10 ? '단골의 이름을 외울 만큼은 버텼고, 계약을 여러 번 갱신할 만큼은 버티지 못했습니다.' : years < 30 ? '한 동네의 긴 세월을 한 자리에서 지켜봤습니다.' : '함께 문을 연 가게 대부분보다 오래 불을 켜 두었습니다.';
  const w = i => share(CITY.within[2 * i + 1], CITY.within[2 * i]);
  const stats = [
    `${s.oy}년 ${WHERE}에서 문을 연 ${s.kindName} ${num(s.cohort)}곳 가운데 지금도 영업 중인 곳은 ${num(s.cohortAlive)}곳(${kept})입니다.`,
    ...(s.alive || s.lost || !s.before ? [] : [`그 ${num(s.cohort)}곳 가운데 ${share(s.before, s.cohort)}가 당신보다 먼저 문을 닫았습니다.`]),
    `${WHERE}의 외식업 가게는 문을 연 지 1년 안에 ${w(0)}, 3년 안에 ${w(1)}, 10년 안에 ${w(3)}가 문을 닫았습니다.`,
    `지금까지 ${WHERE}에서 문을 연 ${num(N)}곳 가운데 지금 영업 중인 곳은 ${num(ALIVE)}곳(${share(ALIVE, N, 2)})입니다.`,
  ];
  const timeline = [[`${s.oy}년 ${s.om}월`, '개업'], ...passed.map(e => [`${e.y}년`, e.name]), ...(fatal ? [[`${fatal.y}년`, fatal.name]] : []), s.alive ? [`${NOW}년 ${NOW_MONTH}월`, s.months < 1 ? '영업 중' : `영업 중 · ${s.life}`] : s.lost ? ['날짜 없음', '폐업'] : [`${s.cy}년 ${s.cm}월`, s.months < 1 ? '폐업 · 한 달 미만' : `폐업 · ${s.life}`]];
  return {
    headline: s.alive ? s.months < 1 ? '이제 막 불을 켰습니다' : `${s.life}째 불이 켜져 있습니다` : s.lost ? '언제 문을 닫았는지 기록에 없습니다' : s.months < 1 ? '한 달을 채우지 못하고 문을 닫았습니다' : `${s.life} 만에 문을 닫았습니다`,
    summary: `${s.oy}년 ${s.gu}에서 문을 연 ${s.kindName}. ${s.alive ? '지금도 영업 중입니다.' : s.lost ? '폐업했지만 날짜는 기록에 없습니다.' : `${s.cy}년까지 영업했습니다.`}`,
    chapters: [['기', '문을 열다', ki], ['승', years < 1 ? '자리를 잡기 전에' : '자리를 잡다', seung], ['전', '흔들리다', jeon], ['결', s.alive ? '아직 켜져 있다' : '문을 닫다', gyeol]],
    timeline, stats, reflect,
    facts: [['가게 번호', `${num(s.no)} / ${num(N)}`], ['개업', `${s.oy}년 ${s.om}월`], [s.alive ? '지금' : '폐업', s.alive ? '영업 중' : s.lost ? '날짜 기록 없음' : `${s.cy}년 ${s.cm}월`], ['불을 켠 기간', s.lost ? '알 수 없음' : s.months < 1 ? '한 달 미만' : s.life], ['자치구', s.gu], ['업태', s.kindName], ['크기', `${s.pyeong}평`], ['대표 메뉴', s.sig]],
  };
}

// ── 둘째 탭의 재생 순서: 기승전결의 글을 한 줄씩, 그 줄이 나올 때의 연도와 함께 낸다.
// '기'는 문을 연 해, '결'은 끝 해, 연도로 시작하는 줄은 그 해, 'N년째'가 든 줄은 문을 연 지 N년째 해이고, 나머지 줄은 앞뒤 사이를 고르게 나눈다. 연도는 뒤로 가지 않는다.
export function scenes(s, t) {
  const end = s.alive ? NOW : s.lost ? s.oy : s.cy, list = t.chapters.flatMap(([mark, title, lines], c) => lines.map(text => ({ c, mark, title, text })));
  const fixed = list.map(x => x.c === 0 ? s.oy : x.c === 3 ? end : +(/^(\d{4})년/.exec(x.text)?.[1]) || (/(\d+)년째/.test(x.text) ? Math.min(end, s.oy + +/(\d+)년째/.exec(x.text)[1] - 1) : 0));
  let year = s.oy;
  list.forEach((x, i) => {
    let y = fixed[i], a = i, b = i;
    if (!y) { while (!fixed[a]) a--; while (!fixed[b]) b++; y = fixed[a] + Math.round((fixed[b] - fixed[a]) * (i - a) / (b - a)); }
    x.year = year = Math.min(end, Math.max(year, y));
  });
  return list;
}

// ── 첫 탭의 '무슨 일이 있었나': 고른 조건의 가게에 실제로 있었던 일을 기록으로만 센다
export function happened(s) {
  const rows = P.spans.map((y, i) => s.within[2 * i] ? { name: `문을 연 지 ${y}년 안에`, rate: s.within[2 * i + 1] / s.within[2 * i], text: `${num(s.within[2 * i])}곳 가운데 ${num(s.within[2 * i + 1])}곳이 문을 닫았습니다` } : null);
  for (const e of EVENTS.filter(e => e.bad && !e.only)) {
    const to = Math.min(e.to ?? e.y, e.y + 1), base = stock(s, e.y); let shut = 0; for (let y = e.y; y <= to; y++) shut += s.close[y] || 0;
    const n = to - e.y + 1, was = stock(s, e.y - n); let prior = 0; for (let y = e.y - n; y < e.y; y++) prior += s.close[y] || 0;
    if (base >= 30) rows.push({ name: `${e.y}${n > 1 ? `~${String(to).slice(2)}` : ''}년 ${e.name}`, rate: Math.min(1, shut / base), prior: was >= 30 ? Math.min(1, prior / was) : null, before: n > 1 ? '바로 앞 두 해' : '바로 앞 해', text: `${e.y}년 첫날 영업 중이던 ${num(base)}곳에 견주어, ${n > 1 ? '두 해 동안' : '그해'} ${num(shut)}곳이 문을 닫았습니다` });
  }
  return rows.filter(Boolean);
}

// ── 공유 카드(1080×1350). 창 하나가 한 해다: 불이 켜진 해는 노랑, 문을 닫은 뒤는 꺼진 창.
export const shareText = (s, t, url = '') => `${WHERE}에서 문을 연 외식업 가게 ${num(N)}곳 가운데 ${num(s.no)}번째 가게, ‘${s.name}’. ${t.summary} ${t.headline}.${url ? ' ' + url : ''}`;
export function drawCard(canvas, s, t) {
  const c = canvas.getContext('2d'), W = canvas.width = 1080, H = canvas.height = 1350, F = (px, w = 700) => c.font = `${w} ${px}px Pretendard, "Apple SD Gothic Neo", sans-serif`;
  c.fillStyle = '#fafaf7'; c.fillRect(0, 0, W, H); c.textBaseline = 'alphabetic';
  drawLogo(c, 72, 64, 270); c.textAlign = 'right'; c.fillStyle = '#141414'; F(46, 800); c.fillText(`${TRIES}번의 도전`, W - 72, 122);
  F(26, 500); c.fillStyle = '#75756d'; c.fillText(s ? `No. ${num(s.no)}` : `${WHERE} 외식업 인허가 기록`, W - 72, 164); c.textAlign = 'left';
  if (!s) {
    c.fillStyle = '#141414'; F(88, 800); c.fillText('아직 열지 않은 가게', 72, 420); F(40, 600); c.fillStyle = '#4e4e47'; c.fillText('버튼을 누르면 한 곳이 뽑힙니다', 72, 490);
    F(30, 500); c.fillStyle = '#75756d'; c.fillText(`${num(N)}곳 가운데 지금 영업 중인 곳은 ${num(ALIVE)}곳(${share(ALIVE, N, 2)})`, 72, 1180);
  } else {
    c.fillStyle = '#141414'; F(s.name.length > 8 ? 84 : 104, 800); c.fillText(s.name, 72, 400);
    F(38, 600); c.fillStyle = '#4e4e47'; c.fillText(`${s.gu} · ${s.kindName} · ${s.pyeong}평`, 72, 468);
    F(34, 500); c.fillStyle = '#75756d'; c.fillText(`${s.oy}년 ${s.om}월 개업 → ${s.alive ? '지금도 영업 중' : s.lost ? '폐업(날짜 기록 없음)' : `${s.cy}년 ${s.cm}월 폐업`}`, 72, 520);
    // 해마다 창 하나
    const first = Math.max(s.oy, NOW - 79), count = NOW - first + 1, cols = Math.min(20, count), rows = Math.ceil(count / cols), gap = 8, size = Math.min(58, (W - 144 - 56 - gap * (cols - 1)) / cols), top = 580, ph = rows * size + (rows - 1) * gap + 56;
    c.fillStyle = '#141414'; c.beginPath(); c.roundRect(72, top, W - 144, ph, 22); c.fill();
    const last = s.alive ? NOW : s.cy || s.oy;
    for (let i = 0; i < count; i++) { const y = first + i; c.fillStyle = y >= s.oy && y <= last ? '#ffe45c' : '#2b2b29'; c.fillRect(72 + 28 + (i % cols) * (size + gap), top + 28 + Math.floor(i / cols) * (size + gap), size, size); }
    const base = top + ph + 44; F(26, 500); c.fillStyle = '#75756d'; c.fillText(`창 하나가 한 해 · ${first}년부터 ${NOW}년까지`, 72, base);
    F(t.headline.length > 15 ? 62 : 76, 800); const hw = c.measureText(t.headline).width, hy = base + 110;
    c.fillStyle = s.alive ? '#ffe45c' : '#cfcec5'; c.fillRect(64, hy - 34, Math.min(hw, W - 144) + 16, 44); c.fillStyle = '#141414'; c.fillText(t.headline, 72, hy, W - 144);
    F(32, 500); c.fillStyle = '#4e4e47';
    c.fillText(`${s.oy}년에 문을 연 ${s.kindName} ${num(s.cohort)}곳 가운데`, 72, hy + 78); c.fillText(`지금 남은 곳은 ${num(s.cohortAlive)}곳(${share(s.cohortAlive, s.cohort)})`, 72, hy + 124);
  }
  c.strokeStyle = '#cfcec5'; c.lineWidth = 2; c.beginPath(); c.moveTo(72, H - 132); c.lineTo(W - 72, H - 132); c.stroke();
  F(23, 500); c.fillStyle = '#75756d'; c.fillText('연도와 통계는 인허가 기록, 가게 이름과 사연은 지어낸 이야기입니다.', 72, H - 84);
  F(28, 800); c.fillStyle = '#141414'; c.textAlign = 'right'; c.fillText('FOOREND', W - 72, H - 84); c.textAlign = 'left';
}
export const LOGO_RATIO = RATIO;
