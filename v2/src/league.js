// 리그 라운드 조건 — 게임(시작 화면 잠금·연말 리그 점수)과 tools/league.mjs(집계)가 같은 표를 쓴다.
// 공개 파일이라 수업 코드는 넣지 않는다. 코드와 라운드의 연결·기간은 docs/league/season0.json(비공개)에 있다.
// 링크: ?class=<수업 코드>&rule=R1
import { DISTRICTS, FORMATS, GAME_CONFIG, OWNER_ROLES, getById } from "./data.js?release=20261103a";

export const LEAGUE_RULES = {
  R1: { district: "seongsu", formats: ["specialty_cafe"], ownerRole: "fulltime", minOwnerHours: 3600 },
  R2: { district: "gangnam", formats: ["specialty_cafe"], ownerRole: "fulltime", minOwnerHours: 3600 },
  R3: { district: "sinchon", excludeFormats: ["solo_cafe"] },
};

export function leagueRule(id) {
  return Object.hasOwn(LEAGUE_RULES, id ?? "") ? LEAGUE_RULES[id] : null;
}

export function formatAllowed(rule, formatId) {
  return (!rule?.formats || rule.formats.includes(formatId)) && !rule?.excludeFormats?.includes(formatId);
}

// 순위 지표(만원): 연 순이익 − 연 사장 노동시간 × 최저임금. 사장 노동을 공짜로 치지 않는다.
export function excessProfit({ netProfit, ownerHours }) {
  return netProfit - (ownerHours * GAME_CONFIG.minimumWage) / 10000;
}

const formatText = (rule) => rule.formats
  ? rule.formats.map((id) => getById(FORMATS, id).name).join("·")
  : `${rule.excludeFormats.map((id) => getById(FORMATS, id).name).join("·")} 제외`;

// 조건마다 충족 여부. 연말 화면과 집계가 같은 판정을 쓴다. 사장 근무는 게임에서 잠그고, 집계는 시간으로 본다.
export function ruleChecks(rule, { district, format, ownerHours }) {
  const checks = [];
  if (rule.district) checks.push({ label: `상권 ${getById(DISTRICTS, rule.district).shortName}`, ok: district === rule.district });
  if (rule.formats || rule.excludeFormats) checks.push({ label: formatText(rule), ok: formatAllowed(rule, format) });
  if (rule.minOwnerHours != null) checks.push({ label: `사장 연 ${rule.minOwnerHours.toLocaleString("ko-KR")}시간 이상`, ok: ownerHours >= rule.minOwnerHours });
  return checks;
}

export function ruleSummary(rule) {
  return [
    rule.district && getById(DISTRICTS, rule.district).shortName,
    (rule.formats || rule.excludeFormats) && formatText(rule),
    rule.ownerRole && `사장 ${rule.ownerRole === "fulltime" ? "풀타임" : getById(OWNER_ROLES, rule.ownerRole).name}${rule.minOwnerHours ? `(연 ${rule.minOwnerHours.toLocaleString("ko-KR")}시간 이상)` : ""}`,
  ].filter(Boolean).join(" · ");
}
