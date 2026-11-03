import test from "node:test";
import assert from "node:assert/strict";

globalThis.Image ??= class { addEventListener() {} set src(value) {} };
const { GameScene } = await import("../src/scene.js?release=20261026c");

const pick = (scale, cssX, cssY) => GameScene.prototype.pick.call({
  view: { scale, offsetX: 0, offsetY: 0 },
  drawnTables: [{ id: 1, x: 400, y: 400 }],
  drawnAgents: [{ id: 9, x: 600, y: 430, hitTop: 460 - 205 * 0.95 }],  // 발끝 460, 아트 모드 서 있는 손님(배율 0.95)
}, cssX, cssY);

test("휴대폰 배율에서도 판정 반지름은 화면 22px 이상, 겹치면 가까운 쪽", () => {
  const phone = 0.247;
  assert.equal(pick(phone, 400 * phone + 20, 400 * phone)?.kind, "table");
  assert.equal(pick(phone, 400 * phone + 30, 400 * phone)?.kind, "agent");
  assert.equal(pick(phone, 400 * phone, 400 * phone + 40), null);
  assert.equal(pick(1, 400 + 40, 400)?.kind, "table", "큰 화면은 원래 반지름 42");
  assert.equal(pick(1, 400 + 50, 400), null);
});

test("손님은 발끝부터 머리 위 감정 칩까지 눌린다", () => {
  assert.equal(pick(1, 600, 290)?.kind, "agent", "머리");
  assert.equal(pick(1, 610, 460)?.kind, "agent", "발");
  assert.equal(pick(1, 600, 200), null, "칩보다 한참 위");
});
