import test from "node:test";
import assert from "node:assert/strict";
import {
  STAGES, QUESTS, runMetrics, evaluateQuest, emptyProgress, recordResult,
  questStates, stageStates, stageCleared, mergeQuests,
} from "../src/quests.js";
import { DISTRICTS, FORMATS, CAPITAL_OPTIONS, GAME_CONFIG } from "../src/data.js";

const quest = (id) => QUESTS.find((item) => item.id === id);
const metrics = (over = {}) => ({ minCash: 500, netProfit: 1200, hourlyWon: 12000, ownerHours: 3000, foodRatio: 0.3, ...over });

test("quest setups point at real districts, formats and capital options", () => {
  const ids = (list) => new Set(list.map((item) => item.id));
  const districts = ids(DISTRICTS), formats = ids(FORMATS), capitals = ids(CAPITAL_OPTIONS);
  for (const item of QUESTS) {
    assert.ok(STAGES.some((stage) => stage.id === item.stage), `${item.id} stage`);
    if (item.setup.district) assert.ok(districts.has(item.setup.district), `${item.id} district`);
    for (const format of [item.setup.format].flat()) assert.ok(formats.has(format), `${item.id} format ${format}`);
    assert.ok(capitals.has(item.setup.capital), `${item.id} capital`);
  }
  assert.equal(QUESTS.filter((item) => item.stage === "coffee" && item.final).length, 1, "커피 단계에는 합격 시험이 하나");
});

test("run metrics come from the month summaries and the year-end settlement", () => {
  const months = [
    { revenue: 1000, costs: { food: 300 } },
    { revenue: 1000, costs: { food: 400 } },
  ];
  const result = runMetrics({ months, settlement: { netProfit: 800, hourlyWon: 11000, ownerHours: 2800 }, minCash: -20 });
  assert.deepEqual(result, { minCash: -20, netProfit: 800, hourlyWon: 11000, ownerHours: 2800, foodRatio: 0.35 });
  assert.equal(runMetrics({ months: [], settlement: { netProfit: 0, hourlyWon: 0, ownerHours: 0 }, minCash: 0 }).foodRatio, 1, "매출 0이면 비율 1");
});

test("a quest passes only when every goal holds, and stars follow the owner's hourly wage", () => {
  const exam = quest("coffee-3");
  const wage = GAME_CONFIG.minimumWage;
  assert.equal(evaluateQuest(exam, metrics({ hourlyWon: wage - 1 })).passed, false, "최저임금 1원 모자라면 불합격");
  assert.equal(evaluateQuest(exam, metrics({ minCash: -1 })).passed, false, "현금이 한 번이라도 바닥나면 불합격");
  assert.equal(evaluateQuest(exam, metrics({ hourlyWon: wage })).stars, 1);
  assert.equal(evaluateQuest(exam, metrics({ hourlyWon: wage * 1.5 })).stars, 2);
  assert.equal(evaluateQuest(exam, metrics({ hourlyWon: wage * 2 })).stars, 3);
  const cost = evaluateQuest(quest("coffee-2"), metrics({ foodRatio: 0.36 }));
  assert.equal(cost.passed, false);
  assert.deepEqual(cost.checks.filter((check) => !check.ok).map((check) => check.metric), ["foodRatio"]);
});

test("quests open one by one and the coffee exam unlocks the bakery stage", () => {
  let progress = emptyProgress();
  assert.deepEqual(questStates(progress), { "coffee-1": "open", "coffee-2": "locked", "coffee-3": "locked" });
  assert.deepEqual(stageStates(progress), { coffee: "open", bakery: "locked", restaurant: "locked" });

  progress = recordResult(progress, evaluateQuest(quest("coffee-1"), metrics({ hourlyWon: 0, netProfit: 1 })));
  assert.equal(questStates(progress)["coffee-2"], "open");
  progress = recordResult(progress, evaluateQuest(quest("coffee-2"), metrics()));
  progress = recordResult(progress, evaluateQuest(quest("coffee-3"), metrics({ hourlyWon: 9000 })));
  assert.equal(stageCleared(progress, "coffee"), false, "불합격은 기록하지 않는다");

  progress = recordResult(progress, evaluateQuest(quest("coffee-3"), metrics()), "2026-11-02T00:00:00Z");
  assert.equal(stageCleared(progress, "coffee"), true);
  assert.deepEqual(stageStates(progress), { coffee: "cleared", bakery: "coming", restaurant: "locked" }, "베이커리는 열렸지만 퀘스트는 아직");
});

test("replaying keeps the better star count", () => {
  const exam = quest("coffee-3");
  const wage = GAME_CONFIG.minimumWage;
  let progress = recordResult(emptyProgress(), evaluateQuest(exam, metrics({ hourlyWon: wage * 2 })), "a");
  progress = recordResult(progress, evaluateQuest(exam, metrics({ hourlyWon: wage })), "b");
  assert.deepEqual(progress.cleared["coffee-3"], { stars: 3, at: "a" });
});

test("Notion quests may only patch known quests with valid text and goals", () => {
  const { quests, rejected } = mergeQuests(QUESTS, [
    { id: "coffee-2", title: "  원가율 35% 지키기 ", goals: [{ metric: "foodRatio", op: "<=", value: 0.33, label: "재료비 33% 이하" }] },
    { id: "coffee-1", goals: [{ metric: "revenue", op: ">=", value: 1, label: "없는 지표" }, { metric: "hourlyWon", op: "==", value: 1, label: "없는 비교" }] },
    { id: "coffee-3", title: 42 },
    { id: "bakery-9", title: "새 퀘스트" },
  ]);
  assert.equal(quests.find((item) => item.id === "coffee-2").title, "원가율 35% 지키기");
  assert.deepEqual(quests.find((item) => item.id === "coffee-2").goals, [{ metric: "foodRatio", op: "<=", value: 0.33, label: "재료비 33% 이하" }]);
  assert.deepEqual(quests.find((item) => item.id === "coffee-1").goals, quest("coffee-1").goals, "잘못된 목표만 오면 내장 목표 유지");
  assert.equal(quests.find((item) => item.id === "coffee-3").title, quest("coffee-3").title);
  assert.equal(quests.length, QUESTS.length, "새 퀘스트는 받지 않는다");
  assert.ok(rejected.includes("bakery-9: unknown quest"));
  assert.ok(rejected.includes("coffee-3.title: not text"));
  assert.equal(rejected.filter((line) => line.startsWith("coffee-1.goals")).length, 2);
  assert.deepEqual(mergeQuests(QUESTS, { not: "a list" }).quests, QUESTS);
});
