// 단계형 퀘스트(ADR-025): 업종 3단계, 단계별 퀘스트, 해금 순서, 합격 판정.
// 합격선 숫자는 '게임 가정'이다. 운영자 인터뷰와 시뮬레이션 보정(tools/calibrate.mjs) 뒤 바꾼다.
// 노션 퀘스트(ADR-027)는 서버 함수가 받아 오고, mergeQuests가 아는 칸만 덮어쓴다.
import { GAME_CONFIG } from "./data.js";

export const QUEST_STORAGE_KEY = "ois-quest/v1";

export const STAGES = [
  { id: "coffee", order: 1, name: "커피 전문점", line: "커피만 팝니다. 상권·월세·원가율·내 근무시간부터 봅니다." },
  { id: "bakery", order: 2, name: "베이커리 카페", line: "빵을 굽습니다. 베이커리실·베이커·폐기가 생깁니다." },
  { id: "restaurant", order: 3, name: "음식점", line: "주방 인력·식재료·회전율·배달 수수료까지 봅니다." },
];

// 판정에 쓰는 지표. 값은 runMetrics가 한 판 결과에서 만든다. 단위: 만원(현금·이익), 원(시급), 시간, 비율.
export const METRICS = {
  minCash: { label: "1년 중 가장 적었던 현금", unit: "만원" },
  netProfit: { label: "세후 순이익", unit: "만원" },
  hourlyWon: { label: "사장 시급(세후)", unit: "원" },
  ownerHours: { label: "사장 근무시간", unit: "시간" },
  foodRatio: { label: "재료비 비율(재료비 ÷ 매출)", unit: "비율" },
};
const OPS = { ">=": (a, b) => a >= b, ">": (a, b) => a > b, "<=": (a, b) => a <= b, "<": (a, b) => a < b };

// 'minimumWage'는 GAME_CONFIG의 최저임금(2026년 10,320원)으로 바꿔 읽는다.
const MIN_WAGE = "minimumWage";

// 단계 안에서는 앞 퀘스트를 깨야 다음이 열리고, 단계의 마지막 퀘스트(합격 시험)를 깨면 다음 단계가 열린다.
export const QUESTS = [
  {
    id: "coffee-1", stage: "coffee", title: "첫 가게, 1년 버티기",
    brief: "성수에 1억 5천으로 1인 카페를 엽니다. 1년 동안 현금이 바닥나지 않고 흑자를 내면 합격입니다.",
    setup: { district: "seongsu", format: "solo_cafe", capital: "standard", menu: "coffee" },
    goals: [
      { metric: "minCash", op: ">=", value: 0, label: "1년 동안 현금이 바닥나지 않기" },
      { metric: "netProfit", op: ">", value: 0, label: "1년 세후 흑자" },
    ],
  },
  {
    id: "coffee-2", stage: "coffee", title: "원가율 잡기",
    brief: "을지로에서 스페셜티 카페를 엽니다. 원두 등급과 가격을 정해 재료비를 매출의 35% 아래로 맞추세요.",
    setup: { district: "euljiro", format: "specialty_cafe", capital: "standard", menu: "coffee" },
    goals: [
      { metric: "minCash", op: ">=", value: 0, label: "1년 동안 현금이 바닥나지 않기" },
      { metric: "foodRatio", op: "<=", value: 0.35, label: "재료비가 매출의 35% 이하" },
      { metric: "netProfit", op: ">", value: 0, label: "1년 세후 흑자" },
    ],
  },
  {
    id: "coffee-3", stage: "coffee", title: "합격 시험: 내 시급 지키기", final: true,
    brief: "상권과 가게 형태를 직접 고릅니다. 사장 시급이 최저임금 이상이면 커피 전문점 단계를 졸업하고 베이커리 카페가 열립니다.",
    setup: { district: null, format: ["solo_cafe", "specialty_cafe"], capital: "standard", menu: "coffee" },
    goals: [
      { metric: "minCash", op: ">=", value: 0, label: "1년 동안 현금이 바닥나지 않기" },
      { metric: "hourlyWon", op: ">=", value: MIN_WAGE, label: "사장 시급이 최저임금 이상" },
    ],
  },
];

// 한 판 결과 → 판정 지표. months는 campaign.buildMonthSummary 결과 12개, settlement는 yearEndSettlement 결과.
export function runMetrics({ months, settlement, minCash }) {
  const revenue = months.reduce((sum, m) => sum + m.revenue, 0);
  const food = months.reduce((sum, m) => sum + (m.costs?.food ?? 0), 0);
  return {
    minCash,
    netProfit: settlement.netProfit,
    hourlyWon: settlement.hourlyWon,
    ownerHours: settlement.ownerHours,
    foodRatio: revenue > 0 ? food / revenue : 1,
  };
}

function goalTarget(goal, minimumWage) {
  return goal.value === MIN_WAGE ? minimumWage : goal.value;
}

// 합격 = 모든 목표 충족. 별: 합격 1개, 사장 시급이 최저임금의 1.5배·2배 이상이면 하나씩 더.
export function evaluateQuest(quest, metrics, { minimumWage = GAME_CONFIG.minimumWage } = {}) {
  const checks = quest.goals.map((goal) => {
    const value = metrics[goal.metric];
    const target = goalTarget(goal, minimumWage);
    return { metric: goal.metric, label: goal.label, value, target, op: goal.op, ok: OPS[goal.op](value, target) };
  });
  const passed = checks.every((check) => check.ok);
  const stars = passed ? 1 + (metrics.hourlyWon >= minimumWage * 1.5) + (metrics.hourlyWon >= minimumWage * 2) : 0;
  return { questId: quest.id, passed, stars, checks };
}

export function emptyProgress() {
  return { version: 1, cleared: {} };
}

// 같은 퀘스트를 다시 깨면 별이 많은 기록만 남긴다.
export function recordResult(progress, evaluation, at = new Date().toISOString()) {
  if (!evaluation.passed) return progress;
  const before = progress.cleared[evaluation.questId];
  if (before && before.stars >= evaluation.stars) return progress;
  return { ...progress, cleared: { ...progress.cleared, [evaluation.questId]: { stars: evaluation.stars, at } } };
}

export function stageCleared(progress, stageId, quests = QUESTS) {
  const finals = quests.filter((quest) => quest.stage === stageId && quest.final);
  return finals.length > 0 && finals.every((quest) => progress.cleared[quest.id]);
}

// 각 퀘스트의 상태: locked(잠김) / open(도전 가능) / cleared(합격).
export function questStates(progress, quests = QUESTS) {
  const states = {};
  for (const stage of STAGES) {
    const previous = STAGES.find((other) => other.order === stage.order - 1);
    let open = !previous || stageCleared(progress, previous.id, quests);
    for (const quest of quests.filter((item) => item.stage === stage.id)) {
      const cleared = Boolean(progress.cleared[quest.id]);
      states[quest.id] = cleared ? "cleared" : open ? "open" : "locked";
      open = open && cleared;
    }
  }
  return states;
}

export function stageStates(progress, quests = QUESTS) {
  return Object.fromEntries(STAGES.map((stage) => {
    const previous = STAGES.find((other) => other.order === stage.order - 1);
    const unlocked = !previous || stageCleared(progress, previous.id, quests);
    const hasQuests = quests.some((quest) => quest.stage === stage.id);
    return [stage.id, !unlocked ? "locked" : !hasQuests ? "coming" : stageCleared(progress, stage.id, quests) ? "cleared" : "open"];
  }));
}

// 노션(서버 함수 경유) 퀘스트를 내장 퀘스트에 덮어쓴다. 아는 퀘스트의 글과 목표 숫자만 받고,
// 새 퀘스트·새 지표·이상한 값은 버린다(버린 이유를 rejected로 돌려준다).
export function mergeQuests(builtIn, remote) {
  const rejected = [];
  if (!Array.isArray(remote)) return { quests: builtIn, rejected: ["remote is not a list"] };
  const byId = new Map(remote.filter((item) => item && typeof item.id === "string").map((item) => [item.id, item]));
  for (const id of byId.keys()) if (!builtIn.some((quest) => quest.id === id)) rejected.push(`${id}: unknown quest`);
  const quests = builtIn.map((quest) => {
    const patch = byId.get(quest.id);
    if (!patch) return quest;
    const next = { ...quest };
    for (const key of ["title", "brief"]) {
      if (typeof patch[key] === "string" && patch[key].trim()) next[key] = patch[key].trim().slice(0, 300);
      else if (key in patch) rejected.push(`${quest.id}.${key}: not text`);
    }
    if (Array.isArray(patch.goals)) {
      const goals = patch.goals.filter((goal) => {
        const ok = goal && METRICS[goal.metric] && OPS[goal.op]
          && (goal.value === MIN_WAGE || Number.isFinite(goal.value)) && typeof goal.label === "string";
        if (!ok) rejected.push(`${quest.id}.goals: invalid goal`);
        return ok;
      });
      if (goals.length) next.goals = goals.map(({ metric, op, value, label }) => ({ metric, op, value, label: label.slice(0, 80) }));
    }
    return next;
  });
  return { quests, rejected };
}
