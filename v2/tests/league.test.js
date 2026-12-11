import test from "node:test";
import assert from "node:assert/strict";
import { eligible, excessProfit, rankRound, roundPoints } from "../tools/league.mjs";
import { LEAGUE_RULES, formatAllowed, ruleChecks, ruleSummary } from "../src/league.js";

// 연습용 코드. 실제 라운드 코드는 비공개 docs/league/season0.json에만 둔다.
const round = { id: "R1", code: "practice01", rule: "R1", start: "2026-11-09", end: "2026-11-15" };
const kst = (iso) => Date.parse(`${iso}+09:00`);
const row = (over) => ({ classCode: "PRACTICE01", rule: "R1", completed: true, district: "seongsu", format: "specialty_cafe", ownerHours: 4000, netProfit: 3000, hourlyWon: 7500, startedAt: kst("2026-11-10T20:00:00"), ...over });

test("league ranks by profit above minimum wage, keeps each player's best eligible run and shares ties", () => {
  assert.equal(excessProfit(row({ netProfit: 3000, ownerHours: 1000 })), 3000 - 1032);
  assert.equal(eligible(row({ district: "gangnam" }), round), false);
  assert.equal(eligible(row({ ownerHours: 730 }), round), false, "오너 매니저는 풀타임 조건을 못 지킨다");
  assert.equal(eligible(row({ completed: false }), round), false);
  assert.equal(eligible(row({ classCode: "OTHER" }), round), false);
  assert.equal(eligible(row({ rule: null }), round), false, "링크 잠금 없이 한 판(피크 + 최소 편성도 3,650시간)");
  const ranked = rankRound([
    { name: "가", row: row({ netProfit: 2000 }) },
    { name: "가", row: row({ netProfit: 5000, startedAt: kst("2026-11-12T09:00:00") }) },
    { name: "나", row: row({ netProfit: 5000 }) },
    { name: "다", row: row({ netProfit: 9000, ownerHours: 730 }) },
    { name: "라", row: row({ netProfit: 1000 }) },
  ], round);
  assert.deepEqual(ranked.map((item) => [item.name, item.rank, item.attempts]), [["가", 1, 2], ["나", 1, 1], ["라", 3, 1]]);
  assert.equal(ranked[0].firstScore, excessProfit(row({ netProfit: 2000 })), "첫 판은 가장 먼저 시작한 판");
  assert.equal(roundPoints(1), 20);
  assert.equal(roundPoints(15), 10);
});

test("a round counts runs started inside its Korean-time window", () => {
  assert.equal(eligible(row({ startedAt: kst("2026-11-09T00:00:00") }), round), true);
  assert.equal(eligible(row({ startedAt: kst("2026-11-15T23:59:59") }), round), true);
  assert.equal(eligible(row({ startedAt: kst("2026-11-08T23:59:59") }), round), false, "라운드 전 연습판");
  assert.equal(eligible(row({ startedAt: kst("2026-11-16T00:00:00") }), round), false);
  assert.equal(eligible(row({ startedAt: null }), round), false, "시작 시각이 없는 기록");
  assert.throws(() => eligible(row(), { ...round, rule: "R9" }));
});

test("round rules lock the same conditions the game shows", () => {
  assert.equal(formatAllowed(LEAGUE_RULES.R3, "solo_cafe"), false);
  assert.equal(formatAllowed(LEAGUE_RULES.R3, "bakery_cafe"), true);
  assert.equal(formatAllowed(null, "solo_cafe"), true);
  assert.deepEqual(ruleChecks(LEAGUE_RULES.R2, { district: "gangnam", format: "specialty_cafe", ownerHours: 3599 }).map((check) => check.ok), [true, true, false]);
  assert.match(ruleSummary(LEAGUE_RULES.R1), /성수동 · .+ · 사장 풀타임\(연 3,600시간 이상\)/);
  assert.match(ruleSummary(LEAGUE_RULES.R3), /신촌 · .+ 제외$/);
});
