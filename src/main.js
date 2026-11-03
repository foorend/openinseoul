import {
  ALL_ACTIONS,
  BEAN_TIERS,
  CUSTOMERS,
  DAY_NAMES,
  DATA_VERSION,
  DISTRICTS,
  FORMATS,
  BUSINESS_TYPES,
  GAME_CONFIG,
  OWNER_STATIONS,
  STAFFING_PLANS,
  OWNER_LOOKS,
  OWNER_HAIRS,
  CAPITAL_OPTIONS,
  EQUIPMENT_TIERS,
  LEASE_BASE_PYEONG,
  LOAN_UNIT,
  LOAN_MAX_UNITS,
  LOAN_ANNUAL_RATE,
  HIRE_OPTIONS,
  BAKERY_GEAR_COST,
  SUPPLY_MODES,
  TIME_LINE,
  MONEY_LINE,
  endingFor,
  eventsForMonth,
  HOUR_PLANS,
  MARKETING,
  MENUS,
  OWNER_ROLES,
  getById,
  PUBLIC_META,
  SEOUL_AVERAGE,
} from "./data.js?release=20261103a";
import { RestaurantSimulation, clamp, fitGrade, formatMoney, hiredLaborCost, hourToClock, monthlyFixedCost } from "./sim.js?release=20261103a";
import { GameScene, HeroScene } from "./scene.js?release=20261103a";
import { mountIllustration } from "./visuals.js?release=20261103a";
import { ACHIEVEMENTS, campaignScore, evaluateAchievements, platform } from "./platform.js?release=20261103a";
import { buildMonthSummary, monthInfo, seasonFactor, yearEndSettlement, yearGrade, yearVerdict } from "./campaign.js?release=20261103a";
import { compareCondition, experimentChoices, applyCondition, laborTradeoff, compareBudget } from "./experiment.js?release=20261103a";
import { coffeePriceNote, loanRateNote, publicRows, sourceLine, sourceMarkup, survivalFor } from "./sources.js?release=20261103a";
import { buildCoach, narrateCoach } from "./coach.js?release=20261103a";
import { QUESTIONS, classCode, scoreQuiz, validateLearning } from "./learning.js?release=20261103a";
import { excessProfit, formatAllowed, leagueRule, ruleChecks, ruleSummary } from "./league.js?release=20261103a";

const screen = document.querySelector("#screen");
const topbarStatus = document.querySelector("#topbar-status");
const brandHome = document.querySelector("#brand-home");
const soundToggle = document.querySelector("#sound-toggle");
const helpToggle = document.querySelector("#help-toggle");
const helpDialog = document.querySelector("#help-dialog");
const helpClose = document.querySelector("#help-close");
const toastRegion = document.querySelector("#toast-region");
const sourceBar = document.querySelector("#source-bar");
const openDetails = new Set();  // 다시 그려도 펼쳐 둔 상세(<details data-key>)는 그대로 둔다

const state = {
  view: "landing",
  step: 0,
  selectedDistrictId: DISTRICTS[0].id,
  districtId: null,
  formatId: null,
  menuIds: [],
  beanTierId: null,
  ownerRoleId: null,
  supplyModeId: null,
  hourPlanId: "standard",
  businessTypeId: "sole",
  campaign: null,
  simulation: null,
  reports: [],
  selectedActions: [],
  soundOn: false,
  tutorialShown: false,
  staffingId: "full",
  restaurantName: "온도커피",
  setupCash: GAME_CONFIG.startingCash,
  // 사장 캐릭터 — 기본은 "보통 사람". 위저드 첫 화면에서 바꾼다.
  ownerLookId: "classic",
  ownerHairId: "black",
  ownerStats: { kind: 1, smart: 1, charm: 1 },
  capitalId: "standard",
  equipmentId: null,
  researchBought: [],
  // 인사 기록 — 첫 퇴사에만 한 달 급여를 청구한다(게임 가정)
  everFired: false,
  bakeryGearBought: false,
  lastRemaining: null,
  loanUnits: 0,
  pageStart: null,
  quickSetup: true,
  campaignMode: "chapters",
  learning: null,
  dayDecisions: [],  // 오늘 내린 결정 — 빨리 감기 조건이자 교육 기록의 근거
};

let heroScene = null;
let gameScene = null;
let illustrationDisposers = [];
let operationRaf = null;
let lastFrame = 0;
let reportReadyNotified = false;
const SESSION_FIELDS = ["view", "step", "selectedDistrictId", "districtId", "formatId", "menuIds", "beanTierId", "ownerRoleId", "supplyModeId", "hourPlanId", "businessTypeId", "campaign", "reports", "selectedActions", "tutorialShown", "staffingId", "restaurantName", "setupCash", "ownerLookId", "ownerHairId", "ownerStats", "capitalId", "equipmentId", "researchBought", "everFired", "bakeryGearBought", "loanUnits", "pendingExperiment", "quickSetup", "campaignMode", "learning", "dayDecisions"];

function saveProgress() {
  if (state.view === "landing") return false;
  const saved = { version: DATA_VERSION, at: Date.now(), state: Object.fromEntries(SESSION_FIELDS.map((key) => [key, state[key]])), simulation: state.simulation?.exportState() ?? null };
  recordLearning();
  return platform.saveSession(saved);
}

function restoreProgress() {
  const saved = platform.readSession();
  try {
    if (saved?.version !== DATA_VERSION || !saved.state || !["wizard", "brief", "operations", "report", "monthClose", "monthPlan", "final"].includes(saved.state.view)) throw new Error("저장 버전이 다르거나 기록이 손상되었습니다");
    const simulation = saved.simulation ? RestaurantSimulation.fromState(saved.simulation) : null;
    if (saved.state.view !== "wizard" && !simulation) throw new Error("영업 기록이 없습니다");
    for (const key of SESSION_FIELDS) if (Object.hasOwn(saved.state, key)) state[key] = saved.state[key];
    state.simulation = simulation;
    state.tutorialShown = !!simulation || state.tutorialShown;
    simulation?.setSpeed(0);
    setView(state.view);
    toast("저장 기록을 복원했습니다. 영업 시계는 일시정지 상태입니다.");
  } catch (error) { toast(error.message); }
}

const saveButton = document.createElement("button");
saveButton.className = "icon-button";
saveButton.textContent = "저장";
saveButton.addEventListener("click", () => toast(saveProgress() ? "진행을 저장했습니다" : "저장하지 못했습니다. 브라우저 저장 공간을 확인하세요."));
document.querySelector(".topbar-actions").prepend(saveButton);
setInterval(() => saveProgress(), 5000);
window.addEventListener("pagehide", () => saveProgress());

// 효과음 파일(tools/sfx.mjs로 만든 assets/sfx/*.mp3)을 먼저 쓰고, 없으면 합성음으로 돌아간다
const SAMPLE_NAMES = ["click", "good", "bad", "bell", "ambience"];

class SoundManager {
  constructor() {
    this.context = null;
    this.enabled = false;
    this.buffers = null;
    this.ambienceSource = null;
  }

  async toggle() {
    this.enabled = !this.enabled;
    if (this.enabled && !this.context) this.context = new AudioContext();
    if (this.context?.state === "suspended") await this.context.resume();
    if (this.enabled && !this.buffers) await this.loadSamples();
    this.ambience(this.enabled && state.view === "operations");
    return this.enabled;
  }

  async loadSamples() {
    this.buffers = {};
    await Promise.all(SAMPLE_NAMES.map(async (name) => {
      try {
        const response = await fetch(`./assets/sfx/${name}.mp3`);
        if (response.ok) this.buffers[name] = await this.context.decodeAudioData(await response.arrayBuffer());
      } catch { /* 파일이 없으면 합성음을 쓴다 */ }
    }));
  }

  play(name, volume) {
    const buffer = this.enabled && this.buffers?.[name];
    if (!buffer) return false;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(this.context.destination);
    source.start();
    return true;
  }

  // 영업 화면에서만 작게 깔리는 카페 배경 소음
  ambience(on) {
    if (!on) { this.ambienceSource?.stop(); this.ambienceSource = null; return; }
    const buffer = this.enabled && this.buffers?.ambience;
    if (!buffer || this.ambienceSource) return;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.value = 0.12;
    source.connect(gain);
    gain.connect(this.context.destination);
    source.start();
    this.ambienceSource = source;
  }

  tone(frequency = 440, duration = 0.08, type = "sine", volume = 0.035, delay = 0) {
    if (!this.enabled || !this.context) return;
    const now = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.03);
  }

  click() { if (!this.play("click", 0.35)) this.tone(320, 0.055, "square", 0.022); }
  good() { if (!this.play("good", 0.4)) { this.tone(520, 0.08, "sine", 0.03); this.tone(720, 0.12, "sine", 0.025, 0.065); } }
  bad() { if (!this.play("bad", 0.4)) this.tone(180, 0.12, "sawtooth", 0.025); }
  bell() { if (!this.play("bell", 0.45)) { this.tone(880, 0.13, "triangle", 0.03); this.tone(1174, 0.18, "sine", 0.018, 0.04); } }
}

const sounds = new SoundManager();

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function directionParticle(word) {
  const last = word.charCodeAt(word.length - 1);
  if (last < 0xac00 || last > 0xd7a3) return "로";
  const jongseong = (last - 0xac00) % 28;
  return jongseong === 0 || jongseong === 8 ? "로" : "으로";
}

function toast(message, duration = 2600) {
  const element = document.createElement("div");
  element.className = "toast";
  element.textContent = message;
  toastRegion.append(element);
  setTimeout(() => element.remove(), duration);
}

function stopAnimatedViews() {
  for (const dispose of illustrationDisposers) dispose();
  illustrationDisposers = [];
  heroScene?.stop();
  heroScene = null;
  if (operationRaf) cancelAnimationFrame(operationRaf);
  operationRaf = null;
  gameScene = null;
  lastFrame = 0;
}

function statusMarkup(label) {
  return label ? `<span class="status-dot"></span><span>${escapeHtml(label)}</span>` : "";
}

function setView(view) {
  stopAnimatedViews();
  state.view = view;
  render();
  saveProgress();
}

// 다시 그린 뒤 같은 버튼을 찾을 선택자 — id, 없으면 data-* 속성(카드마다 data-format="…" 등이 있다)
function focusSelectorFor(element) {
  if (!element || element === screen || !screen.contains(element)) return null;
  if (element.id) return `#${CSS.escape(element.id)}`;
  const data = [...element.attributes].filter((attr) => attr.name.startsWith("data-")).map((attr) => `[${attr.name}="${CSS.escape(attr.value)}"]`).join("");
  return data ? `${element.localName}${data}` : null;
}

function resetGame() {
  stopAnimatedViews();
  Object.assign(state, {
    view: "landing",
    step: 0,
    selectedDistrictId: DISTRICTS[0].id,
    districtId: null,
    formatId: null,
    menuIds: [],
    beanTierId: null,
    ownerRoleId: null,
    supplyModeId: null,
    hourPlanId: "standard",
    staffingId: "full",
    businessTypeId: "sole",
    campaign: null,
    simulation: null,
    reports: [],
    selectedActions: [],
    restaurantName: "온도커피",
    setupCash: GAME_CONFIG.startingCash,
    ownerStats: { kind: 3, smart: 3, charm: 3 },
    ownerLookId: "classic",
    ownerHairId: "black",
    capitalId: "standard",
    equipmentId: null,
    researchBought: [],
    lastRemaining: null,
    loanUnits: 0,
    pageStart: null,
    everFired: false,
    bakeryGearBought: false,
    pendingExperiment: null,
    lastSpendLines: null,
    quickSetup: true,
    campaignMode: "chapters",
    tutorialShown: false,
    dayDecisions: [],
  });
  render();
}

// 리그 링크(?rule=)로 들어온 수업은 라운드 조건(상권·카페 종류·사장 근무)을 미리 고르고, 조건 밖 선택은 잠근다.
function applyRuleLock() {
  const rule = leagueRule(state.learning?.rule);
  if (!rule) return;
  if (rule.district) state.selectedDistrictId = state.districtId = rule.district;
  if (rule.formats?.length === 1) pickFormat(rule.formats[0]);
  else if (state.formatId && !formatAllowed(rule, state.formatId)) state.formatId = null;
  if (rule.ownerRole) state.ownerRoleId = rule.ownerRole;
}

// 리그 사장 시간 조건 — 지금까지 일한 시간 + 남은 날을 지금 계획(영업시간·직원 편성, 예약한 조건 변경 포함)대로 다 일한 경우.
// 직접 영업하는 날 쉰 시간은 그 달 같은 요일 수만큼 곱해지므로(campaign.js) 그 점도 같이 알린다.
function leagueHoursNote() {
  const rule = leagueRule(state.campaign?.learning?.rule);
  if (!rule?.minOwnerHours) return "";
  const campaign = state.campaign;
  let sim = state.simulation;
  if (state.pendingExperiment) {
    try {
      sim = RestaurantSimulation.fromState(sim.exportState());
      applyCondition(sim, state.pendingExperiment, { bakeryGearBought: state.bakeryGearBought });
    } catch { sim = state.simulation; }
  }
  let doneMinutes = campaign.ownerMinutesTotal;
  let days = 0;
  for (let month = campaign.months.length + 1; month <= 12; month += 1) {
    const info = monthInfo(month);
    // 마감 전인 이번 달에 이미 영업한 대표일은 실제 시간으로 센다
    const current = month === campaign.month;
    if (current && campaign.weekdayReport) doneMinutes += campaign.weekdayReport.metrics.ownerMinutes * info.weekdays;
    else days += info.weekdays;
    if (current && campaign.weekendReport) doneMinutes += campaign.weekendReport.metrics.ownerMinutes * info.weekends;
    else days += info.weekends;
  }
  const done = doneMinutes / 60;
  const projected = done + (days * sim.ownerBaseMinutes()) / 60;
  // 조건 판정은 소수점까지 하므로 3,599.6시간을 3,600으로 올려 보이지 않게 내림한다
  const hours = (value) => Math.floor(value).toLocaleString("ko-KR");
  const head = `리그 조건 사장 연 ${hours(rule.minOwnerHours)}시간 이상`;
  if (!days) {
    const met = done >= rule.minOwnerHours;
    return `<p id="league-hours" class="${met ? "setup-note" : "detail-warning"}">${head} · 올해 ${hours(done)}시간 · ${met ? "충족" : "<b>미달 — 순위에서 빠지고 참고 기록이 됩니다</b>"}</p>`;
  }
  const short = projected < rule.minOwnerHours;
  // 영업시간이 사장 근무 예산보다 짧으면 영업시간이, 아니면 직원 편성·휴식이 사장 시간을 정한다
  const fix = sim.ownerBaseMinutes() < sim.ownerRole.hoursPerDay * 60 ? "영업시간을 늘리세요" : "직원 편성을 줄여 사장 시간을 늘리거나, 영업 중 쉬는 시간을 줄이세요";
  return `<p id="league-hours" class="${short ? "detail-warning" : "setup-note"}">${head} · 지금까지 ${hours(done)}시간, 남은 ${days}일을 지금 계획대로 다 일하면 연 ${hours(projected)}시간.${short ? ` <b>조건 미달</b> — ${fix}.` : ""} 직접 영업하는 날 1시간 쉬면 그 달 같은 요일 수만큼(평일이면 약 22시간) 줄어듭니다.</p>`;
}

// ── 한 화면 맞춤 ─────────────────────────────────────────────
// 내용이 뷰포트를 넘치면 화면 전체를 조금 줄여 스크롤 없이 다 보이게 한다.
// 가독성이 최우선 — 화면마다 줄여도 되는 하한을 따로 둔다.
function fitScreenToViewport() {
  // 글씨를 축소하지 않는다. 작은 화면에서는 자연스럽게 스크롤한다.
  screen.style.zoom = "";
}

window.addEventListener("resize", () => fitScreenToViewport());

let shownScreen = null;  // 마지막으로 그린 화면(화면 + 위저드 단계·달)
let pressed = null;      // 방금 누른 버튼 — Safari는 누른 버튼에 포커스를 주지 않아 따로 기억한다
screen.addEventListener("click", (event) => { pressed = event.target.closest("button"); }, true);
// 호버로 살짝 뜬 만큼(transform)은 빼고 잰다 — 다시 그린 카드는 아직 호버 전이다
const layoutTop = (element) => element.getBoundingClientRect().top - new DOMMatrixReadOnly(getComputedStyle(element).transform).m42;

function render() {
  const scrollY = window.scrollY;
  const focused = document.activeElement;
  const focusInScreen = screen.contains(focused);
  // 다시 그린 뒤 같은 자리에 둘 기준: 포커스가 있는 버튼, 없으면 방금 누른 버튼
  const anchor = focusInScreen && focused !== screen ? focused : screen.contains(pressed) ? pressed : null;
  const anchorSelector = focusSelectorFor(anchor);
  const anchorTop = anchor && layoutTop(anchor);
  pressed = null;
  document.body.dataset.view = state.view;
  sounds.ambience(state.view === "operations");
  if (state.view === "landing") renderLanding();
  else if (state.view === "wizard") renderWizard();
  else if (state.view === "brief") renderBrief();
  else if (state.view === "operations") renderOperations();
  else if (state.view === "report") renderReport();
  else if (state.view === "monthClose") renderMonthClose();
  else if (state.view === "monthPlan") renderImprovements();
  else if (state.view === "final") renderYearEnd();
  if (["report", "monthClose", "final"].includes(state.view)) compactReport();
  if (state.learning && state.view !== "landing") screen.querySelector(state.view === "operations" ? ".ledger-card" : "section")?.insertAdjacentHTML("afterbegin", `<div class="source-strip">익명 수업 ${escapeHtml(state.learning.classCode)}${leagueRule(state.learning.rule) ? ` · <strong>리그 ${state.learning.rule} 조건: ${ruleSummary(leagueRule(state.learning.rule))}</strong>` : ""} · 공통 자본 1억 5천만원 · ${state.learning.goal === "hours" ? "사장 노동시간 비교" : "현금과 손익 구분"} <button class="text-button learning-open" type="button">교육 결과 저장</button></div>`);
  // 화면 아래 출처 바: 지금 화면의 숫자가 어느 공공데이터·가정에서 왔는지 계속 보여 준다.
  const barDistrictId = state.simulation?.district?.id ?? state.districtId;
  if (sourceBar) sourceBar.innerHTML = sourceLine({ view: state.view, stepId: state.view === "wizard" ? activeSteps()[state.step]?.id : null, district: barDistrictId ? getById(DISTRICTS, barDistrictId) : null });
  // 렌더 직후 두 프레임 뒤(폰트·캔버스 마운트 반영 후)에 화면을 맞춘다
  requestAnimationFrame(() => requestAnimationFrame(fitScreenToViewport));
  // 같은 화면을 다시 그리면(카드 선택·채용 등) 보던 자리와 누른 버튼을 지키고, 다른 화면이면 맨 위에서 시작한다
  const key = `${state.view}:${state.view === "wizard" ? state.step : state.campaign?.month ?? ""}`;
  const sameScreen = key === shownScreen;
  shownScreen = key;
  if (sameScreen) {
    screen.querySelectorAll(".enter-up").forEach((element) => element.classList.remove("enter-up"));  // 등장 효과는 처음 들어올 때만
    window.scrollTo(0, scrollY);
    const again = anchorSelector && screen.querySelector(anchorSelector);
    // 위(남는 운전자금 줄 등)가 늘거나 줄어도 누른 버튼이 손가락 아래 그대로 있게
    if (again?.getClientRects().length) window.scrollBy(0, layoutTop(again) - anchorTop);
    // 퇴사 버튼은 순번(data-fire="0")이라 다시 찾으면 다음 직원 버튼이다 — 포커스를 돌려주지 않는다
    if (again && anchor === focused && !again.matches("[data-fire]")) again.focus({ preventScroll: true });
    if (focusInScreen && !screen.contains(document.activeElement)) screen.focus({ preventScroll: true });
  } else requestAnimationFrame(() => {
    window.scrollTo(0, 0);
    // 그사이 첫 영업일 안내 등이 포커스를 가져갔으면 그대로 둔다
    if (document.activeElement === document.body || document.activeElement === focused) screen.focus({ preventScroll: true });
  });
}

function renderLanding() {
  const saved = platform.readSession();
  topbarStatus.innerHTML = "";
  screen.innerHTML = `
    <section class="hero-screen enter-up">
      <div class="hero-copy">
        <div>
          <p class="eyebrow">서울 카페 창업 시뮬레이션</p>
          <h1>OPEN<br />IN <em>SEOUL</em><small class="hero-cafe-tag">: CAFE</small></h1>
          <p class="hero-subtitle">나도 서울에서<br /><em>카페 하나 차려보려고~</em></p>

          ${saved?.version === DATA_VERSION ? `<button class="secondary-button" id="continue-game" type="button">${saved.state?.campaign ? `${saved.state.campaign.month}월` : "개업 준비"} 이어 하기 · ${escapeHtml(saved.state?.restaurantName ?? "저장 기록")}</button>` : ""}
          ${saved && saved.version !== DATA_VERSION ? `<p class="setup-note">계산 기준이 갱신되어 이전 버전은 이어 할 수 없습니다. 새 게임을 시작하면 저장이 교체됩니다. <button class="text-button" id="export-old-save" type="button">이전 기록 JSON 보관</button></p>` : ""}
          <div class="hero-cta-row is-primary">
            <button class="primary-button is-hero is-mega" id="start-game" aria-label="3가지 결정으로 개업하기" type="button"><span>3가지 결정으로 개업하기</span></button>
          </div>
          <button class="text-button" id="advanced-setup" type="button">원두·집기·메뉴까지 직접 설계하기</button>
          <p class="hero-class-links">수업에서 쓰기: <button class="text-button learning-open" type="button">${state.learning ? `${escapeHtml(state.learning.classCode)} 수업 참여 중 · 결과 저장` : "익명 수업 참여"}</button> · <a class="text-button" href="./education.html" target="_blank" rel="noopener">강사용 결과 도구</a></p>
        </div>
        <div class="hero-meta">
          <div><span class="meta-label">캠페인</span><strong>1월 → 12월</strong></div>
          <div><span class="meta-label">상권</span><strong>서울 5곳</strong></div>
          <div><span class="meta-label">시작 자본</span><strong>9천만 ~ 2.4억 · 선택</strong></div>
        </div>
      </div>
      <div class="hero-visual" aria-label="해질녘 서울 골목의 카페 일러스트레이션">
        <canvas class="hero-city-canvas" id="hero-canvas"></canvas>
        <div class="hero-sticker">ONE<br />MORE<br />SHIFT</div>
        <div class="hero-budget">
          <span class="meta-label">수천만 원을 쓰기 전에,</span>
          <strong>먼저 15분만 투자해서<br />카페 한 번 운영해보세요.</strong>
          <span class="meta-label">매출보다 중요한 ‘사장 시급’까지 계산합니다.</span>
        </div>
      </div>
    </section>
  `;
  document.querySelector("#start-game").addEventListener("click", () => {
    sounds.click();
    resetGame();
    state.quickSetup = true;
    state.beanTierId = "standard";
    state.equipmentId = "standard";
    state.ownerRoleId = state.learning ? "fulltime" : "peak";   // 수업은 같은 조건 비교를 위해 풀타임으로 시작
    state.supplyModeId = "bake";
    applyRuleLock();
    state.pageStart = null;
    recordPageStart();
    setView("wizard");
  });
  document.querySelector("#advanced-setup").addEventListener("click", () => {
    resetGame();
    state.quickSetup = false;
    state.campaignMode = "full";
    applyRuleLock();
    recordPageStart();
    setView("wizard");
  });
  heroScene = new HeroScene(document.querySelector("#hero-canvas"));
  document.querySelector("#continue-game")?.addEventListener("click", restoreProgress);
  document.querySelector("#export-old-save")?.addEventListener("click", () => downloadFile("open-in-seoul-previous-save.json", JSON.stringify(saved, null, 2), "application/json"));
  heroScene.start();
}

function downloadFile(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sparklineSvg(values, color) {
  const width = 260;
  const height = 56;
  const max = Math.max(...values);
  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * width;
    const y = height - (value / max) * (height - 8) - 4;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  const last = points.split(" ").at(-1).split(",");
  return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" aria-hidden="true">
    <line x1="0" y1="52" x2="260" y2="52" stroke="#c9c4b8" stroke-width="1" />
    <polyline points="${points}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
    <circle cx="${last[0]}" cy="${last[1]}" r="4" fill="${color}" />
  </svg>`;
}

// 사장 꾸미기·가게 이름 단계는 뺐다 — 이름은 첫날 아침 브리핑에서 정한다
const WIZARD_STEPS = [
  {
    id: "capital", label: "자본·내 시간", kicker: "01 / YOUR LIMITS",
    title: "얼마를 걸고,", accent: "얼마나 일할까요?",
    lede: "시작 자본과 하루 몇 시간 바에 설지 정합니다. 직원 인건비는 뒤에서 고르는 상권(시급)과 카페 유형이 정하고, 일한 시간은 모두 사장 시급 계산에 들어갑니다.",
  },
  {
    id: "district", label: "상권", kicker: "01 / READ THE CITY",
    title: "어디에 열 것인가.", accent: "먼저, 동네를 보세요.",
    lede: "유동인구 총량은 아무것도 알려주지 않습니다. 시세·매출·시급을 나란히 놓고 고르세요.",
  },
  {
    id: "format", label: "카페 유형", kicker: "02 / CHOOSE THE SHOP",
    title: "누가 이 커피를", accent: "만들 것인가.",
    lede: "혼자 다 할지, 바리스타를 둘지, 베이커까지 둘지. 이 선택이 좌석·제조력·매일 나가는 시급을 통째로 정합니다.",
  },
  {
    id: "bean", label: "원두", kicker: "03 / CHOOSE THE BEAN",
    title: "원가율과 맛은", accent: "같은 손잡이입니다.",
    lede: "싼 원두는 원가를 줄이고 리뷰를 깎습니다. 스페셜티는 그 반대고요. 크레마 두께를 보세요.",
  },
  {
    id: "equipment", label: "집기", kicker: "03-2 / BUY THE GEAR",
    title: "머신과 집기에", accent: "얼마를 쓸 겁니까.",
    lede: "중고로 아끼면 손이 느려지고, 하이엔드는 자본을 먹습니다. 이 돈은 지금, 통장에서 바로 나갑니다.",
  },
  {
    id: "supply", label: "디저트 조달", kicker: "04 / SUPPLY THE CASE",
    title: "직접 구울 것인가,", accent: "받아서 팔 것인가.",
    lede: "베이커를 두면 인건비가 무겁지만 갓 구운 것이 무기가 됩니다. 납품받으면 원가와 인건비가 내려가는 대신 어디서나 먹을 수 있는 맛이 됩니다.",
    onlyBakery: true,
  },
  {
    id: "menu", label: "메뉴", kicker: "05 / BUILD THE MENU",
    title: "세 잔으로", accent: "승부합니다.",
    lede: "첫 번째로 고른 것이 시그니처입니다. 커피만으로는 객단가가 오르지 않고, 디저트만으로는 아침이 비어요.",
  },
  {
    id: "business", label: "사업자", kicker: "07 / REGISTER THE BUSINESS",
    title: "개인입니까,", accent: "법인입니까.",
    lede: "기본세율 비교 연습입니다. 일반 영리법인 2026 기본세율을 참고하며 실제 공제·소규모법인 별도 세율 등은 반영하지 않습니다.",
  },
];

function setupCosts() {
  const district = getById(DISTRICTS, state.districtId);
  const format = getById(FORMATS, state.formatId);
  // 보증금·권리금·인테리어는 평수에 비례한다. 상권만 골라서는 계약이 아니다 —
  // 평수(업태)까지 정해야 임대 비용이 청구된다. 시세표는 12평 기준.
  const pyeongFactor = format ? (format.pyeong ?? LEASE_BASE_PYEONG) / LEASE_BASE_PYEONG : 0;
  const lease = district && format
    ? Math.round((district.lease.deposit + district.lease.keyMoney + district.lease.fitout) * pyeongFactor)
    : 0;
  // 보증금은 계약이 끝나면 돌아오지만 그동안 묶이고, 권리금·인테리어는 돌려받기 어렵다 — 따로 보여준다
  const deposit = lease ? Math.round(district.lease.deposit * pyeongFactor) : 0;
  const keyMoney = lease ? Math.round(district.lease.keyMoney * pyeongFactor) : 0;
  const formatCost = format?.setupCost ?? 0;
  // 준비 단계의 선택 하나하나가 여기로 모여 자본금에서 빠진다
  const equipment = getById(EQUIPMENT_TIERS, state.equipmentId);
  const equipmentCost = equipment?.cost ?? 0;
  const beanStock = getById(BEAN_TIERS, state.beanTierId)?.initialStock ?? 0;
  const checklist = district ? GAME_CONFIG.openingChecklistCost : 0;
  // 베이커리라면 디저트 조달 방식이 집기 비용을 정한다 — 직접 굽기는 오븐·발효기, 납품은 쇼케이스
  const supplyMode = state.formatId === "bakery_cafe" ? getById(SUPPLY_MODES, state.supplyModeId) : null;
  const supplyGear = supplyMode?.gearCost ?? 0;
  const businessSetup = getById(BUSINESS_TYPES, state.businessTypeId)?.setupCost ?? 0;
  const total = lease + formatCost + equipmentCost + beanStock + checklist + supplyGear + businessSetup;
  const baseCapital = getById(CAPITAL_OPTIONS, state.capitalId)?.amount ?? GAME_CONFIG.startingCash;
  const loan = (state.loanUnits ?? 0) * LOAN_UNIT;
  const capital = baseCapital + loan;
  const monthly = district && format ? monthlyFixedCost({
    format, district, supplyMode, loan,
    hourPlan: getById(HOUR_PLANS, state.hourPlanId ?? "standard"),
    staffing: getById(STAFFING_PLANS, state.staffingId ?? "full"),
    annualKeeping: getById(BUSINESS_TYPES, state.businessTypeId)?.annualKeeping ?? 0,
  }) : 0;
  return {
    district, format, lease, formatCost, equipment, equipmentCost, beanStock,
    total, capital, baseCapital, loan, remaining: capital - total, monthly,
    lines: [
      deposit ? { label: "보증금 · 계약 끝나면 반환", value: deposit } : null,
      keyMoney ? { label: "권리금 · 회수 불확실", value: keyMoney } : null,
      lease ? { label: "인테리어 · 회수 불가", value: lease - deposit - keyMoney } : null,
      format ? { label: `${format.name} 설비 공사`, value: formatCost } : null,
      equipment ? { label: equipment.name, value: equipmentCost } : null,
      supplyGear ? { label: supplyMode.gearLabel, value: supplyGear } : null,
      beanStock ? { label: "원두·부자재 선매입", value: beanStock } : null,
      checklist ? { label: "개업 행정·보험", value: checklist } : null,
      businessSetup ? { label: "사업자 설립", value: businessSetup } : null,
    ].filter(Boolean),
  };
}

// 매출이 하나도 없을 때 남는 운전자금으로 버티는 개월 수 — 가게 고정비에 사장 생활비까지 (월 마감 예산과 같은 정의)
function runwayMonths(costs) {
  return Math.max(0, costs.remaining / (costs.monthly + GAME_CONFIG.ownerLiving)).toFixed(1);
}

function openingNote(costs) {
  const plan = getById(HOUR_PLANS, state.hourPlanId ?? "standard");
  return `<div class="setup-note opening-note">
    <strong>문 여는 날 통장 ${formatMoney(costs.remaining, true)} · 가게 고정비 ${formatMoney(costs.monthly, true)} + 내 생활비 ${formatMoney(GAME_CONFIG.ownerLiving, true)}(가정) → 매출이 하나도 없으면 ${runwayMonths(costs)}개월</strong>
    <p>가게 고정비는 월세 + 직원 인건비(4대보험·퇴직 적립 포함, ${plan.name} ${plan.open}–${plan.close}시 기준) + 대출 이자 + 기장료입니다. 전기·통신 요금과 재료비는 매출에 비례해 잡아 여기엔 없습니다. 보증금은 계약이 끝나야 돌아와 운전자금에 넣지 않았습니다. 게임은 계약한 날 바로 문을 연다고 가정합니다(공사 기간 월세 미반영).</p>
    ${costs.loan ? `<p>${loanRateNote()}</p>` : ""}
    <p>개업 전 행정</p>
    <ol>
      <li>위생교육 6시간(영업신고 전, 집합교육)</li>
      <li>보건증(건강진단결과서)</li>
      <li>구청 영업신고: 위생교육필증·보건증·임대차계약서·신분증 · 수수료 28,000원 + 면허세 27,000~67,500원(송파구 보건소, 2026-07-16)</li>
      <li>사업자등록</li>
    </ol>
    <p>위생교육비·보건증·보험은 게임 가정으로 '개업 행정·보험' 18만원에 묶었습니다.</p>
  </div>`;
}

function restaurantNameFor(menu) {
  if (!menu) return "온도커피";
  const names = {
    americano: "온도커피",
    latte: "밀크앤샷",
    signature: "구름상점",
    drip: "슬로우드립",
    ade: "과수원상회",
    cheesecake: "바스크하우스",
    croissant: "버터문",
    saltbread: "소금빵연구소",
  };
  return names[menu.id] ?? "온도커피";
}

// 베이커리를 고르지 않았다면 조달 스텝은 아예 나타나지 않는다.
function activeSteps() {
  if (state.quickSetup) return WIZARD_STEPS.filter((step) => ["capital", "district", "format"].includes(step.id));
  return WIZARD_STEPS.filter((step) => !step.onlyBakery || state.formatId === "bakery_cafe");
}

function stepComplete(stepId) {
  if (stepId === "capital") return !!state.capitalId && !!state.ownerRoleId;
  if (stepId === "equipment") return !!state.equipmentId;
  if (stepId === "supply") return !!state.supplyModeId;
  if (stepId === "district") return !!state.districtId;
  if (stepId === "format") return !!state.formatId;
  if (stepId === "bean") return !!state.beanTierId;
  if (stepId === "menu") return state.menuIds.length === GAME_CONFIG.maxMenuChoices;
  if (stepId === "business") return !!state.businessTypeId;
  return false;
}

function clearIllustrations() {
  for (const dispose of illustrationDisposers) dispose();
  illustrationDisposers = [];
}

function mountStepArt(root) {
  root.querySelectorAll("canvas[data-art-kind]").forEach((canvas) => {
    const extra = canvas.dataset.artDistrict ? getById(DISTRICTS, canvas.dataset.artDistrict) : undefined;
    const artId = canvas.dataset.artKind === "hours"
      ? getById(HOUR_PLANS, canvas.dataset.artId)
      : canvas.dataset.artId;
    illustrationDisposers.push(mountIllustration(canvas, canvas.dataset.artKind, artId, extra));
  });
}

// 페이지에 들어선 순간의 잔액을 기억해 둔다 — "이 페이지에서 뭐가 얼마 빠졌나"의 기준점
function recordPageStart() {
  const costs = setupCosts();
  state.pageStart = {
    remaining: costs.remaining,
    lines: Object.fromEntries(costs.lines.map((line) => [line.label, line.value])),
  };
}

function goToStep(index) {
  if (index < 0) {
    resetGame();
    return;
  }
  state.step = Math.min(index, WIZARD_STEPS.length - 1);
  recordPageStart();
  sounds.click();
  setView("wizard");
}

function advanceStep() {
  const step = activeSteps()[state.step];
  if (!stepComplete(step.id)) return;
  if (state.step === activeSteps().length - 1) {
    startCampaign();
    return;
  }
  recordPageStart();
  state.step += 1;
  sounds.bell();
  setView("wizard");
}

function pickFormat(id) {
  state.formatId = id;
  if (state.quickSetup) state.menuIds = id === "bakery_cafe" ? ["americano", "latte", "saltbread"] : id === "specialty_cafe" ? ["signature", "latte", "cheesecake"] : ["americano", "latte", "cheesecake"];
  if (id !== "bakery_cafe") state.menuIds = state.menuIds.filter((menuId) => !getById(MENUS, menuId)?.bakeryOnly);
}

function choiceCard({ id, attr, name, sub, art, artExtra, meta, selected, disabled, size = "" }) {
  return `
    <button class="choice-card ${size} ${selected ? "is-selected" : ""}" data-${attr}="${id}" type="button" ${disabled ? "disabled" : ""}>
      <span class="choice-art"><canvas data-art-kind="${art.kind}" data-art-id="${art.id}" ${artExtra ? `data-art-district="${artExtra}"` : ""} aria-hidden="true"></canvas></span>
      <span class="choice-body">
        <span class="choice-name">${name}</span>
        ${sub ? `<span class="choice-sub">${sub}</span>` : ""}
        ${meta?.length ? `<span class="choice-meta">${meta.map((m) => `<b>${m}</b>`).join("")}</span>` : ""}
      </span>
      <span class="choice-check" aria-hidden="true">✓</span>
    </button>`;
}

function districtStepMarkup() {
  const lock = leagueRule(state.learning?.rule);
  const selected = getById(DISTRICTS, state.selectedDistrictId);
  const lease = selected.lease;
  const { area, dongs } = selected.public;
  const survival = survivalFor(selected);
  const more = (key, summary, inner) => `<details class="detail-more" data-key="${key}" ${openDetails.has(key) ? "open" : ""}><summary>${summary}</summary><div class="detail-more-body">${inner}</div></details>`;
  const row = (title, text, extra = "") => `<div class="research-row ${extra}"><span class="research-title">${title}</span><span class="research-text ${extra === "is-locked" ? "is-blurred" : ""}" ${extra === "is-locked" ? 'aria-hidden="true"' : ""}>${text}</span></div>`;
  return `
    <div class="district-layout">
      <div class="district-picker">
        ${DISTRICTS.map((district) => choiceCard({
          id: district.id, attr: "district", name: district.name, sub: district.tagline,
          art: { kind: "district", id: district.id },
          meta: [`12평 월세 ${formatMoney(district.lease.monthlyRent, true)}`, `점포당 월매출 ${formatMoney(district.public.area.salesPerStoreMonthly / 10000, true)}`, ...(lock?.district && district.id !== lock.district ? ["🔒 리그 조건 밖"] : [])],
          selected: district.id === state.districtId,
          disabled: !!lock?.district && district.id !== lock.district,
          size: "is-compact",
        })).join("")}
      </div>
      <aside class="district-detail">
        <div class="detail-art"><canvas data-art-kind="district" data-art-id="${selected.id}" aria-hidden="true"></canvas>
          <div class="detail-art-label"><span>${selected.number}</span><strong>${selected.shortName}</strong></div>
        </div>
        <div class="detail-body">
          <p class="detail-desc">${selected.description}</p>
          <dl class="key-stats" aria-label="${dongs.join("·")} 공공데이터 ${PUBLIC_META.quarter}">
            <div><dt>12평 월세</dt><dd>${formatMoney(lease.monthlyRent, true)}</dd></div>
            <div><dt>점포당 월매출</dt><dd>${formatMoney(area.salesPerStoreMonthly / 10000, true)}</dd><small>서울 ${formatMoney(SEOUL_AVERAGE.salesPerStoreMonthly / 10000, true)}</small></div>
            <div><dt>3년 생존율</dt><dd>${survival.rate}%</dd><small>서울 ${SEOUL_AVERAGE.survival3y}%</small></div>
          </dl>
          <p class="detail-warning">${selected.warning}</p>
          ${more("public", `공공데이터 전체 · ${dongs.join("·")}`, `${publicRows(selected).map(([title, text]) => row(title, text, "is-open is-public")).join("")}<button class="text-button source-toggle" type="button">출처·계산 방법</button>`)}
          ${more("lease", `계약 비용 · 보증금 ${formatMoney(lease.deposit, true)} · 권리금 ${formatMoney(lease.keyMoney, true)}`, `<div class="lease-sheet">
              <div><span>보증금</span><b>${formatMoney(lease.deposit)}</b></div>
              <div><span>권리금</span><b>${formatMoney(lease.keyMoney)}</b></div>
              <div><span>월세</span><b>${formatMoney(lease.monthlyRent)}</b></div>
              <div><span>인테리어</span><b>${formatMoney(lease.fitout)}</b></div>
            </div><p class="lease-note">12평 기준·평수 비례. 월세는 공공데이터, 보증금은 월세 10개월(관행 가정), 권리금·인테리어는 게임 가정입니다.</p>`)}
          ${more("notes", "상권 메모 · 게임 가정(카페 운영자 확인 전)", Object.values(selected.research).map((insight) => row(insight.title, insight.text, "is-open")).join(""))}
        </div>
      </aside>
    </div>`;
}

function renderWizard() {
  const steps = activeSteps();
  // 아직 끝나지 않은 첫 단계보다 앞으로는 못 간다 — 레일 점프·예전 저장 복원으로 단계를 건너뛰지 않게
  const firstOpen = steps.findIndex((item) => !stepComplete(item.id));
  if (firstOpen !== -1 && state.step > firstOpen) state.step = firstOpen;
  if (state.step >= steps.length) state.step = steps.length - 1;
  const step = steps[state.step];
  const costs = setupCosts();
  // 방금 선택으로 "뭐 때문에 얼마"가 빠졌는지 — 항목 diff로 사유까지 보여준다
  const budgetDelta = state.lastRemaining == null ? 0 : costs.remaining - state.lastRemaining;
  let deltaReason = "";
  if (budgetDelta !== 0) {
    const prevLines = state.lastSpendLines ?? {};
    const changed = costs.lines.find((line) => (prevLines[line.label] ?? 0) < line.value)
      ?? costs.lines.find((line) => !(line.label in prevLines));
    deltaReason = changed?.label ?? "";
  }
  state.lastSpendLines = Object.fromEntries(costs.lines.map((line) => [line.label, line.value]));
  state.lastRemaining = costs.remaining;
  const spentLines = costs.lines.filter((line) => line.value > 0);
  const spentTotal = costs.total;
  // 이 페이지에 들어온 뒤 무엇이 얼마나 빠졌나 — 항목별로 보여준다
  const pageDiffLines = state.pageStart
    ? costs.lines
      .map((line) => ({ label: line.label, delta: line.value - (state.pageStart.lines[line.label] ?? 0) }))
      .filter((line) => line.delta > 0)
    : [];
  topbarStatus.innerHTML = "";  // 단계 표시는 위저드 바(n/전체) 하나만 둔다

  let body = "";
  const lock = leagueRule(state.learning?.rule);
  let lockedChoices = false;  // 이 페이지에 자본 부족으로 잠긴 카드가 있나 — 있으면 대출 버튼을 연다
  if (step.id === "capital") {
    body = `<div class="quick-grid"><section><h2>시작 자본</h2><div class="capital-list">${CAPITAL_OPTIONS.map((option) => `<button class="repday ${state.capitalId === option.id ? "is-selected" : ""}" data-capital="${option.id}" type="button" ${state.learning && option.id !== "standard" ? "disabled" : ""}><b>${option.name} · ${formatMoney(option.amount)}</b><span>${option.description}</span></button>`).join("")}</div></section>
      <section><h2>사장 근무 예산</h2><div class="capital-list">${OWNER_ROLES.map((role) => `<button class="repday ${state.ownerRoleId === role.id ? "is-selected" : ""}" data-role="${role.id}" type="button" ${lock?.ownerRole && role.id !== lock.ownerRole ? "disabled" : ""}><b>하루 ${role.hoursPerDay}시간 · ${role.name}</b><span>${role.description}</span></button>`).join("")}</div></section></div>
      ${state.quickSetup ? `<div class="setup-note"><p>표준 원두 ${formatMoney(costs.beanStock, true)}·신품 집기 ${formatMoney(costs.equipmentCost, true)}·개인사업자로 시작합니다(운전자금에서 이미 뺐습니다). 메뉴는 매장 유형에 맞춰 제안하고, 다음 경영 계획에서 바꿀 수 있습니다.</p></div>` : ""}`;
  } else if (step.id === "district") {
    body = districtStepMarkup();
  } else if (step.id === "format") {
    const leaseDistrict = getById(DISTRICTS, state.districtId);
    body = `<div class="choice-grid cols-3">${FORMATS.map((format) => {
      const factor = (format.pyeong ?? LEASE_BASE_PYEONG) / LEASE_BASE_PYEONG;
      const leaseHere = leaseDistrict
        ? Math.round((leaseDistrict.lease.deposit + leaseDistrict.lease.keyMoney + leaseDistrict.lease.fitout) * factor)
        : 0;
      const rentHere = leaseDistrict ? Math.round(leaseDistrict.lease.monthlyRent * factor) : 0;
      // 지금 잔액으로 감당 못 하는 평수는 잠근다 — 마지막에 가서 당황하지 않게
      const currentCost = state.formatId
        ? (() => { const cur = getById(FORMATS, state.formatId); const curFactor = (cur.pyeong ?? LEASE_BASE_PYEONG) / LEASE_BASE_PYEONG; return (leaseDistrict ? Math.round((leaseDistrict.lease.deposit + leaseDistrict.lease.keyMoney + leaseDistrict.lease.fitout) * curFactor) : 0) + cur.setupCost; })()
        : 0;
      const currentSupply = state.quickSetup && state.formatId === "bakery_cafe" ? getById(SUPPLY_MODES, "bake").gearCost : 0;
      const nextSupply = state.quickSetup && format.id === "bakery_cafe" ? getById(SUPPLY_MODES, "bake").gearCost : 0;
      const wouldRemain = costs.remaining + currentCost + currentSupply - (leaseHere + format.setupCost + nextSupply);
      const unaffordable = wouldRemain < 0;
      if (unaffordable) lockedChoices = true;
      const offRule = !formatAllowed(lock, format.id);
      return choiceCard({
        id: format.id, attr: "format", name: format.name, sub: format.description,
        art: { kind: "format", id: format.id },
        meta: offRule ? [`${format.pyeong}평 · ${format.seats}석`, "🔒 리그 조건 밖"] : unaffordable ? [`${format.pyeong}평 · ${format.seats}석`, `계약 ${formatMoney(leaseHere + format.setupCost, true)}`, "🔒 자본 부족 — 대출 필요"] : [
          `${format.pyeong}평 · ${format.seats}석`,
          leaseHere ? `계약 ${formatMoney(leaseHere + format.setupCost, true)}` : formatMoney(format.setupCost, true),
          rentHere ? `월세 ${formatMoney(rentHere, true)}` : (format.hires.length ? `고용 ${format.hires.length}명` : "고용 없음"),
        ],
        selected: state.formatId === format.id,
        disabled: unaffordable || offRule,
      });
    }).join("")}</div>${state.formatId ? (() => {
      const picked = getById(FORMATS, state.formatId);
      return `<figure class="store3d-wrap"><div class="store3d" id="store3d" role="img" aria-label="${picked.name} ${picked.pyeong}평 ${picked.seats}석 매장 3D 미리보기"></div><figcaption>${picked.name} · ${picked.pyeong}평 · ${picked.seats}석 예시 배치 — 평수·좌석·주방은 게임 설정을 따릅니다. 데스크톱에서는 끌어서 돌려 볼 수 있습니다. 소품 3D 모델은 Meshy AI로 만들었습니다.</figcaption></figure>`;
    })() : ""}${state.quickSetup && state.formatId ? `<div class="setup-note"><strong>제안 메뉴: ${state.menuIds.map((id) => getById(MENUS, id).name).join(" · ")}</strong><p>다음 화면에서 영업시간을 정하면 첫 영업입니다.</p></div>` : ""}`;
  } else if (step.id === "bean") {
    body = `<div class="choice-grid cols-3">${BEAN_TIERS.map((tier) => choiceCard({
      id: tier.id, attr: "bean", name: tier.name, sub: tier.description,
      art: { kind: "bean", id: tier.id },
      meta: [`원가 ${Math.round(tier.costRatio * 100)}%`, tier.quality > 0 ? `맛 +${Math.round(tier.quality * 100)}` : tier.quality < 0 ? `맛 ${Math.round(tier.quality * 100)}` : "맛 ±0"],
      selected: state.beanTierId === tier.id,
    })).join("")}</div><div class="setup-note">${coffeePriceNote()}</div>`;
  } else if (step.id === "menu") {
    const isBakery = state.formatId === "bakery_cafe";
    body = `<div class="choice-grid cols-4">${MENUS.map((menu) => {
      const order = state.menuIds.indexOf(menu.id);
      const locked = menu.bakeryOnly && !isBakery;
      return choiceCard({
        id: menu.id, attr: "menu", name: `${order === 0 ? "<i class='sig'>시그니처</i> " : ""}${menu.name}`,
        sub: locked ? "베이커리 카페에서만 만들 수 있습니다" : `${formatMoney(menu.price)} · 제조 ${menu.cook}분`,
        art: { kind: "menu", id: menu.id },
        meta: locked ? [] : [menu.bean ? "원두 등급 적용" : `원가 ${Math.round(menu.foodCost * 100)}%`, ...menu.tags.slice(0, 2)],
        selected: order >= 0, disabled: locked, size: "is-tile",
      });
    }).join("")}</div>`;
  } else if (step.id === "equipment") {
    body = `<div class="choice-grid cols-3">${EQUIPMENT_TIERS.map((tier) => {
      const currentCost = getById(EQUIPMENT_TIERS, state.equipmentId)?.cost ?? 0;
      const unaffordable = costs.remaining + currentCost - tier.cost < 0;
      if (unaffordable) lockedChoices = true;
      return choiceCard({
        id: tier.id, attr: "equipment", name: `${tier.icon} ${tier.name}`, sub: tier.description,
        art: { kind: "equipment", id: tier.id },
        meta: unaffordable ? [`지금 결제 ${formatMoney(tier.cost, true)}`, "🔒 자본 부족 — 대출 필요"] : [`지금 결제 ${formatMoney(tier.cost, true)}`, tier.cookSpeed !== 1 ? `제조 ${tier.cookSpeed > 1 ? "+" : ""}${Math.round((tier.cookSpeed - 1) * 100)}%` : "제조 기준", tier.quality ? `맛 ${tier.quality > 0 ? "+" : ""}${Math.round(tier.quality * 100)}` : "맛 ±0"],
        selected: state.equipmentId === tier.id,
        disabled: unaffordable,
      });
    }).join("")}</div>`;
  } else if (step.id === "supply") {
    const baseSeats = getById(FORMATS, "bakery_cafe").seats;
    body = `<div class="choice-grid cols-3">${SUPPLY_MODES.map((mode) => choiceCard({
      id: mode.id, attr: "supply", name: `${mode.icon} ${mode.name}`, sub: mode.description,
      art: { kind: "format", id: mode.id === "bake" ? "bakery_cafe" : "specialty_cafe" },
      meta: [
        `${mode.gearLabel} +${formatMoney(mode.gearCost, true)}`,
        mode.seatsDelta >= 0 && mode.id === "buy"
          ? `좌석 ${baseSeats + mode.seatsDelta}석 — 주방이 작아 +${mode.seatsDelta}석`
          : `좌석 ${baseSeats}석 — 주방 확장이 좌석을 먹습니다`,
        mode.needsBaker ? "베이커 고용" : "베이커 없음",
        mode.quality > 0 ? "맛 +6" : "맛 −5 · 재료비 −28%",
      ],
      selected: state.supplyModeId === mode.id,
    })).join("")}</div>`;
  } else if (step.id === "business") {
    body = `<div class="choice-grid cols-3">${BUSINESS_TYPES.map((type) => choiceCard({
      id: type.id, attr: "business", name: type.name, sub: `${type.description}<br /><em class="advice">${type.advice}</em>`,
      art: { kind: "business", id: type.id },
      meta: [type.setupCost ? `설립 ${formatMoney(type.setupCost, true)}` : "설립비 없음", `기장료(세무 장부 대행) ${formatMoney(type.annualKeeping, true)}/년`],
      selected: state.businessTypeId === type.id,
    })).join("")}</div>`;
  }

  // 마지막 단계에서는 문 여는 날 통장으로 몇 달 버티는지와 개업 전 행정을 함께 보여준다
  if (state.step === steps.length - 1 && costs.monthly) body += openingNote(costs);

  // 돈이 안 되면 문을 못 연다. 자본을 늘리거나 더 싼 선택으로 돌아가야 한다.
  const broke = costs.remaining < 0 && !!state.districtId && !!state.formatId;
  const ready = stepComplete(step.id) && !(broke && state.step === steps.length - 1);
  const last = state.step === steps.length - 1;
  const nextLabel = last ? (broke ? "자본이 부족합니다 — 선택을 바꾸세요" : "가게 문 열 준비") : `${steps[state.step + 1].label} 고르기`;
  const hint = step.id === "menu" ? `${state.menuIds.length} / ${GAME_CONFIG.maxMenuChoices} 선택` : "";

  screen.innerHTML = `
    <section class="wizard">
      <header class="wizard-bar">
        <button class="back-control" id="wizard-back" type="button"><span aria-hidden="true">←</span>${state.step === 0 ? "처음으로" : steps[state.step - 1].label}</button>
        <details class="setup-steps"><summary>${state.step + 1}/${steps.length} · ${step.label} <small>전체 단계</small></summary><ol class="step-rail">
          ${steps.map((item, index) => `<li class="${index === state.step ? "is-current" : ""} ${index < state.step || stepComplete(item.id) ? "is-done" : ""}"><button data-step="${index}" type="button" ${firstOpen !== -1 && index > firstOpen ? "disabled" : ""}><b>${String(index + 1).padStart(2, "0")}</b><span>${item.label}</span></button></li>`).join("")}
        </ol></details>
        <div class="capital-tracker ${budgetDelta < 0 ? "is-flash" : ""}">
          <div class="ct-now"><span class="ct-label">남는 <br />운전자금</span><strong class="${costs.remaining < 300 ? "is-danger" : ""}">${formatMoney(costs.remaining)}</strong></div>
          ${costs.monthly ? `<div class="ct-runway" title="가게 고정비(월세 + 직원 인건비·4대보험·퇴직 적립 + 대출 이자 + 기장료) + 사장 생활비 ${formatMoney(GAME_CONFIG.ownerLiving, true)}(게임 가정)">매출 0원이면 <b>${runwayMonths(costs)}개월</b> 버팀 · 고정비 ${formatMoney(costs.monthly, true)} + 생활비 ${formatMoney(GAME_CONFIG.ownerLiving, true)}</div>` : ""}
          ${pageDiffLines.length ? `<div class="ct-diff">
            <em>이 페이지에서 ${formatMoney(state.pageStart.remaining)} →</em>
            ${pageDiffLines.map((line) => `<span class="ct-diff-line"><i>${line.label}</i><b>−${formatMoney(line.delta)}</b></span>`).join("")}
          </div>` : ""}
          ${costs.loan ? `<div class="ct-loan">대출 ${formatMoney(costs.loan, true)} · 월 이자 ${formatMoney(costs.loan * LOAN_ANNUAL_RATE / 12)}</div>` : ""}
          ${(costs.remaining < 1500 || lockedChoices) && state.loanUnits < LOAN_MAX_UNITS ? `<button class="ct-loan-btn" id="take-loan" type="button">＋ ${formatMoney(LOAN_UNIT, true)} 대출받기 <small>월 이자 ${formatMoney(LOAN_UNIT * LOAN_ANNUAL_RATE / 12)}</small></button>` : ""}
        </div>
      </header>

      <div class="wizard-head">
        <h1>${step.title}<em>${step.accent}</em></h1>
        <p class="lede">${step.lede}</p>
      </div>

      <div class="wizard-body">${body}</div>

      <footer class="wizard-foot">
        <div class="foot-summary">
          ${state.districtId ? `<span class="chip">${getById(DISTRICTS, state.districtId).shortName}</span>` : ""}
          ${state.formatId ? `<span class="chip">${getById(FORMATS, state.formatId).name}</span>` : ""}
          ${state.beanTierId ? `<span class="chip">${getById(BEAN_TIERS, state.beanTierId).name}</span>` : ""}
          ${state.menuIds.map((id, index) => `<span class="chip ${index === 0 ? "is-accent" : ""}">${getById(MENUS, id).name}</span>`).join("")}
          ${state.ownerRoleId ? `<span class="chip">${getById(OWNER_ROLES, state.ownerRoleId).name}</span>` : ""}
          ${step.id === "business" && state.businessTypeId ? `<span class="chip">${getById(BUSINESS_TYPES, state.businessTypeId).name}</span>` : ""}
          ${hint ? `<span class="foot-hint">${hint}</span>` : ""}
        </div>
        <div class="spend-strip" title="지금까지의 개업 지출">
          ${spentLines.length
            ? `${spentLines.map((line) => `<span class="spend-item">${line.label} <b>−${formatMoney(line.value, true)}</b></span>`).join("")}
               <span class="spend-total">쓴 돈 −${formatMoney(spentTotal, true)}</span>`
            : `<span class="spend-item">아직 쓴 돈이 없습니다. 지금부터의 선택 하나하나가 여기 쌓입니다.</span>`}
        </div>
        <button class="cta" id="wizard-next" type="button" ${ready ? "" : "disabled"}><span>${nextLabel}</span><span aria-hidden="true">→</span></button>
      </footer>
    </section>`;

  clearIllustrations();
  mountStepArt(screen);
  // 3D 매장 미리보기 — three.js와 모델은 이 화면에서만 불러온다. 다시 그리면 이전 장면을 정리한다.
  const store3d = screen.querySelector("#store3d");
  if (store3d) {
    const loading = new AbortController();
    let dispose = () => {};
    illustrationDisposers.push(() => { loading.abort(); dispose(); });
    import("./store3d.js?release=20261103a")
      .then(({ mountStore3d }) => mountStore3d(store3d, { format: getById(FORMATS, state.formatId), district: state.districtId, signal: loading.signal }))
      .then((done) => { if (loading.signal.aborted) done(); else dispose = done; })
      .catch(() => store3d.closest("figure")?.remove());
  }
  screen.querySelectorAll("details[data-key]").forEach((details) => details.addEventListener("toggle", () => {
    if (details.open) openDetails.add(details.dataset.key); else openDetails.delete(details.dataset.key);
  }));

  document.querySelector("#take-loan")?.addEventListener("click", () => {
    if (state.loanUnits >= LOAN_MAX_UNITS) return;
    state.loanUnits += 1;
    sounds.good();
    toast(`${formatMoney(LOAN_UNIT, true)} 대출 실행. 매달 이자 ${formatMoney(LOAN_UNIT * LOAN_ANNUAL_RATE / 12)}이 원장에 찍힙니다.`);
    setView("wizard");
  });
  document.querySelector("#wizard-back").addEventListener("click", () => goToStep(state.step - 1));
  document.querySelector("#wizard-next").addEventListener("click", advanceStep);
  screen.querySelectorAll("[data-step]").forEach((button) => button.addEventListener("click", () => {
    const index = Number(button.dataset.step);
    if (firstOpen !== -1 && index > firstOpen) return;
    goToStep(index);
  }));

  screen.querySelectorAll("[data-capital]").forEach((button) => button.addEventListener("click", () => {
    if (state.learning && button.dataset.capital !== "standard") { toast("수업의 공통 자본은 1억 5천만원입니다."); return; }
    state.capitalId = button.dataset.capital;
    sounds.click();
    setView("wizard");
  }));
  screen.querySelectorAll("[data-district]").forEach((button) => button.addEventListener("click", () => {
    state.selectedDistrictId = button.dataset.district;
    state.districtId = button.dataset.district;
    sounds.click();
    setView("wizard");
  }));
  screen.querySelectorAll("[data-format]").forEach((button) => button.addEventListener("click", () => {
    pickFormat(button.dataset.format);
    sounds.click();
    setView("wizard");
  }));
  screen.querySelectorAll("[data-bean]").forEach((button) => button.addEventListener("click", () => {
    state.beanTierId = button.dataset.bean;
    sounds.click();
    setView("wizard");
  }));
  screen.querySelectorAll("[data-equipment]").forEach((button) => button.addEventListener("click", () => {
    state.equipmentId = button.dataset.equipment;
    sounds.click();
    setView("wizard");
  }));
  screen.querySelectorAll("[data-supply]").forEach((button) => button.addEventListener("click", () => {
    state.supplyModeId = button.dataset.supply;
    sounds.click();
    setView("wizard");
  }));
  screen.querySelectorAll("[data-business]").forEach((button) => button.addEventListener("click", () => {
    state.businessTypeId = button.dataset.business;
    sounds.click();
    setView("wizard");
  }));
  screen.querySelectorAll("[data-role]").forEach((button) => button.addEventListener("click", () => {
    state.ownerRoleId = button.dataset.role;
    sounds.click();
    setView("wizard");
  }));
  screen.querySelectorAll("[data-menu]").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.menu;
    if (state.menuIds.includes(id)) state.menuIds = state.menuIds.filter((menuId) => menuId !== id);
    else if (state.menuIds.length < GAME_CONFIG.maxMenuChoices) state.menuIds = [...state.menuIds, id];
    else toast("메뉴는 세 개까지만 운영할 수 있습니다.");
    sounds.click();
    setView("wizard");
  }));
}

function startCampaign() {
  if (activeSteps().some((item) => !stepComplete(item.id))) { toast("빠진 준비 단계가 있습니다"); return; }
  if (state.learning && !state.learning.pre) { openQuiz("pre", startCampaign); return; }
  if (state.learning) state.capitalId = "standard";
  const { district, format: baseFormat, remaining } = setupCosts();
  // 디저트 조달이 좌석을 정한다 — 납품이면 주방이 작아 좌석이 늘어난다
  const supplyPick = baseFormat?.bakes ? getById(SUPPLY_MODES, state.supplyModeId ?? "bake") : null;
  const format = supplyPick?.seatsDelta
    ? { ...baseFormat, seats: baseFormat.seats + supplyPick.seatsDelta }
    : baseFormat;
  const menus = state.menuIds.map((id) => getById(MENUS, id));
  // 위저드에서 이미 간판을 달았다. 비어 있을 때만 시그니처 기반 추천으로 채운다.
  if (!(state.restaurantName ?? "").trim()) state.restaurantName = restaurantNameFor(menus[0]);
  state.setupCash = remaining;
  state.simulation = new RestaurantSimulation({
    seed: state.learning ? `CLASS:${state.learning.classCode}:${DATA_VERSION}` : "OPEN_IN_SEOUL_CAFE_V1",
    district,
    format,
    menus,
    beanTier: getById(BEAN_TIERS, state.beanTierId ?? "standard"),
    ownerRole: getById(OWNER_ROLES, state.ownerRoleId ?? "fulltime"),
    hourPlan: getById(HOUR_PLANS, state.hourPlanId ?? "standard"),
    staffing: getById(STAFFING_PLANS, state.staffingId ?? "full"),
    supplyMode: getById(SUPPLY_MODES, state.supplyModeId ?? "bake"),
    ownerStats: state.ownerStats,
    equipment: getById(EQUIPMENT_TIERS, state.equipmentId ?? "standard"),
    ownerLook: {
      ...getById(OWNER_LOOKS, state.ownerLookId ?? "classic"),
      hair: getById(OWNER_HAIRS, state.ownerHairId ?? "black")?.color,
    },
    cash: remaining,
    reputation: GAME_CONFIG.reputationBase,
    awareness: GAME_CONFIG.awarenessBase,
    hygiene: GAME_CONFIG.hygieneBase,
  });
  state.reports = [];
  state.tutorialShown = false;
  state.campaign = {
    runId: crypto.randomUUID(),
    startedAt: Date.now(),   // 리그 집계: 라운드 기간 안에 시작했는지, 첫 판이 무엇인지
    learning: state.learning ? { ...structuredClone(state.learning), post: null } : null,
    initialSettings: Object.fromEntries(["districtId", "selectedDistrictId", "formatId", "menuIds", "beanTierId", "ownerRoleId", "supplyModeId", "hourPlanId", "staffingId", "businessTypeId", "ownerStats", "ownerLookId", "ownerHairId", "capitalId", "equipmentId", "researchBought", "loanUnits", "restaurantName", "quickSetup", "campaignMode"].map((key) => [key, structuredClone(state[key])])),
    month: 1,
    stage: "weekday",
    weekdayReport: null,
    weekendReport: null,
    months: [],
    businessTypeId: state.businessTypeId ?? "sole",
    loanAmount: (state.loanUnits ?? 0) * LOAN_UNIT,
    ownerMinutesTotal: 0,
    repDay: "weekday",
    events: [],
    eventChoices: {},
    openingCash: remaining,
    setupOutflow: setupCosts().total,
  };
  rollMonthEvents();
  state.simulation.demandFactor = seasonFactor(1, district.id);
  state.campaign.experimentBase = state.simulation.exportState();
  state.simulation.startDay(1);
  state.simulation.onFeed((entry) => {
    if (entry.tone === "bad") sounds.bad();
    else if (entry.tone === "good") sounds.good();
  });
  sounds.bell();
  setView("brief");
}

function dailyGoal() {
  const previous = state.reports.at(-1);
  if (!previous) return { title: "첫 손님을 만나세요", detail: "오늘은 기준선을 만드는 날입니다. 어디서 손님이 새는지 눈으로 확인하세요." };
  const when = (state.campaign?.month ?? 1) === 1 ? "어제" : "지난 영업";  // 2월부터 직전 리포트는 지난달 것이다
  if (previous.metrics.profit < 0) return { title: "흑자 전환", detail: `${when} ${formatMoney(previous.metrics.profit)}. 오늘은 하루 영업이익을 0 위로 올리세요.` };
  if (previous.metrics.averageWait > 8) return { title: "평균 대기 8분 이하", detail: `${when} 평균 ${previous.metrics.averageWait.toFixed(1)}분. 처리속도가 매출보다 먼저입니다.` };
  if (previous.reputation < 72) return { title: "평판 3.6 넘기", detail: "이익이 났다면 이제 리뷰가 자산입니다. 만족 경험을 쌓으세요." };
  return { title: "연속 흑자 지키기", detail: "생존 판정은 최근 3일 이익으로 계산됩니다. 오늘도 무너지지 않는 것이 목표입니다." };
}

// 이벤트 선택에 붙은 비용은 그 달에 한 번만 청구한다
function chargeEventChoices() {
  const campaign = state.campaign;
  const sim = state.simulation;
  campaign.chargedEvents = campaign.chargedEvents ?? {};
  for (const event of campaign.events ?? []) {
    const key = `${campaign.month}:${event.id}`;
    if (campaign.chargedEvents[key]) continue;
    const option = event.choice?.options.find((item) => item.id === campaign.eventChoices?.[event.id]);
    if (!option?.cost) continue;
    sim.spendOnce(option.cost, `${event.title} · ${option.name}`);
    campaign.chargedEvents[key] = true;
  }
}

function renderBrief() {
  const sim = state.simulation;
  const snapshot = sim.snapshot();
  const day = snapshot.day;
  const previous = state.reports.at(-1);
  const goal = dailyGoal();
  const isWeekend = day >= 6;
  const dayName = DAY_NAMES[(day - 1) % 7];
  // 뒤로 가기는 1월만. 2월부터는 대표일 하루만 영업해 앞 화면이 지난달 리포트이고, 월 계획 비용도 이미 나갔다.
  const firstMonth = (state.campaign?.month ?? 1) === 1;
  const isOpeningDay = (firstMonth && day === 1) || !previous;  // 발표용 ?autoplay=blossom은 4월에서 첫 영업을 연다
  const plan = getById(HOUR_PLANS, state.hourPlanId);
  // 이번 달 이벤트 인건비 배수와 알바 추가분까지 — 엔진이 장부에 쓰는 값(sim.js fixedLabor)과 같게
  const laborScale = resolveMonthEffects().labor ?? 1;
  const laborFor = (candidate) => hiredLaborCost(sim.format, sim.district, candidate, sim.supplyMode, sim.staffing, sim.hires) * laborScale + sim.getEffects().dailyLabor;
  topbarStatus.innerHTML = statusMarkup(`${monthInfo(state.campaign?.month ?? 1).name} ${isWeekend ? "주말" : "평일"} · 아침 브리핑`);

  screen.innerHTML = `
    <section class="brief">
      <header class="brief-bar">
        ${firstMonth ? `<button class="back-control" id="brief-back" type="button"><span aria-hidden="true">←</span>${isOpeningDay ? "설계 다시" : "어제 리포트"}</button>` : "<span></span>"}
        <div class="brief-daytag"><b>${monthInfo(state.campaign?.month ?? 1).name}</b><span>${isWeekend ? "주말 영업" : "평일 영업"} · ${dayName}요일</span></div>
        <div class="brief-weather"><span class="glyph">${snapshot.weather.icon}</span><b>${snapshot.weather.name}</b><small>${snapshot.weather.id === "rain" ? "보행 −28% · 배달 +34%" : snapshot.weather.id === "hot" ? "보행 −16% · 배달 +15%" : snapshot.weather.id === "cloudy" ? "보행 −7%" : "평온"}</small></div>
      </header>

      <div class="brief-grid">
        <div class="brief-main">
          ${isOpeningDay ? `
            <section class="brief-card naming-card is-compact">
              <label class="card-label" for="cafe-name">가게 이름</label>
              <div class="name-field">
                <span class="name-prefix" aria-hidden="true">▮</span>
                <input id="cafe-name" type="text" maxlength="14" value="${escapeHtml(state.restaurantName)}" autocomplete="off" />
              </div>
            </section>` : `
            <section class="brief-card recap-card">
              <span class="card-label">${firstMonth ? "어제" : "지난 영업"}</span>
              <div class="recap-row">
                <div><span>영업이익</span><b class="${previous.metrics.profit >= 0 ? "is-good" : "is-bad"}">${formatMoney(previous.metrics.profit)}</b></div>
                <div><span>최다 이탈</span><b>${previous.topLoss.label} ${previous.topLoss.count}</b></div>
                <div><span>사장 노동</span><b>${((previous.metrics.ownerMinutes ?? 0) / 60).toFixed(1)}시간</b></div>
              </div>
              <p class="recap-verdict">"${previous.verdict}"</p>
            </section>`}

          ${(state.campaign.events ?? []).map((event) => `
            <section class="brief-card event-card">
              <div class="event-head"><span class="event-icon" aria-hidden="true">${event.icon}</span><div><span class="card-label">${monthInfo(state.campaign.month).name} 이벤트</span><h2>${event.title}</h2></div></div>
              <p class="event-situation">${event.situation}</p>
              ${event.choice ? `
                <p class="event-prompt">${event.choice.prompt}</p>
                <div class="event-options">
                  ${event.choice.options.map((option) => `
                    <button class="event-option ${state.campaign.eventChoices?.[event.id] === option.id ? "is-selected" : ""}" data-event="${event.id}" data-option="${option.id}" type="button">
                      <b>${option.name}</b><span>${option.detail}</span>
                    </button>`).join("")}
                </div>` : ""}
            </section>`).join("")}

          <section class="brief-card hours-card">
            <span class="card-label">오늘의 영업시간</span>
            <h2>몇 시에 열고 몇 시에 닫을까</h2>
            <div class="hours-preview"><canvas data-art-kind="hours" data-art-id="${plan.id}" data-art-district="${sim.district.id}" aria-hidden="true"></canvas></div>
            <div class="hours-options">
              ${HOUR_PLANS.map((option) => `
                <button class="hours-option ${option.id === state.hourPlanId ? "is-selected" : ""}" data-hours="${option.id}" type="button">
                  <b>${option.name}</b>
                  <span>${option.open}:00–${option.close}:00 · ${option.close - option.open}h</span>
                  <em>인건비 ${formatMoney(laborFor(option), true)}</em>
                </button>`).join("")}
            </div>
            <p class="hours-note"><b>${plan.description}</b> ${plan.note}</p>
            ${leagueHoursNote()}
          </section>
        </div>

        <aside class="brief-side">
          <section class="brief-card goal-card">
            <span class="card-label">오늘의 목표</span>
            <h2>${goal.title}</h2>
            <p>${goal.detail}</p>
          </section>

          <section class="brief-card ledger-preview">
            <span class="card-label">오늘 확정 고정비</span>
            <div class="preview-row"><span>일 인건비 <small>보험·적립은 월말 별도${laborScale !== 1 ? " · 이번 달 이벤트 반영" : ""}</small></span><b>${formatMoney(laborFor(plan))}</b></div>
            <div class="preview-row"><span>월세 1/30</span><b>${formatMoney((sim.district.lease.monthlyRent * (sim.format.pyeong ?? 12)) / 12 / 30)}</b></div>
            <div class="preview-row is-total"><span>문 열기 전 이미 나간 돈</span><b>${formatMoney(laborFor(plan) + (sim.district.lease.monthlyRent * (sim.format.pyeong ?? 12)) / 12 / 30)}</b></div>
            <p class="preview-note">이만큼 팔아도 아직 본전이 아닙니다. 재료비·수수료·세금 적립과 월 정산 비용까지 내야 이익이 남습니다.</p>
          </section>

          ${snapshot.activeCampaigns.length || snapshot.upgrades.length ? `
            <section class="brief-card applied-card">
              <span class="card-label">적용 중</span>
              <div class="chip-row">
                ${snapshot.upgrades.map((id) => `<span class="chip">${getById(ALL_ACTIONS, id)?.name ?? id}</span>`).join("")}
                ${snapshot.activeCampaigns.map((campaign) => `<span class="chip is-accent">${campaign.name} D-${campaign.remaining}</span>`).join("")}
              </div>
            </section>` : ""}

          <button class="cta is-large" id="start-service" type="button"><span>${plan.open}:00 · 영업 시작</span><span aria-hidden="true">→</span></button>
          <p class="brief-hint">피크는 실제 속도로, 한산한 시간은 빠르게 흐릅니다. 돌발 상황이 오면 시간이 멈춥니다.</p>
        </aside>
      </div>
    </section>`;

  clearIllustrations();
  mountStepArt(screen);

  document.querySelector("#brief-back")?.addEventListener("click", () => {
    if (isOpeningDay) {
      if (window.confirm("설계 화면으로 돌아가면 지금 가게를 버리고 다시 세웁니다. 계속할까요?")) {
        state.simulation = null;
        state.step = activeSteps().length - 1;
        setView("wizard");
      }
      return;
    }
    setView("report");
  });

  const nameInput = document.querySelector("#cafe-name");
  if (nameInput) {
    nameInput.addEventListener("input", () => {
      state.restaurantName = nameInput.value.trim() || "온도커피";
    });
  }

  screen.querySelectorAll("[data-hours]").forEach((button) => button.addEventListener("click", () => {
    state.hourPlanId = button.dataset.hours;
    sim.setHourPlan(getById(HOUR_PLANS, state.hourPlanId));
    sounds.click();
    setView("brief");
  }));
  screen.querySelectorAll("[data-event]").forEach((button) => button.addEventListener("click", () => {
    const event = (state.campaign.events ?? []).find((item) => item.id === button.dataset.event);
    const option = event?.choice?.options.find((item) => item.id === button.dataset.option);
    if (!option) return;
    if (option.cost && sim.cash < option.cost) { toast("현금이 부족합니다."); sounds.bad(); return; }
    state.campaign.eventChoices[button.dataset.event] = option.id;
    sounds.click();
    setView("brief");
  }));

  document.querySelector("#start-service").addEventListener("click", () => {
    state.restaurantName = (nameInput?.value.trim() || state.restaurantName || "온도커피").slice(0, 14);
    if (state.campaign.month === 1 && day === 1 && state.campaign.initialSettings) {
      Object.assign(state.campaign.initialSettings, { restaurantName: state.restaurantName, hourPlanId: state.hourPlanId });
      state.campaign.initialEventChoices = structuredClone(state.campaign.eventChoices);
    }
    sim.setHourPlan(getById(HOUR_PLANS, state.hourPlanId));
    chargeEventChoices();
    applySeasonDemand();
    if (!state.campaign.weekdayReport && !state.campaign.weekendReport) state.campaign.experimentBase = sim.exportState();
    sim.startDay(day);
    // 사장은 출근한 채, 자동 배치로 문을 연다. 플레이어는 지켜보다가 자리를 바꾼다.
    sim.toggleOwnerWork(true);
    sim.setOwnerAuto(true);
    state.dayDecisions = [];
    sounds.bell();
    // 튜토리얼이 뜰 차례라면 시계를 켜지 않는다. setView가 동기라 플래그를 먼저 읽어둔다.
    const willTutorial = !state.tutorialShown;
    setView("operations");
    if (!willTutorial) {
      state.simulation.setSpeed(1);
      state.lastSpeed = 1;
    }
  });
}

// 영업 화면 — 매장 장면 + 오늘 장부 + 사장 조작 한 줄.
// 숫자는 끝나고 읽는 표가 아니라, 영업하는 동안 장면 위로 뜨고 장부에서 움직인다.
function renderOperations() {
  const sim = state.simulation;
  const snapshot = sim.snapshot();
  const rentBadge = "공공데이터";
  topbarStatus.innerHTML = statusMarkup(dayStatus(snapshot));
  reportReadyNotified = false;
  lastPhaseId = snapshot.phase.id;
  ownerWasOnDuty = snapshot.onDuty;
  lastTickerEntry = null;
  breakevenNotified = sim.ledger().profit >= 0;
  openingCostsShown = sim.gameMinute > sim.openHour * 60;
  screen.innerHTML = `
    <section class="operations-screen enter-up">
      <div class="ops-layout">
        <div class="scene-panel">
          <canvas id="game-canvas" aria-label="${escapeHtml(sim.district.name)}의 낮과 밤, 매장 내부와 움직이는 고객을 보여주는 실시간 영업 장면"></canvas>
          <div class="phase-banner" id="phase-banner" hidden><span id="phase-banner-label"></span><strong id="phase-banner-title"></strong></div>
          <div class="agent-popover" id="agent-popover" hidden></div>
          <div class="scene-hud">
            <div class="hud-top"><div class="day-clock"><span class="phase-label" id="phase-label">${snapshot.phase.korean}</span><strong id="clock-value">${snapshot.clock}</strong><div class="day-progress"><i id="day-progress" style="width:${snapshot.progress * 100}%"></i></div></div><div class="weather-chip" id="weather-value">${snapshot.weather.icon} ${snapshot.weather.name}</div></div>
            <p class="ticker" id="ticker" aria-live="polite"></p>
          </div>
          <dialog class="dilemma-overlay" id="dilemma-overlay" aria-label="돌발 상황 · 시간 정지" hidden></dialog>
        </div>
        <aside class="ledger-card" id="ledger" aria-label="오늘 장부">
          <div class="ledger-head"><span class="meta-label">오늘 장부</span><small>${escapeHtml(state.restaurantName)} · ${sim.format.name}</small></div>
          <dl class="ledger-lines">
            <div class="is-revenue"><dt>매출</dt><dd id="lg-revenue">₩0</dd></div>
            <div><dt>인건비 <i class="data-badge">시급 ₩${sim.district.hourlyWage.toLocaleString("ko-KR")}</i></dt><dd id="lg-labor"></dd></div>
            <div><dt>월세 <i class="data-badge">${escapeHtml(rentBadge)}</i></dt><dd id="lg-rent"></dd></div>
            <div><dt>재료·수수료</dt><dd id="lg-goods"></dd></div>
            <div><dt>기타 <small>부가세 적립·공과금·운영</small></dt><dd id="lg-other"></dd></div>
            <div class="is-profit"><dt>이익</dt><dd id="lg-profit"></dd></div>
          </dl>
          <div class="breakeven" title="매출에서 재료·세금을 빼고 남은 돈이 오늘 월세·인건비를 얼마나 덮었는지"><div class="breakeven-track"><i id="lg-breakeven"></i></div><span id="lg-breakeven-label"></span></div>
          <p class="ledger-wage"><span>오늘 내 시급</span><b id="lg-wage">—</b><small id="lg-hours"></small></p>
          <p class="ledger-guests" id="lg-guests"></p>
        </aside>
      </div>
      <nav class="owner-bar" aria-label="영업 조작">
        <div class="control-dock" role="group" aria-label="영업 속도">
          <button class="speed-button" data-speed="0" type="button" aria-label="일시정지">Ⅱ</button><button class="speed-button" data-speed="1" type="button">1×</button><button class="speed-button" data-speed="4" type="button">4×</button><button class="speed-button" data-speed="8" id="fast-forward" type="button" aria-label="빨리 감기 8배속" title="빨리 감기 — 오늘 결정을 하나 내리면 열립니다">8×</button>
        </div>
        <div class="station-dock" id="station-dock" role="group" aria-label="사장의 자리">
          ${OWNER_STATIONS.map((station) => `<button class="station-button" data-station="${station.id}" type="button" title="${station.short} · 키 ${station.key}"><span class="station-icon" aria-hidden="true">${station.icon}</span><span class="station-name">${snapshot.stationNames[station.id]}</span></button>`).join("")}
          <button class="work-toggle" id="work-toggle" type="button" title="스페이스 바"><span class="work-gauge"><i id="work-fill"></i></span><span class="stress-gauge" title="사장 스트레스"><i id="stress-fill"></i></span><span class="work-label" id="work-label">쉬기</span><span class="work-left" id="work-left">—</span></button>
          <button class="station-button station-auto" id="station-auto" type="button" title="사장이 병목을 보고 스스로 자리를 옮깁니다 · 키 0"><span class="station-icon" aria-hidden="true">🤖</span><span class="station-name">자동</span></button>
        </div>
      </nav>
    </section>`;

  const overtimeOk = () => window.confirm("정한 근무시간을 다 썼습니다. 초과 근무하면 스트레스가 쌓이고, 이 시간도 사장 노동으로 셉니다. 다시 나갈까요?");
  screen.querySelectorAll("[data-speed]").forEach((button) => button.addEventListener("click", () => {
    if (sim.activeDilemma || sim.finished) return;
    const speed = Number(button.dataset.speed);
    // 결정 없이 하루를 날리지 못하게 한다 — 빨리 감기는 무언가를 정한 뒤에 열린다.
    if (speed === 8 && !state.dayDecisions.length) { sounds.bad(); toast("오늘 결정을 하나 내리면 빨리 감을 수 있습니다 — 사장 자리·쉬기·자동 중 하나를 눌러 보세요."); return; }
    sim.setSpeed(speed);
    if (speed > 0) state.lastSpeed = speed;
    sounds.click();
  }));
  screen.querySelectorAll("[data-station]").forEach((button) => button.addEventListener("click", () => {
    const stationId = button.dataset.station;
    // 쉬는 중이면 자리를 누르는 것이 곧 출근이다.
    if (!sim.ownerWorking) {
      if (sim.ownerBudgetLeft <= 0 && !overtimeOk()) return;
      const clockIn = sim.toggleOwnerWork(true);
      if (!clockIn.ok) { sounds.bad(); toast(clockIn.reason); return; }
    }
    const result = sim.moveOwner(stationId);
    if (!result.ok) { sounds.bad(); toast(result.reason); return; }
    sounds.good();
    noteDecision(`${sim.stationName(stationId)}에 섬`);
    const spot = gameScene?.ownerSpot;
    if (spot) gameScene.addFloater(spot.x, spot.y - 110, result.label, "good");
  }));
  document.querySelector("#work-toggle").addEventListener("click", () => {
    const resting = !sim.ownerWorking;
    if (resting && sim.ownerBudgetLeft <= 0 && !overtimeOk()) return;
    const result = sim.toggleOwnerWork(resting);
    if (!result.ok) { sounds.bad(); toast(result.reason); return; }
    sounds.good();
    noteDecision(resting ? "사장 복귀" : "사장 휴식");
  });
  document.querySelector("#station-auto").addEventListener("click", () => {
    const on = !sim.autoOwner;
    if (on && !sim.ownerWorking && sim.ownerBudgetLeft > 0) sim.toggleOwnerWork(true);
    sim.setOwnerAuto(on);
    sounds.click();
    noteDecision(on ? "자동 배치 켬" : "자동 배치 끔");
    toast(on ? "자동 배치 — 줄이 길면 키친, 테이블이 밀리면 홀, 한가하면 입구로 갑니다." : "수동 배치 — 사장 자리를 직접 정하세요.");
  });
  // 스페이스 바로 쉬기/복귀 — 손이 제일 빠른 키에 제일 자주 쓰는 동작을 둔다
  const spaceHandler = (event) => {
    if (event.code !== "Space") return;
    if (state.view !== "operations" || document.querySelector("dialog[open], .tutorial-layer")) return;
    if (event.target instanceof Element && event.target.closest("input, textarea, [contenteditable]")) return;
    event.preventDefault();
    document.querySelector("#work-toggle")?.click();
  };
  window.removeEventListener("keydown", state.spaceHandler ?? (() => {}));
  state.spaceHandler = spaceHandler;
  window.addEventListener("keydown", spaceHandler);
  const canvas = document.querySelector("#game-canvas");
  canvas.addEventListener("click", (event) => {
    const rect = canvas.getBoundingClientRect();
    const cssX = event.clientX - rect.left;
    const cssY = event.clientY - rect.top;
    const found = gameScene?.pick(cssX, cssY);
    if (!found) {
      showAgentPopover(null, cssX, cssY);
      return;
    }
    // 사장의 손: 테이블 치우기 · 전단지 · 음료 서비스 · 응대. 씬을 눌러도 사장을 보낼 수 있다.
    const act = (result, x, y, verb) => {
      gameScene.addFloater(x, y, result.ok ? result.label : result.reason, result.ok ? result.tone ?? "good" : "bad");
      if (result.ok) { sounds.good(); noteDecision(verb); } else sounds.bad();
    };
    if (found.kind === "table" && !sim.atStation("hall")) {
      const move = sim.moveOwner("hall");
      if (move.ok) {
        sounds.good();
        noteDecision("홀에 섬");
        gameScene.addFloater(found.x, found.y - 44, "사장이 홀로 갑니다", "good");
        return;
      }
    }
    if (found.kind === "table") {
      if (found.cleaning) { gameScene.addFloater(found.x, found.y - 44, "이미 정리 중입니다", "neutral"); return; }
      act(sim.ownerClean(found.id), found.x, found.y - 44, "테이블 직접 치움");
      return;
    }
    const agent = found.agent;
    if (agent.state === "walking" && agent.channel !== "delivery" && !agent.flyered) { act(sim.handFlyer(agent.id), found.x, found.y - 34, "행인에게 전단지"); return; }
    if (agent.serviceRequested && !agent.serviceResolved) { act(sim.attendCustomer(agent.id), found.x, found.y - 34, "손님 응대"); return; }
    if (agent.state === "queueing" && agent.channel !== "delivery" && !agent.drinkServed) { act(sim.serveDrink(agent.id), found.x, found.y - 34, "대기 손님에게 음료"); return; }
    showAgentPopover(found, cssX, cssY);
  });
  sim.onDilemma((dilemma) => {
    sounds.bell();
    showDilemma(dilemma);
  });
  gameScene = new GameScene(document.querySelector("#game-canvas"), { district: sim.district, format: sim.format, menus: sim.menus, restaurantName: state.restaurantName });
  updateOperationsHud(sim.snapshot());
  beginOperationLoop();
  if (sim.activeDilemma) showDilemma(sim.activeDilemma);

  // 첫 영업일에는 실제 화면의 세 곳을 짚어 준다. 그동안 시계는 멈춰 있다.
  if (!state.tutorialShown) {
    state.tutorialShown = true;
    sim.setSpeed(0);
    saveProgress();
    runCoachmarks([
      ["#ledger", "오늘 장부", `문을 열자마자 월세·인건비 ${formatMoney(sim.metrics.laborCost + sim.metrics.rentCost)}이 나갔습니다. 오늘 이 돈을 먼저 벌어야 그다음부터 내 돈이 됩니다.`],
      ["#station-dock", "사장의 자리", "사장을 어디 세울지가 오늘의 결정입니다. 줄이 길면 키친, 테이블이 쌓이면 홀, 손님이 없으면 입구. 지금은 자동 배치가 대신 움직입니다."],
      ["#game-canvas", "손님", "손님을 누르면 왜 왔고 왜 나가는지 보입니다. 지나가는 행인을 누르면 전단지를 건넵니다."],
    ], ({ skipped }) => {
      platform.logEvent("tutorial_finished", { skipped });
      if (state.view !== "operations" || state.simulation !== sim || sim.activeDilemma) return;
      sim.setSpeed(1);
      state.lastSpeed = 1;
    });
  }
}

// 오늘 내린 결정을 시각과 함께 남긴다. 빨리 감기 조건이자 교육 기록(decisions)의 근거.
function noteDecision(label) {
  state.dayDecisions = [...state.dayDecisions, `${hourToClock(state.simulation.gameMinute)} ${label}`.slice(0, 80)].slice(-30);
}

function dayStatus(snapshot) {
  return `${monthInfo(state.campaign?.month ?? 1).name} ${snapshot.day >= 6 ? "주말" : "평일"} · ${snapshot.clock}`;
}

// 첫날 안내 — 실제 화면의 요소를 차례로 비추는 말풍선. 모달 연습판은 없다.
function runCoachmarks(steps, onDone) {
  const layer = document.createElement("div");
  layer.className = "tutorial-layer";
  layer.innerHTML = '<div class="tutorial-ring"></div><div class="tutorial-card" role="dialog" aria-live="polite"></div>';
  document.body.append(layer);
  const ring = layer.querySelector(".tutorial-ring");
  const card = layer.querySelector(".tutorial-card");
  let index = 0;
  const place = () => {
    const box = document.querySelector(steps[index][0])?.getBoundingClientRect();
    if (!box) return;
    Object.assign(ring.style, { left: `${box.left - 6}px`, top: `${box.top - 6}px`, width: `${box.width + 12}px`, height: `${box.height + 12}px` });
    // 아래 → 위 → 왼쪽 → 오른쪽 순으로 대상을 가리지 않는 자리에 말풍선을 둔다
    const w = card.offsetWidth, h = card.offsetHeight, gap = 14;
    const centered = clamp(box.left + box.width / 2 - w / 2, 12, innerWidth - w - 12);
    const beside = clamp(box.top, 12, innerHeight - h - 12);
    const [left, top] = box.bottom + gap + h < innerHeight ? [centered, box.bottom + gap]
      : box.top - gap - h > 0 ? [centered, box.top - gap - h]
      : box.left - gap - w > 0 ? [box.left - gap - w, beside]
      : [clamp(box.right + gap, 12, innerWidth - w - 12), beside];
    Object.assign(card.style, { left: `${left}px`, top: `${top}px` });
  };
  const show = () => {
    const [, title, text] = steps[index];
    card.innerHTML = `<div class="tutorial-head"><span class="tutorial-step">${index + 1} / ${steps.length}</span><button class="tutorial-skip" type="button" data-skip>건너뛰기</button></div><h3>${title}</h3><p>${text}</p><div class="tutorial-foot"><span class="tutorial-dots">${steps.map((_, i) => `<i class="${i < index ? "is-done" : i === index ? "is-current" : ""}"></i>`).join("")}</span><button class="tutorial-next" type="button" data-next>${index < steps.length - 1 ? "다음" : "영업 시작"}</button></div>`;
    place();
    card.querySelector("[data-next]").focus();
  };
  const finish = (skipped) => {
    layer.remove();
    window.removeEventListener("resize", place);
    onDone({ skipped });
  };
  card.addEventListener("click", (event) => {
    if (event.target.closest("[data-skip]")) finish(true);
    else if (event.target.closest("[data-next]")) { index += 1; if (index < steps.length) show(); else finish(false); }
  });
  window.addEventListener("resize", place);
  show();
}

const AGENT_STATE_LABEL = {
  walking: "지나가는 중",
  phone: "배달앱 주문 접수",
  considering: "들어갈지 고민 중",
  queueing: "대기 중",
  eating: "식사 중",
  pickup: "픽업 중",
  leaving: "떠나는 중",
};

function showAgentPopover(found, x, y) {
  const popover = document.querySelector("#agent-popover");
  if (!popover) return;
  if (!found) {
    popover.hidden = true;
    return;
  }
  const agent = found.agent;
  const lines = [];
  lines.push(`<strong>${agent.customer.name}</strong>`);
  lines.push(`<span>${AGENT_STATE_LABEL[agent.state] ?? agent.state}${agent.partySize > 1 ? ` · ${agent.partySize}명` : ""}</span>`);
  if (agent.menu) lines.push(`<span>주문: ${agent.menu.name} · ${formatMoney(agent.price)}</span>`);
  if (agent.state === "queueing") lines.push(`<span>예상 대기 ${agent.waitMinutes.toFixed(0)}분 / 허용 ${Math.round(agent.customer.wait)}분${agent.willAbandon ? " · <b class='will-leave'>곧 포기</b>" : ""}</span>`);
  if (agent.bubble) lines.push(`<em>“${escapeHtml(agent.bubble)}”</em>`);
  popover.innerHTML = lines.join("");
  popover.hidden = false;
  const panel = popover.parentElement.getBoundingClientRect();
  popover.style.left = `${Math.min(x, panel.width - 240)}px`;
  popover.style.top = `${Math.max(12, y - 130)}px`;
  clearTimeout(popover._timer);
  popover._timer = setTimeout(() => { popover.hidden = true; }, 3600);
}

function showDilemma(dilemma) {
  const overlay = document.querySelector("#dilemma-overlay");
  if (!overlay) return;
  // 상황 일러스트 — 까다로운 손님 3종은 그림 없이 낸다(특정 인물을 희화화하지 않는다)
  const artKey = dilemma.jinsang ? null : dilemma.id;
  overlay.innerHTML = `
    <div class="dilemma-card enter-up">
      <span class="meta-label">돌발 상황 · 시간 정지</span>
      <h2 tabindex="-1" autofocus>${dilemma.title}</h2>
      ${artKey ? `<div class="dilemma-art"><img src="assets/art/dlm-${artKey}.webp" alt="" onerror="this.closest('.dilemma-art')?.remove()" /></div>` : ""}
      <p>${dilemma.situation}</p>
      <div class="dilemma-options">
        ${dilemma.options.map((option) => `
          <button class="dilemma-option" data-option="${option.id}" type="button">
            <strong>${option.name}</strong>
            <span>${option.detail}</span>
          </button>`).join("")}
      </div>
    </div>`;
  overlay.hidden = false;
  if (!overlay.open) overlay.showModal();
  overlay.oncancel = event => event.preventDefault();
  overlay.querySelectorAll("[data-option]").forEach((button) => button.addEventListener("click", () => {
    const sim = state.simulation;
    const before = { revenue: sim.metrics.revenue, cost: sim.metrics.actionCost };
    const option = dilemma.options.find((item) => item.id === button.dataset.option);
    sim.resolveDilemma(button.dataset.option);
    overlay.close();
    overlay.hidden = true;
    sounds.click();
    noteDecision(`${dilemma.title} → ${option?.name ?? button.dataset.option}`);
    const spot = gameScene?.registerSpot;
    const spent = sim.metrics.actionCost - before.cost;
    const earned = sim.metrics.revenue - before.revenue;
    if (spot && spent > 0) gameScene.addFloater(spot.x, spot.y - 30, `−${formatMoney(spent)} ${option?.name ?? ""}`, "bad", 20);
    if (spot && earned > 0) gameScene.addFloater(spot.x, spot.y - 70, `+${formatMoney(earned)} ${option?.name ?? ""}`, "good", 20);
    sim.setSpeed(state.lastSpeed ?? 1);
  }));
}

// 메뉴 × 손님 적합도 표 — 장사 노트 다이얼로그와 마감 리포트가 같은 표를 쓴다
function notebookTableMarkup(sim) {
  const snapshot = sim.snapshot();
  const rows = sim.menus.map((menu) => {
    const cells = CUSTOMERS.map((customer) => {
      const key = `${menu.id}:${customer.id}`;
      const stat = snapshot.fitStats[key];
      if (stat && stat.count >= GAME_CONFIG.fitRevealCount) {
        const grade = fitGrade(stat.total / stat.count);
        return `<td class="fit-cell fit-${grade.symbol === "◎" ? "great" : grade.symbol === "○" ? "ok" : "bad"}"><b>${grade.symbol}</b><small>${grade.label}</small></td>`;
      }
      if (stat?.count) return `<td class="fit-cell fit-unknown"><b>${stat.count}/${GAME_CONFIG.fitRevealCount}</b><small>관찰 중</small></td>`;
      return `<td class="fit-cell fit-none"><b>?</b><small>미확인</small></td>`;
    }).join("");
    return `<tr><th>${menu.name}</th>${cells}</tr>`;
  }).join("");
  return `<div class="notebook-table-wrap"><table class="notebook-table">
      <thead><tr><th></th>${CUSTOMERS.map((customer) => `<th>${customer.short}</th>`).join("")}</tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
}

// 메뉴 하나의 노트 요약 — "◎2 △1" 식으로, 다음 판 메뉴 개편의 근거가 된다
function menuFitBadge(sim, menuId) {
  const snapshot = sim.snapshot();
  let great = 0;
  let bad = 0;
  for (const customer of CUSTOMERS) {
    const stat = snapshot.fitStats[`${menuId}:${customer.id}`];
    if (!stat || stat.count < GAME_CONFIG.fitRevealCount) continue;
    const symbol = fitGrade(stat.total / stat.count).symbol;
    if (symbol === "◎") great += 1;
    else if (symbol === "△") bad += 1;
  }
  if (!great && !bad) return "";
  return `<span class="fit-badge">${great ? `<b class="is-great">◎${great}</b>` : ""}${bad ? `<b class="is-bad">△${bad}</b>` : ""}</span>`;
}

let lastPhaseId = null;
let ownerWasOnDuty = true;
let lastTickerEntry = null;
let breakevenNotified = false;
let openingCostsShown = false;

function announcePhase(phase) {
  const banner = document.querySelector("#phase-banner");
  if (!banner) return;
  const titles = {
    offduty: phase.korean,
    onduty: phase.korean,
    prep: "오픈 준비",
  };
  document.querySelector("#phase-banner-label").textContent = phase.label;
  document.querySelector("#phase-banner-title").textContent = titles[phase.id] ?? phase.korean;
  banner.hidden = false;
  banner.classList.remove("show");
  void banner.offsetWidth;
  banner.classList.add("show");
  clearTimeout(banner._timer);
  banner._timer = setTimeout(() => { banner.hidden = true; }, 3400);
}

function beginOperationLoop() {
  const sim = state.simulation;
  const frame = (time) => {
    const delta = lastFrame ? Math.min(0.1, (time - lastFrame) / 1000) : 0.016;
    lastFrame = time;
    const snapshot = document.querySelector("dialog[open]") ? sim.snapshot() : sim.update(delta);
    gameScene?.draw(snapshot, delta);
    consumeVisualEvents(sim);
    updateOperationsHud(snapshot);
    if (state.view === "operations") operationRaf = requestAnimationFrame(frame);
  };
  operationRaf = requestAnimationFrame(frame);
}

let lastSaleSoundAt = 0;
let saleBuffer = 0;
let lastMoneyFloater = 0;
let lastLostFloater = 0;
const LOST_LABEL = { wait: "기다리다 포기", full: "자리 없음", price: "가격 보고 돌아섬", menu: "메뉴가 안 맞음" };
const LOSS_SHORT = { wait: "대기", full: "만석", price: "가격", menu: "메뉴", value: "가성비", taste: "맛", delivery: "배달", atmosphere: "분위기" };

// 장면 위로 돈이 오간다: 판매(+), 놓친 손님(−1), 자동 배치의 이유.
// 빠른 배속에서는 묶어서 띄워 화면이 숫자로 뒤덮이지 않게 한다.
function consumeVisualEvents(sim) {
  const events = sim.drainVisualEvents();
  const now = performance.now();
  const fast = sim.speed >= 4;
  for (const event of events) {
    if (event.type === "sale") saleBuffer += event.amount;
    else if (event.type === "lost" && now - lastLostFloater > (fast ? 900 : 300)) {
      lastLostFloater = now;
      const spot = gameScene?.drawnAgents.find((item) => item.id === event.agentId) ?? gameScene?.doorSpot;
      if (spot) gameScene.addFloater(spot.x, spot.y - 60, `−1 ${LOST_LABEL[event.reason] ?? "이탈"}`, "bad");
    } else if (event.type === "autoMove") {
      const spot = gameScene?.ownerSpot;
      gameScene?.addFloater(spot?.x ?? 600, (spot?.y ?? 600) - 110, `🤖 ${event.reason}`, "neutral");
    }
  }
  if (saleBuffer > 0 && now - lastMoneyFloater > (fast ? 700 : 220)) {
    const spot = gameScene?.registerSpot;
    if (spot) gameScene.addFloater(spot.x, spot.y, `+${formatMoney(saleBuffer)}`, "good", 18);
    saleBuffer = 0;
    lastMoneyFloater = now;
    if (now - lastSaleSoundAt > 350) {
      lastSaleSoundAt = now;
      sounds.tone(760, 0.05, "triangle", 0.02);
      sounds.tone(1020, 0.07, "sine", 0.016, 0.05);
    }
  }
}

// 바뀐 숫자만 다시 쓰고 잠깐 반짝인다 — 장부가 살아 움직이는 느낌.
function setMoney(id, value) {
  const element = document.getElementById(id);
  const text = formatMoney(value);
  if (!element || element.textContent === text) return;
  element.textContent = text;
  element.classList.remove("tick");
  void element.offsetWidth;
  element.classList.add("tick");
}

function wonText(won) {
  return `${won < 0 ? "−" : ""}₩${Math.abs(won).toLocaleString("ko-KR")}`;
}

function updateOperationsHud(snapshot) {
  const byId = (id) => document.getElementById(id);
  if (!byId("clock-value")) return;
  const sim = state.simulation;
  byId("clock-value").textContent = snapshot.clock;
  byId("phase-label").textContent = snapshot.phase.korean;
  byId("day-progress").style.width = `${snapshot.progress * 100}%`;
  const status = dayStatus(snapshot);
  if (topbarStatus.textContent !== status) topbarStatus.innerHTML = statusMarkup(status);
  if (snapshot.phase.id !== lastPhaseId) {
    lastPhaseId = snapshot.phase.id;
    if (!snapshot.finished && snapshot.phase.id !== "prep") announcePhase(snapshot.phase);
  }
  screen.querySelectorAll("[data-speed]").forEach((button) => button.classList.toggle("active", Number(button.dataset.speed) === sim.speed));
  byId("fast-forward").classList.toggle("is-locked", !state.dayDecisions.length);

  // ── 오늘 장부: 문 열 때 나간 고정비에서 시작해 판매·재료·세금 적립이 실시간으로 쌓인다
  const ledger = sim.ledger();
  setMoney("lg-revenue", ledger.revenue);
  setMoney("lg-labor", -ledger.labor);
  setMoney("lg-rent", -ledger.rent);
  setMoney("lg-goods", -ledger.goods);
  setMoney("lg-other", -ledger.other);
  setMoney("lg-profit", ledger.profit);
  byId("lg-profit").classList.toggle("is-good", ledger.profit >= 0);
  byId("lg-profit").classList.toggle("is-bad", ledger.profit < 0);
  const fixed = ledger.labor + ledger.rent;
  const covered = fixed > 0 ? clamp((ledger.revenue - ledger.goods - ledger.other) / fixed) : 1;
  byId("lg-breakeven").style.width = `${covered * 100}%`;
  byId("lg-breakeven-label").textContent = ledger.profit >= 0 ? "고정비 회수 끝 · 지금부터 남는 돈" : `월세·인건비 ${Math.round(covered * 100)}% 회수`;
  const hours = snapshot.ownerMinutesToday / 60;
  const wage = byId("lg-wage");
  const wageWon = hours >= 1 ? Math.round((ledger.profit * 10000) / hours) : null;
  wage.textContent = wageWon === null ? "—" : wonText(wageWon);
  wage.className = wageWon === null ? "" : wageWon >= GAME_CONFIG.minimumWage ? "is-good" : wageWon < 0 ? "is-bad" : "is-warn";
  byId("lg-hours").textContent = `사장 ${hours.toFixed(1)}시간${snapshot.onDuty ? "" : " · 휴식 중"}${wageWon === null ? " · 1시간부터 계산" : ""}`;
  const m = snapshot.metrics;
  const leaks = Object.entries(m.losses).filter(([key, count]) => key !== "awareness" && count > 0).sort((a, b) => b[1] - a[1]);
  const lost = leaks.reduce((sum, [, count]) => sum + count, 0);
  byId("lg-guests").textContent = `지나간 ${m.footfall} · 입장 ${m.entered} · 만족 ${m.satisfied}${lost ? ` · 놓침 ${lost} (${leaks.slice(0, 2).map(([key, count]) => `${LOSS_SHORT[key] ?? key} ${count}`).join(" · ")})` : ""}`;
  if (!breakevenNotified && ledger.profit >= 0 && !snapshot.finished) {
    breakevenNotified = true;
    sounds.good();
    toast("월세·인건비를 다 벌었습니다. 지금부터 버는 돈이 남는 돈입니다.");
    byId("ledger").classList.add("is-breakeven");
    const spot = gameScene?.registerSpot;
    if (spot) gameScene.addFloater(spot.x, spot.y - 50, "손익분기 돌파!", "gold", 26);
  }
  // 문을 연 순간 이미 나간 돈 — 시계가 처음 움직일 때 장면에 떨어진다
  if (!openingCostsShown && sim.speed > 0 && gameScene?.doorSpot) {
    openingCostsShown = true;
    gameScene.addFloater(gameScene.doorSpot.x, gameScene.doorSpot.y, `−${formatMoney(ledger.rent)} 월세 하루치`, "bad", 20);
    if (ledger.labor > 0) gameScene.addFloater(gameScene.registerSpot.x, gameScene.registerSpot.y - 40, `−${formatMoney(ledger.labor)} 오늘 인건비`, "bad", 20);
  }

  // ── 사장 조작
  byId("station-dock").querySelectorAll("[data-station]").forEach((button) => {
    const id = button.dataset.station;
    button.classList.toggle("is-active", snapshot.stationActive === id);
    button.classList.toggle("is-moving", snapshot.stationMoving && snapshot.ownerStation === id);
    button.disabled = snapshot.finished;
  });
  byId("station-auto").classList.toggle("is-active", !!snapshot.ownerAuto);
  byId("station-auto").disabled = snapshot.finished;
  const total = Math.max(1, snapshot.ownerBudgetTotal ?? 1);
  const left = snapshot.ownerBudgetLeft ?? 0;
  const stress = snapshot.ownerStress ?? 0;
  byId("work-fill").style.width = `${clamp(left / total) * 100}%`;
  byId("stress-fill").style.width = `${clamp(stress / 100) * 100}%`;
  byId("stress-fill").classList.toggle("is-high", stress >= 50);
  byId("stress-fill").classList.toggle("is-critical", stress >= 80);
  const leftMin = Math.ceil(left);
  const leftText = `근무 ${Math.floor(leftMin / 60)}시간 ${leftMin % 60}분 남음`;
  byId("work-label").textContent = snapshot.ownerWorking ? (snapshot.ownerOvertime ? "퇴근" : "쉬기") : left > 0 ? "복귀" : "초과 근무";
  byId("work-left").textContent = snapshot.ownerOvertime ? "초과 근무 · 스트레스 ↑" : left > 0 ? leftText : "스트레스 ↑";
  const workToggle = byId("work-toggle");
  workToggle.classList.toggle("is-working", !!snapshot.ownerWorking);
  workToggle.classList.toggle("is-overtime", !!snapshot.ownerOvertime);
  workToggle.classList.toggle("is-spent", left <= 0 && !snapshot.ownerWorking);
  workToggle.disabled = snapshot.finished || (stress >= 100 && !snapshot.ownerWorking);
  document.querySelector(".operations-screen")?.classList.toggle("owner-off", !snapshot.onDuty);
  if (!snapshot.onDuty && ownerWasOnDuty && !snapshot.finished) {
    ownerWasOnDuty = false;
    if (left <= 0) {
      announcePhase({ id: "offduty", label: "OWNER OFF DUTY", korean: "사장 퇴근 — 남은 영업은 직원에게" });
      toast("정한 시간이 끝났습니다. 자리 버튼을 누르면 초과 근무 — 스트레스가 쌓입니다.");
      if (sim.speed > 0 && sim.speed < 4) sim.setSpeed(4);
    }
  } else if (snapshot.onDuty && !ownerWasOnDuty) {
    ownerWasOnDuty = true;
  }

  // ── 한 줄 티커: 가게에서 방금 일어난 일
  const latest = snapshot.feed[0];
  if (latest && latest !== lastTickerEntry) {
    lastTickerEntry = latest;
    const ticker = byId("ticker");
    ticker.className = `ticker ${latest.tone}`;
    ticker.innerHTML = `<time>${latest.time}</time>${escapeHtml(latest.message)}`;
  }

  // 마감 — 잠깐 마지막 장부를 보여 준 뒤 영수증(마감 리포트)으로 넘어간다
  if (snapshot.finished && !reportReadyNotified) {
    reportReadyNotified = true;
    sounds.bell();
    announcePhase({ id: "closed", label: "CLOSED", korean: "영업 종료 — 오늘의 영수증" });
    setTimeout(() => { if (state.view === "operations" && state.simulation === sim) closeDay(); }, 1800);
  }
}

function closeDay() {
  const sim = state.simulation;
  const report = sim.lastReport;
  if (!report) return;
  state.reports.push(report);
  // 교육 기록: 그날 무엇을 정했고 결과가 어땠는지 (활동 보고서의 근거)
  state.campaign.decisionLog = [...(state.campaign.decisionLog ?? []), {
    month: state.campaign.month, day: report.day, decisions: [...state.dayDecisions],
    profitWon: Math.round(report.metrics.profit * 10000), ownerHours: Math.round(report.metrics.ownerMinutes / 6) / 10,
  }].slice(-40);
  setView("report");
}

const LOSS_EXPLANATIONS = {
  awareness: "매장을 보거나 검색 결과에서 발견하지 못했습니다.",
  price: "고객의 편안한 예산과 판매가격이 맞지 않았습니다.",
  value: "결제한 가격에 비해 양과 구성의 체감가치가 낮았습니다.",
  menu: "시간대·고객 목적과 대표 메뉴의 적합도가 낮았습니다.",
  wait: "예상 제공시간이 고객의 허용 대기시간을 넘었습니다.",
  full: "좌석 회전이 수요를 감당하지 못했습니다.",
  delivery: "이동 후 음식 상태가 기대에 미치지 못했습니다.",
  taste: "제품의 기본 품질이 기대보다 낮았습니다.",
  atmosphere: "공간·서비스 경험이 고객 목적과 맞지 않았습니다.",
};

// 월 마감 코치 — 이탈 원인마다 "그래서 다음 달에 뭘 하면 되는지"를 짚어준다
const LOSS_COACH = {
  awareness: { label: "매장 인지", tip: "월 계획에서 마케팅(전단·SNS)을 걸거나, 한가한 시간에 사장을 입구에 세우세요. 아는 사람이 없으면 맛볼 사람도 없습니다." },
  wait: { label: "대기 병목", tip: "주방이 밀립니다. 바리스타를 채용하거나 러시 때 사장이 키친에 서세요. 제조가 오래 걸리는 메뉴를 빼는 것도 방법입니다." },
  full: { label: "만석 이탈", tip: "자리가 안 돕니다. 홀 알바를 채용하거나 사장이 홀에서 테이블을 치우세요. 회전이 곧 좌석 수입니다." },
  menu: { label: "메뉴 불일치", tip: "장사 노트를 열어 메뉴×손님 적합도를 확인하세요. 안 맞는 메뉴는 월 계획에서 빼고 새 메뉴를 넣을 수 있습니다." },
  price: { label: "가격 부담", tip: "이 상권 손님의 예산과 가격대가 어긋납니다. 부담 없는 저가 메뉴를 하나 끼워 입장 문턱을 낮추세요." },
  value: { label: "체감가치 부족", tip: "가격 대비 구성이 약합니다. 디저트를 더하거나 원두 등급을 올려 '이 가격의 이유'를 만들어 주세요." },
  taste: { label: "맛 문제", tip: "기본 품질이 흔들립니다. 머신 청소를 미루지 말고, 원두 등급 업그레이드를 고려하세요." },
  delivery: { label: "배달 품질", tip: "이동 후 상태가 기대에 못 미칩니다. 배달 반경을 줄이거나 포장 개선 액션을 쓰세요." },
  atmosphere: { label: "공간 경험", tip: "방문 목적과 공간이 안 맞습니다. 인테리어·좌석 개선 액션을 고려하세요." },
};

const PRAISE_EXPLANATIONS = {
  wait: "빠른 제공과 매끄러운 회전이 만족도를 높였습니다.",
  value: "가격에 비해 양과 구성이 좋다는 평가입니다.",
  taste: "대표 메뉴의 맛과 완성도가 기대를 넘었습니다.",
  atmosphere: "공간과 서비스가 방문 목적에 잘 맞았습니다.",
  delivery: "포장과 도착 상태가 안정적으로 유지됐습니다.",
  menu: "시간대와 식사 목적에 맞는 메뉴 선택이었습니다.",
};

function renderReport() {
  const report = state.simulation.lastReport;
  const m = report.metrics;
  const previous = state.reports.length > 1 ? state.reports.at(-2) : null;
  const maxFunnel = Math.max(1, m.footfall);
  const funnel = [
    ["유동·검색", m.footfall], ["매장 인지", m.aware], ["입장", m.entered], ["주문", m.ordered],
    ["정상 제공", m.served], ["만족", m.satisfied], ["재방문 의향", m.repeatIntent],
  ];
  const ownerHours = (m.ownerMinutes ?? 0) / 60;
  const wageWon = ownerHours > 0 ? Math.round((m.profit * 10000) / ownerHours) : null;
  // 영업 중 '오늘 장부'와 같은 다섯 줄, 같은 순서
  const receipt = [
    ["매출", m.revenue, "부가세 포함"],
    ["인건비", -m.laborCost, "보험·퇴직 적립은 월 정산"],
    ["월세", -m.rentCost, "한 달 월세 ÷ 30"],
    ["재료·수수료", -(m.foodCost + m.platformCost + m.wasteCost), "원두·부재료·배달 수수료·폐기"],
    ["기타", -(m.taxCost + m.utilityCost + m.actionCost), "부가세 적립·공과금·운영"],
  ];
  const reviews = m.reviews.length ? [...m.reviews].sort((a, b) => a.stars - b.stars).slice(0, 3) : [
    { customer: "마감 메모", stars: 0, text: "오늘은 공개 리뷰가 없었습니다. 행동 퍼널을 먼저 읽으세요.", tone: "neutral" },
  ];
  const isWeekendReport = report.day >= 6;
  topbarStatus.innerHTML = statusMarkup(`${monthInfo(state.campaign.month).name} / ${isWeekendReport ? "주말" : "평일"} 마감`);
  screen.innerHTML = `
    <section class="report-screen enter-up">
      <header class="report-header">
        <div>
          <p class="section-kicker">${monthInfo(state.campaign.month).name} · ${isWeekendReport ? "주말" : "평일"} 마감</p>
          <h1 class="report-title">오늘 남은 돈</h1>
          <strong class="report-profit ${m.profit >= 0 ? "is-good" : "is-bad"}">${formatMoney(m.profit)}</strong>
          <p class="report-wage">내 시급 <b class="${wageWon === null ? "" : wageWon >= GAME_CONFIG.minimumWage ? "is-good" : "is-bad"}">${wageWon === null ? "—" : wonText(wageWon)}</b> · 사장 ${ownerHours.toFixed(1)}시간${previous ? ` · ${(state.campaign?.month ?? 1) === 1 ? "전일" : "지난 영업"} 대비 ${m.profit - previous.metrics.profit >= 0 ? "+" : ""}${formatMoney(m.profit - previous.metrics.profit)}` : ""}</p>
        </div>
      </header>
      <section class="receipt" aria-label="오늘 영수증">
        <span class="meta-label">오늘 영수증 · 영업 중 장부와 같은 숫자</span>
        ${receipt.map(([label, value, note]) => `<div class="receipt-line"><span>${label}<small>${note}</small></span><b>${formatMoney(value)}</b></div>`).join("")}
        <div class="receipt-total ${m.profit >= 0 ? "is-good" : "is-bad"}"><span>남은 돈<small>세전 · 4대보험·카드수수료 같은 월 정산 비용 전</small></span><b>${formatMoney(m.profit)}</b></div>
      </section>
      ${report.topLosses.length ? `<section class="report-panel month-coach">
        <span class="meta-label">놓친 손님 · 다음엔 이렇게</span>
        <div class="coach-list">${report.topLosses.slice(0, 2).map((loss, index) => `<div class="coach-item"><span class="coach-rank">${index + 1}</span><div><strong>${LOSS_COACH[loss.id]?.label ?? loss.label} <em>${loss.count}명</em></strong><p>${LOSS_COACH[loss.id]?.tip ?? escapeHtml(loss.detail ?? "")}</p></div></div>`).join("")}</div>
        <p class="leak-verdict">${report.verdict}</p>
      </section>` : ""}
      ${coachMarkup()}
      <details class="report-panel report-more"><summary>자세히 — 손님 퍼널·리뷰·장사 노트·조건 비교</summary>
      <div class="report-grid">
        <section class="report-panel"><span class="meta-label">손님 퍼널</span><h2>지나간 사람보다, 떨어져 나간 이유</h2><div class="funnel-chart">
          ${funnel.map(([label, value]) => `<div class="funnel-step"><span>${label}</span><div class="funnel-track"><i style="width:${value / maxFunnel * 100}%"></i></div><strong>${value}명</strong></div>`).join("")}
        </div></section>
        <section class="report-panel"><span class="meta-label">놓친 수요 전체</span><h2>오늘 놓친 수요</h2><div class="loss-list">
          ${report.topLosses.slice(0, 5).map((loss) => `<div class="loss-item"><span class="loss-icon">!</span><div><strong>${loss.label}</strong><p>${escapeHtml(loss.detail ?? LOSS_EXPLANATIONS[loss.id])}</p></div><b>${loss.count}<small>${Math.round(loss.rate * 100)}%</small></b></div>`).join("") || "<p>의미 있는 이탈이 없었습니다.</p>"}
        </div></section>
      </div>
      ${report.fitReveals?.length ? `<section class="report-panel discovery-panel"><span class="meta-label">오늘의 발견</span><h2>오늘 손님이 가르쳐 준 것</h2><div class="discovery-grid">
        ${report.fitReveals.map((reveal) => {
          const menu = getById(MENUS, reveal.menuId);
          const customer = getById(CUSTOMERS, reveal.customerId);
          const toneClass = reveal.symbol === "◎" ? "good" : reveal.symbol === "○" ? "" : "bad";
          return `<div class="discovery-item ${toneClass}"><b>${reveal.symbol}</b><div><strong>${menu?.name ?? reveal.menuId} × ${customer?.short ?? reveal.customerId}</strong><span>${reveal.symbol === "◎" ? "이 조합이 우리 가게의 무기입니다." : reveal.symbol === "○" ? "나쁘지 않지만 결정적이지 않습니다." : "이 손님에게는 다른 답이 필요합니다."}</span></div></div>`;
        }).join("")}
      </div></section>` : ""}
      ${(() => {
        const owner = report.metrics.ownerActions;
        if (!owner) return "";
        const parts = [];
        if (owner.flyers) parts.push(`전단지 ${owner.flyers}장 → 관심 ${owner.flyerEntered}명`);
        if (owner.drinks) parts.push(`음료 서비스 ${owner.drinks}잔 → 이탈 구제 ${owner.drinksSaved}명`);
        if (owner.cleaned) parts.push(`직접 치운 테이블 ${owner.cleaned}개`);
        if (owner.machineCleans) parts.push(`머신 청소 ${owner.machineCleans}회`);
        if (owner.restocks) parts.push(`쇼케이스 보충 ${owner.restocks}회`);
        return parts.length ? `<div class="owner-report"><span class="meta-label">사장의 손</span><p>${parts.join(" · ")}</p></div>` : "";
      })()}
      <div class="report-bottom">
        <section class="report-panel notebook-panel">
          <span class="meta-label">사장의 장사 노트 — 오늘까지의 기록</span>
          <h2>손님이 가르쳐 준 것, 다음 판의 무기</h2>
          <p class="notebook-lede">◎ 찰떡 조합은 밀고, △ 불일치 메뉴는 다음 달 '메뉴 개편'에서 빼는 게 정석입니다. 이 표는 월 계획의 메뉴 카드에도 그대로 붙어 있습니다.</p>
          ${notebookTableMarkup(state.simulation)}
        </section>
        <div class="review-stack">
          ${report.influencerNote ? `<div class="influencer-note ${report.influencerNote.tone}"><span class="meta-label">영업 후</span><p>${report.influencerNote.text}</p></div>` : ""}
          ${reviews.map((review) => `<article class="review-card ${review.tone}"><span class="meta-label">${review.stars ? `${"★".repeat(Math.floor(review.stars))} ${review.stars.toFixed(1)}` : "리뷰 없음"} · ${review.customer}</span><p>“${escapeHtml(review.text)}”</p><span class="metric-label">${review.reason ? (review.tone === "good" ? PRAISE_EXPLANATIONS[review.reason] : LOSS_EXPLANATIONS[review.reason]) ?? "고객 경험" : "행동 데이터 우선"}</span></article>`).join("")}
        </div>
      </div>
      ${experimentMarkup()}
      </details>
      <div class="report-actions">${!isWeekendReport && state.campaign.month === 1
        ? `<button class="cta" id="go-next" type="button"><span>주말 영업 준비</span><span aria-hidden="true">→</span></button>`
        : `<button class="cta" id="go-next" type="button"><span>${monthInfo(state.campaign.month).name} 마감 정산</span><span aria-hidden="true">→</span></button>`}</div>
    </section>`;
  mountExperiment();
  mountCoach();
  document.querySelector("#go-next")?.addEventListener("click", () => {
    const campaign = state.campaign;
    if (isWeekendReport) campaign.weekendReport = report; else campaign.weekdayReport = report;
    if (campaign.month === 1 && !isWeekendReport) {
      campaign.stage = "weekend";
      applySeasonDemand();
      state.simulation.startDay(6);
      setView("brief");
      return;
    }
    closeMonth();
  });

  platform.logEvent("day_closed", {
    day: report.day,
    profit: Math.round(report.metrics.profit * 10000),
    served: report.metrics.served,
    hours: `${report.metrics.openHour}-${report.metrics.closeHour}`,
  });
  evaluateAchievements({ report, day: report.day, maxDays: GAME_CONFIG.maxDays })
    .then((unlocked) => unlocked.forEach((item, index) => {
      setTimeout(() => { toast(`업적 달성 — ${item.name}`); sounds.bell(); }, 400 + index * 900);
    }))
    .catch(() => {});
}

function actionDisabled(action) {
  if (action.type === "upgrade" && state.simulation.upgrades.includes(action.id)) return true;
  return action.cost > state.simulation.cash;
}

// 대표일 하나만 플레이한 달은 나머지 하루를 헤드리스로 채운다.
// 사장이 없는 날은 개입이 없으므로 자연히 결과가 나빠진다 — 별도 페널티가 필요 없다.
// 그 달의 이벤트 + 플레이어 선택을 하나의 효과 묶음으로 합친다
function resolveMonthEffects() {
  const campaign = state.campaign;
  const merged = {};
  const multiply = (key, value) => { merged[key] = (merged[key] ?? 1) * value; };
  const add = (key, value) => { merged[key] = (merged[key] ?? 0) + value; };

  for (const event of campaign.events ?? []) {
    const picked = campaign.eventChoices?.[event.id];
    const layers = [event.effects ?? {}];
    if (picked) {
      const option = event.choice?.options.find((item) => item.id === picked);
      if (option) layers.push(option.effects ?? {});
    }
    for (const layer of layers) {
      for (const [key, value] of Object.entries(layer)) {
        if (key === "awareness" || key === "satisfaction") add(key, value);
        else if (typeof value === "number") multiply(key, value);
        else merged[key] = value;
      }
    }
  }
  return merged;
}

function applySeasonDemand() {
  const sim = state.simulation;
  const campaign = state.campaign;
  const effects = resolveMonthEffects();
  sim.monthEffects = effects;
  // 계절 기본 계수 × 이벤트 수요 배수
  sim.demandFactor = seasonFactor(campaign.month, sim.district.id) * (effects.demand ?? 1);
}

// 달이 바뀔 때 그 달의 이벤트를 뽑는다
function rollMonthEvents() {
  const campaign = state.campaign;
  campaign.events = eventsForMonth(campaign.month, state.simulation?.district.id.length ?? 5, state.simulation?.district.id ?? null);
  campaign.eventChoices = {};
  // 선택지가 있는 이벤트는 기본값을 미리 넣어 둔다(안 고르고 넘겨도 진행되도록)
  for (const event of campaign.events) {
    if (event.choice) campaign.eventChoices[event.id] = event.choice.options.at(-1).id;
  }
}

function ensureBothDays() {
  const campaign = state.campaign;
  const sim = state.simulation;
  applySeasonDemand();
  if (!campaign.weekdayReport) {
    sim.startDay(1);
    campaign.weekdayReport = sim.runToEnd();
  }
  if (!campaign.weekendReport) {
    sim.startDay(6);
    campaign.weekendReport = sim.runToEnd();
  }
}

function chapterLabel(month) {
  return month < 4 ? "CHAPTER 1 · 문을 열다" : month < 9 ? "CHAPTER 2 · 성장의 비용" : "CHAPTER 3 · 남는 돈과 내 시간";
}

function advanceMonth() {
  const campaign = state.campaign;
  campaign.month += 1;
  campaign.weekdayReport = null;
  campaign.weekendReport = null;
  campaign.stage = "monthPlan";
  rollMonthEvents();
  state.selectedActions = [];
  applyPendingExperiment();
}

function closeMonth({ show = true } = {}) {
  const campaign = state.campaign;
  const sim = state.simulation;
  ensureBothDays();
  const summary = buildMonthSummary({
    monthNumber: campaign.month,
    districtId: sim.district.id,
    weekdayReport: campaign.weekdayReport,
    weekendReport: campaign.weekendReport,
    businessTypeId: campaign.businessTypeId,
    loanAmount: campaign.loanAmount ?? 0,
    oneOff: sim.monthSpending,
  });
  // 시뮬레이션은 이틀치만 현금에 반영했으므로, 나머지 한 달을 여기서 정산한다.
  const alreadyApplied = campaign.weekdayReport.metrics.profit + campaign.weekendReport.metrics.profit;
  sim.cash += summary.profit - alreadyApplied + sim.monthSpending.expense;
  summary.cashBefore = campaign.openingCash;
  summary.cashAfter = sim.cash;
  sim.monthSpending = { expense: 0, investment: 0, entries: [] };
  campaign.openingCash = sim.cash;
  summary.ownerStress = Math.round(sim.ownerStress ?? 0);
  summary.plan = { hours: sim.hourPlan.name, staffing: sim.staffing.name, owner: sim.ownerRole.name };
  summary.events = (campaign.events ?? []).map((event) => ({
    title: event.title,
    icon: event.icon,
    situation: event.situation,
    picked: event.choice?.options.find((item) => item.id === campaign.eventChoices?.[event.id])?.name ?? null,
  }));
  // 사장 노동은 플레이한 이틀이 아니라 그 달 전체 영업일 기준으로 쌓인다.
  campaign.ownerMinutesTotal += summary.ownerMinutes;
  campaign.months.push(summary);
  campaign.stage = "monthClose";
  platform.logEvent("month_closed", { month: campaign.month, profit: Math.round(summary.profit * 10000) });
  evaluateAchievements({ monthSummary: summary, day: campaign.month, maxDays: 12 })
    .then((unlocked) => unlocked.forEach((item, index) => {
      setTimeout(() => { toast(`업적 달성 — ${item.name}`); sounds.bell(); }, 500 + index * 900);
    }))
    .catch(() => {});
  if (show) { sounds.bell(); setView("monthClose"); }
}

function renderMonthClose() {
  const campaign = state.campaign;
  const sim = state.simulation;
  const summary = campaign.months.at(-1);
  const previous = campaign.months.at(-2);
  const isFinalMonth = campaign.month >= 12;
  const naive = (summary.weekdayProfit * summary.days.weekdays) + (summary.weekendProfit * summary.days.weekends);
  const gap = naive - summary.profit;
  topbarStatus.innerHTML = statusMarkup(`${summary.name} / 월 마감 정산`);

  const pct = (value) => `${(value * 100).toFixed(1)}%`;
  // 사장 노동: 월 누적 → 주간 환산. "주 40시간"이라는 익숙한 자로 재보게 한다.
  const ownerHours = Math.round(summary.ownerMinutes / 60);
  const totalDays = summary.days.weekdays + summary.days.weekends;
  const weeklyHours = Math.round((ownerHours * 7) / Math.max(1, totalDays));
  const stressNow = summary.ownerStress ?? 0;
  // 이번 달 이탈 원인 상위 3개 — 각각에 다음 달 처방을 붙인다
  const coachItems = Object.entries(summary.losses ?? {})
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([key, count]) => ({ key, count, ...(LOSS_COACH[key] ?? { label: key, tip: "" }) }));
  const c = summary.costs;
  const sh = summary.shares;
  const monthWage = summary.ownerMinutes > 0 ? Math.round((summary.profit * 10000) / (summary.ownerMinutes / 60)) : null;
  // 영수증 다섯 줄 — 자세한 14줄 원장은 '자세히' 안에 그대로 둔다
  const monthReceipt = [
    ["재료", c.food + c.waste, "원두·부재료·폐기"],
    ["인건비", c.labor + c.severance + c.insurance, "퇴직금 적립·4대보험 포함"],
    ["월세", c.rent, "계약 월세"],
    ["수수료·소모품", c.cardFee + c.delivery + c.supplies + c.keeping, "카드·배달 수수료·소모품·기장"],
    ["기타", c.utility + (c.interest ?? 0) + (c.action ?? 0) + (c.oneOffExpense ?? 0), "공과금·대출 이자·운영·일회성"],
  ];
  // 실매출에서 하나씩 빼고 마지막에 남는 돈을 보여준다
  const costRows = [
    ["재료비 (매출원가)", c.food, sh.food, null],
    ["인건비", c.labor, sh.labor, null],
    ["└ 퇴직금 적립", c.severance, sh.severance, "인건비의 8.3%"],
    ["└ 4대보험 사업자부담", c.insurance, sh.insurance, "인건비의 9.6%"],
    ["월세", c.rent, sh.rent, null],
    ["공과금", c.utility, sh.utility, null],
    ["카드 결제 수수료", c.cardFee, sh.cardFee, "실매출의 1.5%"],
    ["배달 중개·결제 수수료", c.delivery, sh.delivery, "배달 매출의 10.8%"],
    ["소모품·포장재·점검 적립", c.supplies, sh.supplies, "실매출의 5%"],
    ["기장·세무", c.keeping, summary.netRevenue > 0 ? c.keeping / summary.netRevenue : 0, null],
    ["대출 이자", c.interest ?? 0, summary.netRevenue > 0 ? (c.interest ?? 0) / summary.netRevenue : 0, summary.loanAmount ? `${formatMoney(summary.loanAmount, true)} 대출 · 연 6.5%` : null],
    ["폐기", c.waste, c.waste / Math.max(1, summary.netRevenue), null],
    ["반복 운영액션", c.action ?? 0, (c.action ?? 0) / Math.max(1, summary.netRevenue), "대표일 지출을 영업일수로 환산"],
    ["이번 달 일회성 지출", c.oneOffExpense ?? 0, (c.oneOffExpense ?? 0) / Math.max(1, summary.netRevenue), "마케팅·이벤트·전환 비용 · 한 번만"],
  ];

  screen.innerHTML = `
    <section class="report-screen enter-up">
      <header class="report-header">
        <div>
          <p class="section-kicker">${summary.name} / MONTHLY SETTLEMENT</p>
          <h1 class="report-title">${summary.name} 마감 리포트<br /><em>한 달은 하루의 30배가 아닙니다.</em></h1>
        </div>
        <div class="report-verdict">
          <strong>계절 계수 ×${summary.season.toFixed(2)}</strong>
          <p>${summary.note}</p>
        </div>
      </header>
      ${leagueHoursNote()}

      <div class="report-kpis">
        <div class="report-kpi"><span class="metric-label">월 매출</span><strong>${formatMoney(summary.revenue)}</strong>${previous ? deltaChip(summary.revenue, previous.revenue) : '<small class="kpi-delta">첫 달 기준선</small>'}</div>
        <div class="report-kpi"><span class="metric-label">월 비용</span><strong>${formatMoney(summary.totalCost)}</strong>${previous ? deltaChip(summary.totalCost, previous.totalCost, true) : '<small class="kpi-delta">첫 달 기준선</small>'}</div>
        <div class="report-kpi"><span class="metric-label">월 순이익</span><strong class="${summary.profit >= 0 ? "positive" : "negative"}">${formatMoney(summary.profit)}</strong>${previous ? deltaChip(summary.profit, previous.profit) : '<small class="kpi-delta">첫 달 기준선</small>'}</div>
        <div class="report-kpi"><span class="metric-label">영업일</span><strong>${summary.days.weekdays + summary.days.weekends}일</strong><small class="kpi-delta">평일 ${summary.days.weekdays} · 주말 ${summary.days.weekends}</small></div>
        <div class="report-kpi"><span class="metric-label">사장 노동</span><strong>${ownerHours}시간</strong><small class="kpi-delta ${weeklyHours >= 52 ? "bad" : ""}">주 ${weeklyHours}시간${weeklyHours >= 52 ? " · 과로 구간" : weeklyHours >= 40 ? " · 풀타임 이상" : ""}</small><small class="kpi-delta ${stressNow >= 50 ? "bad" : "good"}">스트레스 ${stressNow} / 100</small><small class="kpi-delta ${monthWage !== null && monthWage >= GAME_CONFIG.minimumWage ? "good" : "bad"}">월 시급 ${monthWage === null ? "—" : wonText(monthWage)}</small></div>
        <div class="report-kpi"><span class="metric-label">보유 현금</span><strong>${formatMoney(summary.cashAfter)}</strong><small class="kpi-delta">${summary.cashAfter < 500 ? "위험 — 운전자금 부족" : "운영 가능"}</small></div>
      </div>

      <section class="receipt" aria-label="${summary.name} 영수증">
        <span class="meta-label">${summary.name} 영수증 · 대표일 두 날을 한 달로 환산</span>
        <div class="receipt-line is-revenue"><span>실매출<small>부가세 적립 제외</small></span><b>${formatMoney(summary.netRevenue)}</b></div>
        ${monthReceipt.map(([label, value, note]) => `<div class="receipt-line"><span>${label}<small>${note}</small></span><b>${formatMoney(-value)}</b></div>`).join("")}
        <div class="receipt-total ${summary.profit >= 0 ? "is-good" : "is-bad"}"><span>남은 돈<small>세전 영업이익</small></span><b>${formatMoney(summary.profit)}</b></div>
      </section>

      <div class="reality-check">
        <span class="meta-label">하루 감각 vs 한 달 현실</span>
        <div class="reality-grid">
          <div><span>플레이한 이틀로 계산하면</span><b>${formatMoney(naive)}</b></div>
          <div class="is-arrow" aria-hidden="true">→</div>
          <div><span>실제 월 순이익</span><b class="${summary.profit >= 0 ? "is-good" : "is-bad"}">${formatMoney(summary.profit)}</b></div>
          <div class="is-gap"><span>사라진 돈</span><b>${formatMoney(gap)}</b></div>
        </div>
        <p>4대보험·카드수수료·소모품·기장료는 하루 장사에서는 보이지 않습니다. 월 단위로만 청구되거든요.</p>
      </div>

      <details class="report-panel"><summary>자세히 — 현금 대사·14줄 원장·이탈·이벤트</summary>
      <div class="reality-check cash-reconciliation">
        <span class="meta-label">현금 대사 · 초기 보증금/집기는 개업 때 지급 · 운영이익과 별도</span>
        <p>월초 ${formatMoney(summary.cashBefore)} + 영업이익 ${formatMoney(summary.profit)} − 추가 자산 취득 ${formatMoney(summary.investmentOutflow ?? 0)} = 월말 ${formatMoney(summary.cashAfter)}</p>
        ${(summary.oneOff?.entries ?? []).map((entry) => `<p>${escapeHtml(entry.label)} · ${formatMoney(entry.cost)} · ${entry.investment ? "자산 취득 (현금만 차감)" : "일회성 비용 (손익 반영)"}</p>`).join("")}
      </div>

      ${coachItems.length ? `<div class="month-coach">
        <span class="meta-label">관측한 이탈 상위 3개 · 아래 대응은 검증할 가설</span>
        <div class="coach-list">
          ${coachItems.map((item, index) => `
            <div class="coach-item">
              <span class="coach-rank">${index + 1}</span>
              <div>
                <strong>${item.label} <em>월 ${item.count}명 이탈</em></strong>
                <p>${item.tip}</p>
              </div>
            </div>`).join("")}
        </div>
      </div>` : ""}

      ${summary.events?.length ? `<div class="event-recap">
        <span class="meta-label">이 달에 있었던 일</span>
        <div class="event-recap-list">
          ${summary.events.map((event) => `
            <div class="event-recap-item">
              <span aria-hidden="true">${event.icon}</span>
              <div><strong>${event.title}</strong><p>${event.situation}</p>${event.picked ? `<em>선택 — ${event.picked}</em>` : ""}</div>
            </div>`).join("")}
        </div>
      </div>` : ""}

      <div class="report-grid">
        <section class="report-panel">
          <span class="meta-label">MONTHLY LEDGER</span>
          <h2>실매출에서 무엇이 빠졌나</h2>
          <div class="ledger-sheet">
            <div class="ledger-top">
              <div><span>부가세 적립 제외 수입</span><small>수입÷11 적립 · 매입세액 미반영</small></div>
              <b>${formatMoney(summary.netRevenue)}</b>
            </div>
            ${costRows.filter(([, value]) => Math.abs(value) > 0.001).map(([label, value, shareValue, note]) => `
              <div class="ledger-line ${label.startsWith("└") ? "is-sub" : ""}">
                <span>${label}${note ? `<small>${note}</small>` : ""}</span>
                <em>${pct(shareValue)}</em>
                <b>−${formatMoney(value)}</b>
              </div>`).join("")}
            <div class="ledger-bottom ${summary.profit >= 0 ? "is-good" : "is-bad"}">
              <div><span>남은 돈</span><small>세전 영업이익</small></div>
              <b>${formatMoney(summary.profit)}<i>${pct(sh.profit)}</i></b>
            </div>
          </div>
        </section>
        <section class="report-panel">
          <span class="meta-label">YEAR TO DATE</span>
          <h2>1월부터 지금까지</h2>
          <div class="year-bars">
            ${campaign.months.map((m) => {
              const peak = Math.max(...campaign.months.map((x) => Math.abs(x.profit)), 1);
              const height = clamp(Math.abs(m.profit) / peak) * 100;
              return `<div class="year-bar ${m.profit >= 0 ? "is-good" : "is-bad"}" title="${m.name} ${formatMoney(m.profit)}">
                <i style="height:${Math.max(4, height)}%"></i><span>${m.n ?? m.monthNumber}</span>
              </div>`;
            }).join("")}
          </div>
          <div class="ytd-total">
            <span>누적 순이익</span>
            <b class="${campaign.months.reduce((a, m) => a + m.profit, 0) >= 0 ? "is-good" : "is-bad"}">${formatMoney(campaign.months.reduce((a, m) => a + m.profit, 0))}</b>
          </div>
        </section>
      </div>

      </details>
      ${coachMarkup()}
      ${experimentMarkup()}
      <div class="chapter-strip"><span>${chapterLabel(campaign.month)}</span><p>${state.campaignMode === "chapters" ? "같은 선택을 유지하며 중간 달은 자동 계산합니다. 이벤트는 기본 선택을 적용하며, 12개월 기록은 모두 남습니다." : "매달 경영 결정을 직접 내리는 전체 캠페인입니다."}</p></div>
      <div class="report-actions">
        <button class="cta" id="month-next" type="button"><span>${isFinalMonth ? "연말정산 하기" : state.campaignMode === "chapters" ? (campaign.month < 4 ? "2–3월 자동 정산 → 4월 성장 계획" : campaign.month < 9 ? "5–8월 자동 정산 → 9월 생존 계획" : "남은 달 자동 정산 → 연말정산") : `${monthInfo(campaign.month + 1).name} 경영 계획`}</span><span aria-hidden="true">→</span></button>
        ${state.campaignMode === "chapters" && !isFinalMonth ? `<button class="text-button" id="switch-full" type="button">다음 달부터 매달 직접 결정하기</button>` : ""}
      </div>
    </section>`;

  mountExperiment();
  mountCoach();
  document.querySelector("#switch-full")?.addEventListener("click", () => { state.campaignMode = "full"; setView("monthClose"); });
  document.querySelector("#month-next").addEventListener("click", () => {
    if (isFinalMonth) {
      setView("final");
      return;
    }
    const target = state.campaignMode === "chapters" ? (campaign.month < 4 ? 4 : campaign.month < 9 ? 9 : 13) : campaign.month + 1;
    while (campaign.month + 1 < target) {
      advanceMonth();
      chargeEventChoices();
      applySeasonDemand();
      campaign.experimentBase = sim.exportState();
      closeMonth({ show: false });
      campaign.months.at(-1).autoAdvanced = true;
    }
    if (target === 13) { setView("final"); return; }
    advanceMonth();
    sounds.click();
    setView("monthPlan");
  });
}

function experimentMarkup() {
  const saved = state.campaign?.experimentBase;
  if (!saved) return "";
  return `<details class="report-panel experiment-panel"><summary>조건 하나 바꿔보기 · 예상 → 비교 → 결정</summary>
    <p>같은 시작 상태·손님 난수·자동 운영으로 비교합니다. 실제 매출 예측이나 직접 플레이의 재현은 아닙니다.</p>
    <form id="experiment-form" class="experiment-controls">
      <label for="experiment-change">바꿀 조건</label><select id="experiment-change">${experimentChoices(saved, { bakeryGearBought: state.bakeryGearBought }).map(item => `<option value="${item.key}:${item.id}">${escapeHtml(item.label)}</option>`).join("")}</select>
      <label for="experiment-prediction">1. 월 영업이익이 어떻게 바뀔까요?</label><select id="experiment-prediction" required><option value="">내 예상 선택</option><option value="up">늘어난다</option><option value="same">같다</option><option value="down">줄어든다</option></select>
      <button class="primary-button" id="run-experiment" type="submit">2. 같은 조건으로 비교</button>
    </form><div id="experiment-results" aria-live="polite"></div>
  </details>${budgetComparisonMarkup()}`;
}

function budgetComparisonMarkup() {
  const month = state.campaign?.months.at(-1);
  if (!month) return '<p class="budget-unavailable">내 월세·초기 투자금·생활비 비교는 첫 월 마감 후 열립니다.</p>';
  return `<details class="report-panel budget-panel"><summary>내 조건으로 계산 · ${month.monthNumber}월 장부 기준</summary>
    <p>월세만 바꾸고 매출·수요·인력·기존 대출 이자는 그대로 둡니다. 초기 투자금은 남는 준비자금만 바꿉니다. 게임에는 적용되지 않으며 실제 창업 수익 예측이 아닙니다.</p>
    <form id="budget-form" class="experiment-controls">${[["capital", "준비한 총자금 (기존 대출 포함)"], ["investment", "초기 총투입금 (보증금·권리금·시설·개업비 포함)"], ["rent", "점포 전체 월세 (평당 아님)"], ["living", "매달 필요한 생활비"]].map(([key, label]) => `<label for="budget-${key}">${label} · 만원</label><input id="budget-${key}" name="${key}" type="number" inputmode="decimal" min="0" max="1000000" step="0.01" required />`).join("")}
    <button class="primary-button" type="submit">내 조건 비교하기</button></form><div id="budget-results" aria-live="polite"></div></details>`;
}

function mountBudgetComparison() {
  const form = document.querySelector("#budget-form");
  if (!form) return;
  const campaign = state.campaign;
  const month = campaign.months.at(-1);
  const initial = campaign.initialSettings ?? state;
  const defaults = campaign.budgetInputs ?? { capital: getById(CAPITAL_OPTIONS, initial.capitalId ?? "standard").amount + (initial.loanUnits ?? 0) * LOAN_UNIT, investment: campaign.setupOutflow, rent: month.costs.rent, living: GAME_CONFIG.ownerLiving };
  for (const [key, value] of Object.entries(defaults)) if (form.elements.namedItem(key)) form.elements.namedItem(key).value = Number(value).toFixed(2);
  const output = document.querySelector("#budget-results");
  const read = () => Object.fromEntries(["capital", "investment", "rent", "living"].map(key => [key, form.elements.namedItem(key).valueAsNumber]));
  const render = () => {
    if (!form.reportValidity()) return;
    try {
      const result = compareBudget(month, read());
      const runway = result.openingCash < 0 ? "개업 전 자금 부족 — 준비자금 또는 투자금을 다시 확인하세요." : result.runway === null ? "이 단순 가정에서는 매월 자금이 줄지 않습니다. 생존 기간이나 성공을 보장하지 않습니다." : `같은 월 손익·생활비가 반복되면 약 ${result.runway.toFixed(1)}개월 후 준비자금 소진. 계절·추가 투자·연말 세금에 따라 짧아질 수 있습니다.`;
      const lines = [`OPEN IN SEOUL · 내 조건 비교 · ${DATA_VERSION}`, `${month.monthNumber}월 시뮬레이션 장부 기준(공공데이터 보정) / 실제 창업 수익 예측 아님`,
        `준비 총자금 ${formatMoney(result.inputs.capital)} / 초기 총투입금 ${formatMoney(result.inputs.investment)}`,
        `월세 ${formatMoney(result.inputs.rent)} / 생활비 ${formatMoney(result.inputs.living)}`,
        `기준 월 영업이익 ${formatMoney(result.baselineProfit)} / 기준 월세 ${formatMoney(result.baselineRent)}`,
        `변경 월 영업이익 ${formatMoney(result.profit)} / 사장 노동 ${result.ownerHours.toFixed(1)}시간 (변경 없음)`,
        `개업 후 준비자금 ${formatMoney(result.openingCash)} / 생활비 차감 후 월 잔여 ${formatMoney(result.afterLiving)}`, runway,
        "월세만 변경. 매출·수요·인력·기존 대출 이자 유지. 연말 소득세·대출 원금 상환·추가 투자는 미반영. 초기 투자금은 월 비용에 중복 차감하지 않음. 생활비는 사업 비용이 아닌 별도 인출 가정."];
      output.innerHTML = `<p>기준 월세 ${formatMoney(result.baselineRent)} → 내 월세 ${formatMoney(result.inputs.rent)}</p><dl class="budget-values"><dt>변경 월 영업이익</dt><dd>${formatMoney(result.profit)}</dd><dt>생활비 차감 후 월 잔여</dt><dd>${formatMoney(result.afterLiving)}</dd><dt>개업 후 준비자금</dt><dd>${formatMoney(result.openingCash)}</dd><dt>사장 노동 (변경 없음)</dt><dd>${result.ownerHours.toFixed(1)}시간</dd></dl><p>${runway}</p><p>${lines.at(-1)}</p><button class="secondary-button" id="export-budget" type="button">입력·결과·가정 텍스트 저장</button>`;
      output.querySelector("#export-budget").onclick = () => downloadFile("open-in-seoul-my-budget.txt", lines.join("\n"), "text/plain;charset=utf-8");
      campaign.budgetInputs = result.inputs;
      saveProgress();
    } catch (error) { output.textContent = error.message; }
  };
  form.onsubmit = event => { event.preventDefault(); render(); };
  form.oninput = () => { output.textContent = "입력이 바뀌었습니다. 비교하기를 다시 눌러 결과를 갱신하세요."; };
  if (campaign.budgetInputs) render();
}

function coachMarkup() {
  const campaign = state.campaign;
  if (!campaign?.experimentBase) return "";
  const report = state.simulation.lastReport;
  const monthly = state.view !== "report";
  const losses = monthly ? campaign.months.at(-1)?.losses : report?.metrics.losses;
  const signature = JSON.stringify(["staff-guard-v2", campaign.month, monthly, report?.day, losses]);
  campaign.coach ??= {};
  if (campaign.coachSignature !== signature || !campaign.coach[campaign.month]) {
    campaign.coach[campaign.month] = buildCoach(campaign.experimentBase, { monthNumber: campaign.month, businessTypeId: campaign.businessTypeId, loanAmount: campaign.loanAmount, bakeryGearBought: state.bakeryGearBought, losses, byType: report?.metrics.byType });
    campaign.coachSignature = signature;
  }
  const cards = campaign.coach[campaign.month];
  const cardMarkup = (card, index) => `<article class="coach-card"><h3>${card.title}</h3><p>${escapeHtml(card.observation ?? "다른 운영 조건도 비교해 볼 수 있습니다.")}${monthly ? " (대표 영업일을 월 단위로 환산한 시뮬레이션 결과)" : ""}</p><p><b>${escapeHtml(card.from)} → ${escapeHtml(card.to)}</b></p><p id="coach-text-${card.id}">${escapeHtml(card.explanation)}</p><button class="secondary-button" data-coach-mission="${index}" type="button">내 예상부터 비교하기</button></article>`;
  return `<section class="report-panel evidence-coach"><span class="meta-label" id="coach-mode">계산 근거 코치 · 생성 AI 미연결</span><h2>다음엔 한 가지만 바꿔보세요.</h2>${cardMarkup(cards[0], 0)}<details><summary>다른 비교 가설 ${cards.length - 1}개</summary>${cards.slice(1).map((card, index) => cardMarkup(card, index + 1)).join("")}</details><p id="mission-result" aria-live="polite"></p></section>`;
}

function mountCoach() {
  const campaign = state.campaign;
  const cards = campaign.coach?.[campaign.month];
  if (!cards) return;
  screen.querySelectorAll("[data-coach-mission]").forEach(button => button.addEventListener("click", () => {
    const card = cards[Number(button.dataset.coachMission)];
    const select = document.querySelector("#experiment-change");
    select.value = `${card.change.key}:${card.change.id}`;
    select.dispatchEvent(new Event("change"));
    document.querySelector(".experiment-panel").open = true;
    document.querySelector("#experiment-prediction").focus();
  }));
  const mode = document.querySelector("#coach-mode");
  narrateCoach(cards, document.querySelector('meta[name="ois-coach-endpoint"]')?.content).then(result => {
    if (!mode?.isConnected) return;
    mode.textContent = result.mode;
    cards.forEach((card, index) => { document.querySelector(`#coach-text-${card.id}`).textContent = result.texts[index]; });
  });
}

function mountExperiment() {
  mountBudgetComparison();
  const form = document.querySelector("#experiment-form");
  if (!form) return;
  const campaign = state.campaign;
  const select = document.querySelector("#experiment-change");
  const prediction = document.querySelector("#experiment-prediction");
  const output = document.querySelector("#experiment-results");
  const labels = { up: "늘어난다", down: "줄어든다", same: "같다" };
  const renderResult = draft => {
    const result = draft.result;
    const direction = result.delta.profit > 0 ? "up" : result.delta.profit < 0 ? "down" : "same";
    output.innerHTML = `<p>내 예상: ${labels[draft.prediction]} · 계산 결과: ${labels[direction]}.</p><p>${escapeHtml(result.policy)}</p><div class="notebook-table-wrap"><table class="comparison-table"><thead><tr><th>근거</th><th>기존</th><th>변경</th><th>차이</th></tr></thead><tbody>${[
      ["월 영업이익", formatMoney(result.before.profit), formatMoney(result.after.profit), formatMoney(result.delta.profit)],
      ["내 노동", `${(result.before.ownerMinutes / 60).toFixed(1)}시간`, `${(result.after.ownerMinutes / 60).toFixed(1)}시간`, `${(result.delta.ownerMinutes / 60).toFixed(1)}시간`],
      ["정상 제공", result.before.served, result.after.served, result.delta.served],
    ].map(row => `<tr>${row.map(value => `<td>${value}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <p class="labor-tradeoff">${escapeHtml(laborTradeoff(result))}</p>
    <label for="experiment-reflection">3. 이 결과의 영업이익 변화는?</label><select id="experiment-reflection"><option value="">표를 읽고 선택</option><option value="up">늘었다</option><option value="same">같았다</option><option value="down">줄었다</option></select>
    <label for="experiment-reason">4. 내 선택에서 가장 중요한 것은? (정답 없음)</label><select id="experiment-reason"><option value="">판단 기준 선택</option><option value="income">생활비·남는 이익</option><option value="time">내 노동시간·휴식</option><option value="service">손님 제공·서비스</option><option value="verify">현장 확인 전 변경 보류</option></select>
    <p class="experiment-guidance" role="status">이익뿐 아니라 내 노동도 확인하고 선택하세요. 효과가 나쁘면 유지해도 미션을 완료합니다.</p>
    <div class="experiment-decisions">${campaign.month < 12 ? '<button class="secondary-button" data-decision="apply" disabled>다음 달에 적용</button>' : ""}<button class="secondary-button" data-decision="keep" disabled>현재 조건 유지</button></div>`;
    const reflection = output.querySelector("#experiment-reflection");
    const reason = output.querySelector("#experiment-reason");
    // 리그 조건으로 사장 근무가 고정이면 비교만 하고 적용은 막는다
    const roleLocked = result.change.key === "ownerRole" && !!leagueRule(campaign.learning?.rule)?.ownerRole;
    reflection.value = draft.interpretation ?? "";
    reason.value = draft.reason ?? "";
    if (draft.choice && !draft.reason) reason.options[0].textContent = "이전 버전 · 판단 기준 미수집";
    const update = () => {
      draft.interpretation = reflection.value;
      draft.reason = reason.value;
      const valid = reflection.value === direction && !!reason.value;
      reflection.disabled = !!draft.choice;
      reason.disabled = !!draft.choice;
      output.querySelectorAll("[data-decision]").forEach(button => { button.disabled = !valid || !!draft.choice || (roleLocked && button.dataset.decision === "apply"); });
      output.querySelector(".experiment-guidance").textContent = (roleLocked && !draft.choice ? "리그 조건으로 사장 근무는 바꿀 수 없습니다. 비교만 하고 현재 조건을 유지하세요. " : "") + (draft.choice ? `미션 완료 · ${draft.choice === "apply" ? "다음 달 적용 예약" : "현재 조건 유지"}. ${draft.reason ? "예상·결과·해석·판단 기준을 저장했습니다." : "이전 버전 완료 기록을 보존했습니다. 판단 기준은 당시 수집하지 않았습니다."}` : !reflection.value ? "이익뿐 아니라 내 노동도 확인하고 선택하세요." : reflection.value !== direction ? "이익 차이의 부호를 다시 확인하세요. 매출과 이익은 다릅니다." : !reason.value ? "표를 맞게 읽었습니다. 이번 선택에서 중요한 판단 기준도 골라 주세요." : "같은 결과라도 내 목표에 따라 적용하거나 유지할 수 있습니다.");
      saveProgress();
    };
    reflection.onchange = update;
    reason.onchange = update;
    output.querySelectorAll("[data-decision]").forEach(button => button.onclick = () => {
      if (reflection.value !== direction || !reason.value || draft.choice || (roleLocked && button.dataset.decision === "apply")) return;
      draft.choice = button.dataset.decision;
      if (draft.choice === "apply") state.pendingExperiment = { ...result.change };
      else state.pendingExperiment = null;
      campaign.missions ??= [];
      const id = `${campaign.month}:${result.change.key}:${result.change.id}`;
      if (!campaign.missions.includes(id)) campaign.missions.push(id);
      campaign.decisionMissions = [...(campaign.decisionMissions ?? []), { month: campaign.month, change: result.change, prediction: draft.prediction, actual: direction, interpretation: draft.interpretation, reason: draft.reason, choice: draft.choice }].slice(-40);
      update();
      const hoursNote = document.querySelector("#league-hours");
      if (hoursNote) hoursNote.outerHTML = leagueHoursNote();
    });
    update();
  };
  const reset = () => {
    campaign.decisionDraft = { month: campaign.month, condition: select.value, prediction: prediction.value };
    output.innerHTML = "";
    saveProgress();
  };
  select.onchange = () => { prediction.value = ""; reset(); };
  prediction.onchange = reset;
  form.onsubmit = event => {
    event.preventDefault();
    if (!labels[prediction.value]) return;
    const [key, id] = select.value.split(":");
    try {
      const result = compareCondition(campaign.experimentBase, { monthNumber: campaign.month, businessTypeId: campaign.businessTypeId, loanAmount: campaign.loanAmount, bakeryGearBought: state.bakeryGearBought }, { key, id });
      campaign.experiments = [...(campaign.experiments ?? []), result].slice(-20);
      campaign.comparedConditions ??= [];
      const comparisonId = `${campaign.month}:${key}:${id}`;
      if (!campaign.comparedConditions.includes(comparisonId)) campaign.comparedConditions.push(comparisonId);
      campaign.decisionDraft = { month: campaign.month, condition: select.value, prediction: prediction.value, result };
      renderResult(campaign.decisionDraft);
      platform.logEvent("experiment_compared", { month: campaign.month, key, id });
      saveProgress();
    } catch (error) { toast(error.message); }
  };
  const draft = campaign.decisionDraft;
  if (draft?.month === campaign.month && [...select.options].some(option => option.value === draft.condition)) {
    select.value = draft.condition;
    prediction.value = draft.prediction ?? "";
    if (draft.result) { document.querySelector(".experiment-panel").open = true; renderResult(draft); }
  }
}

function applyPendingExperiment() {
  const change = state.pendingExperiment;
  if (!change) return;
  if (change.key === "ownerRole" && leagueRule(state.campaign?.learning?.rule)?.ownerRole) { state.pendingExperiment = null; return; }   // 리그 조건: 사장 근무 고정
  try {
    applyCondition(state.simulation, change, { bakeryGearBought: state.bakeryGearBought });
    if (change.key === "menu") state.menuIds = state.simulation.menus.map(menu => menu.id);
    else state[{ hourPlan: "hourPlanId", staffing: "staffingId", ownerRole: "ownerRoleId" }[change.key]] = change.id;
  } catch { toast("가게 조건이 달라져 예약한 비교 조건을 적용하지 못했습니다."); }
  state.pendingExperiment = null;
}

function compactReport() {
  const root = screen.firstElementChild;
  root.classList.add("compact-report");
  const kpis = root.querySelector(".report-kpis");
  if (kpis && state.view !== "final") {
    const more = document.createElement("details");
    more.className = "report-panel secondary-kpis";
    more.innerHTML = "<summary>매출·비용 등 나머지 지표 보기</summary><div class='report-kpis'></div>";
    [...kpis.children].forEach(item => {
      const label = item.querySelector(".metric-label")?.textContent ?? "";
      if (!/영업이익|월 순이익|사장 노동|보유 현금/.test(label)) more.lastElementChild.append(item);
    });
    if (more.lastElementChild.children.length) kpis.after(more);
  }
  const coach = root.querySelector(".evidence-coach");
  if (coach && kpis && !root.querySelector(".receipt")) kpis.after(coach);
}
function deltaChip(current, before, inverse = false) {
  const change = current - before;
  const neutral = Math.abs(change) < 0.005;
  return `<small class="kpi-delta ${neutral ? "" : (inverse ? change < 0 : change > 0) ? "good" : "bad"}">전월 ${change > 0 ? "+" : ""}${formatMoney(change)}</small>`;
}

function renderImprovements() {
  const campaign = state.campaign;
  const sim = state.simulation;
  const info = monthInfo(campaign.month);
  const season = seasonFactor(campaign.month, sim.district.id);
  const previous = campaign.months.at(-1);
  state.selectedActions = state.selectedActions.filter((id) => ALL_ACTIONS.some((action) => action.id === id));
  const selected = state.selectedActions.map((id) => getById(ALL_ACTIONS, id));
  const selectedCost = selected.reduce((sum, action) => sum + action.cost, 0);
  const canProceed = selected.length <= GAME_CONFIG.maxDailyActions && selectedCost <= sim.cash;
  const plan = getById(HOUR_PLANS, state.hourPlanId);
  // 인건비가 실매출의 30%를 넘었으면 편성을 다시 보라고 대놓고 말해준다.
  const laborAlarm = previous && previous.shares.labor > 0.3 ? previous.shares.labor : null;
  // 1인 카페에는 줄일 인건비 자체가 없다 — 레버를 보여주면 거짓말이 된다.
  const hasHires = hiredLaborCost(sim.format, sim.district, plan, sim.supplyMode, sim.staffing, sim.hires) > 0;
  // ── 메뉴 개편 규칙 ──
  // 작은 평수는 베이커리 메뉴 자체가 불가능하고, 중간 평수는 기구를 증설한 뒤
  // 납품으로만 1~2종을 팔 수 있다. 직접 굽는 건 베이커리 카페의 영역이다.
  const bakeryCount = sim.menus.filter((menu) => menu.bakeryOnly).length;
  const menuGate = (menu) => {
    const selected = sim.menus.some((item) => item.id === menu.id);
    if (selected) return null;
    if (sim.menus.length >= 5) return "메뉴는 5개까지";
    if (!menu.bakeryOnly) return null;
    if (sim.format.id === "solo_cafe") return "작은 평수 — 자리가 없습니다";
    if (!sim.format.bakes) {
      if (!state.bakeryGearBought) return "베이커리 기구 증설 필요";
      if (bakeryCount >= 2) return "납품은 2종까지";
    }
    return null;
  };
  const needsGear = !sim.format.bakes && sim.format.id !== "solo_cafe" && !state.bakeryGearBought;
  const menuNotice = sim.format.id === "solo_cafe"
    ? "작은 평수라 빵·페이스트리는 못 들입니다. 치즈케이크·에이드 같은 납품 디저트까지가 한계입니다."
    : !sim.format.bakes && state.bakeryGearBought
      ? "기구를 증설했습니다. 빵·페이스트리를 납품으로 2종까지 팔 수 있습니다."
      : null;
  topbarStatus.innerHTML = statusMarkup(`${info.name} / 경영 계획`);

  screen.innerHTML = `
    <section class="stage-shell enter-up">
      <header class="stage-head">
        <div>
          <p class="section-kicker">${info.name} / MONTHLY PLAN</p>
          <h1>${info.name}, 무엇을<br /><em>바꿀 것인가.</em></h1>
        </div>
        <div class="season-card">
          <span class="meta-label">이번 달 계절 계수</span>
          <b class="${season >= 1 ? "is-good" : "is-bad"}">×${season.toFixed(2)}</b>
          <p>${info.note}</p>
          ${season < 0.9 ? '<em>비수기입니다. 비용을 줄이는 것도 전략입니다.</em>' : season > 1.1 ? '<em>성수기입니다. 처리능력이 매출 상한을 정합니다.</em>' : ""}
        </div>
      </header>

      <div class="improvement-layout">
        <div>
          ${(campaign.events ?? []).map((event) => `
            <div class="plan-event">
              <span class="event-icon" aria-hidden="true">${event.icon}</span>
              <div>
                <strong>${event.title}</strong>
                <p>${event.situation}</p>
                ${event.choice ? '<em>아침 브리핑에서 어떻게 대응할지 고릅니다.</em>' : ""}
              </div>
            </div>`).join("")}

          <div class="setup-section-head"><h2>이번 달 영업시간</h2><span class="meta-label">인건비가 여기서 결정됩니다</span></div>
          <div class="hours-options">
            ${HOUR_PLANS.map((option) => `
              <button class="hours-option ${option.id === state.hourPlanId ? "is-selected" : ""}" data-hours="${option.id}" type="button">
                <b>${option.name}</b>
                <span>${option.open}:00–${option.close}:00 · ${option.close - option.open}h</span>
                <em>인건비 ${formatMoney(hiredLaborCost(sim.format, sim.district, option, sim.supplyMode, sim.staffing, sim.hires), true)}/일</em>
              </button>`).join("")}
          </div>
          ${leagueHoursNote()}

          <div class="setup-section-head" style="margin-top:22px"><h2>운영 개선과 마케팅</h2><span class="meta-label">SELECT UP TO ${GAME_CONFIG.maxDailyActions}</span></div>
          <div class="action-grid">
            ${ALL_ACTIONS.map((action) => {
              const isSelected = state.selectedActions.includes(action.id);
              const disabled = actionDisabled(action);
              const category = MARKETING.some((item) => item.id === action.id) ? "MARKETING" : "OPERATIONS";
              return `<button class="action-card ${isSelected ? "selected" : ""}" data-action="${action.id}" type="button" ${disabled ? "disabled" : ""}>
                <span class="action-icon">${action.icon}</span><span class="meta-label">${category}</span>
                <h3>${action.name}</h3><p>${action.description}</p>
                <div class="action-cost"><span>${action.type === "marketing" ? `${action.days}일 효과` : "영구 효과"}</span><strong>${disabled && sim.upgrades.includes(action.id) ? "적용됨" : formatMoney(action.cost)}</strong></div>
              </button>`;
            }).join("")}
          </div>

          <div class="setup-section-head" style="margin-top:22px"><h2>메뉴 개편</h2><span class="meta-label">${sim.menus.length} / 5 · 이번 달부터 적용 · ◎/△ = 장사 노트 기록</span></div>
          ${menuNotice ? `<p class="staffing-none">${menuNotice}</p>` : ""}
          <div class="menu-edit-grid">
            ${MENUS.map((menu) => {
              const selected = sim.menus.some((item) => item.id === menu.id);
              const gate = menuGate(menu);
              return `<button class="menu-chip ${selected ? "is-selected" : ""}" data-edit-menu="${menu.id}" type="button" ${!selected && gate ? "disabled" : ""} title="${gate ?? ""}">
                <span class="menu-chip-icon">${menu.icon}</span>
                <b>${menu.name}${menuFitBadge(sim, menu.id)}</b>
                <span class="menu-chip-meta">${gate && !selected ? gate : `${formatMoney(menu.price)}${menu.bakeryOnly && !sim.format.bakes ? " · 납품" : ""}`}</span>
              </button>`;
            }).join("")}
          </div>
          ${needsGear ? `<button class="gear-button" id="buy-bakery-gear" type="button" ${sim.cash < BAKERY_GEAR_COST ? "disabled" : ""}>
            <b>🔧 베이커리 기구 증설 — ${formatMoney(BAKERY_GEAR_COST)}</b>
            <span>쇼케이스·냉장 진열대를 들입니다. 증설해야 빵·페이스트리를 납품받아 팔 수 있습니다.</span>
          </button>` : ""}

          <div class="setup-section-head" style="margin-top:22px"><h2>직원</h2><span class="meta-label">채용·퇴사는 월 단위로</span></div>
          ${state.dismissalNotice ? `<p class="dismissal-alarm">${state.dismissalNotice}</p>` : ""}
          <div class="staff-board">
            <div class="staff-list">
              ${sim.hires.length ? sim.hires.map((hire, index) => `
                <div class="staff-row">
                  <span class="staff-role">${hire.role === "베이커" ? "🥐" : hire.role === "바리스타" ? "☕" : "🧹"} ${hire.role}</span>
                  <span class="staff-meta">${hire.hours}시간 · 일 ${formatMoney((sim.district.hourlyWage * hire.wageMultiplier * hire.hours) / 10000)}</span>
                  <button class="fire-button ${state.everFired ? "is-soft" : "is-hard"}" data-fire="${index}" type="button">퇴사 처리</button>
                </div>`).join("") : `<p class="staffing-none">직원이 없습니다. 전부 사장의 몸으로 때우는 중입니다.</p>`}
            </div>
            <div class="hire-list">
              ${HIRE_OPTIONS.filter((option) => !option.bakeryOnly || sim.format.bakes).map((option) => `
                <button class="hire-button" data-hire="${option.id}" type="button">
                  <b>${option.icon} ${option.role} ${option.hours}시간 채용</b>
                  <span>${option.description} 일 ${formatMoney((sim.district.hourlyWage * option.wageMultiplier * option.hours) / 10000)}</span>
                </button>`).join("")}
            </div>
          </div>
        </div>

        <aside class="selected-actions">
          <span class="meta-label">${info.name} 실행 계획</span>
          <h2>대표 영업일을<br />직접 뛰겠습니까?</h2>
          ${hasHires ? "" : `<p class="staffing-none">직원이 없습니다. 줄일 인건비도, 대신 서 줄 사람도 없습니다 — 1인 카페의 값입니다.</p>`}
          ${laborAlarm ? `<p class="labor-alarm">지난달 인건비가 실매출의 <b>${Math.round(laborAlarm * 100)}%</b>였습니다. 30%를 넘기면 남는 게 없습니다 — 직원 시간을 줄이고 사장이 더 나오는 방법이 있습니다.</p>` : ""}
          <div class="staffing-choice" ${hasHires ? "" : "hidden"}>
            <span class="meta-label">인력 편성</span>
            ${STAFFING_PLANS.map((plan) => `
              <button class="repday ${state.staffingId === plan.id ? "is-selected" : ""}" data-staffing="${plan.id}" type="button">
                <b>${plan.icon} ${plan.name}</b><span>${plan.description}</span>
                <em>일 인건비 ${formatMoney(hiredLaborCost(sim.format, sim.district, getById(HOUR_PLANS, state.hourPlanId), sim.supplyMode, plan, sim.hires))}${plan.ownerExtraHours ? ` · 사장 +${plan.ownerExtraHours}시간` : ""}</em>
              </button>`).join("")}
          </div>

          <div class="repday-choice">
            <button class="repday ${campaign.repDay === "weekday" ? "is-selected" : ""}" data-repday="weekday" type="button">
              <b>평일을 직접</b><span>주말은 사장 자동 배치로 계산하며 노동시간도 포함됩니다.</span>
            </button>
            <button class="repday ${campaign.repDay === "weekend" ? "is-selected" : ""}" data-repday="weekend" type="button">
              <b>주말을 직접</b><span>평일은 사장 자동 배치로 계산하며 노동시간도 포함됩니다.</span>
            </button>
            <button class="repday ${campaign.repDay === "auto" ? "is-selected" : ""}" data-repday="auto" type="button">
              <b>사장 자동 배치로 정산</b><span>사장이 병목을 보고 일하며 실제 노동시간을 계산합니다.</span>
            </button>
          </div>

          <div class="selected-action-list">
            ${selected.length ? selected.map((action, index) => `<div class="selected-action-item"><strong>0${index + 1} · ${action.name}</strong><span>${action.description}</span></div>`).join("")
              : `<div class="selected-action-item"><strong>개선 없음</strong><span>아무것도 바꾸지 않고 넘어갈 수도 있습니다.</span></div>`}
          </div>

          <div class="receipt">
            <div class="receipt-row"><span>현재 현금</span><strong>${formatMoney(sim.cash)}</strong></div>
            <div class="receipt-row"><span>선택 비용</span><strong>${formatMoney(selectedCost)}</strong></div>
            <div class="receipt-row"><span>${plan.name} 일 인건비</span><strong>${formatMoney(hiredLaborCost(sim.format, sim.district, plan, sim.supplyMode, sim.staffing, sim.hires))}</strong></div>
            <div class="receipt-row total"><span>예상 잔액</span><strong>${formatMoney(sim.cash - selectedCost)}</strong></div>
          </div>
          ${previous && previous.cashAfter < 800 ? '<p class="cash-warning">운전자금이 얇습니다. 이번 달에 비용을 늘리면 다음 달 인건비를 못 낼 수 있습니다.</p>' : ""}
          <button class="cta" id="start-month" type="button" ${canProceed ? "" : "disabled"}><span>${campaign.repDay === "auto" ? `${info.name} 자동 진행` : `${info.name} 영업 시작`}</span><span aria-hidden="true">→</span></button>
        </aside>
      </div>
    </section>`;

  screen.querySelectorAll("[data-action]").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.action;
    if (state.selectedActions.includes(id)) state.selectedActions = state.selectedActions.filter((item) => item !== id);
    else if (state.selectedActions.length < GAME_CONFIG.maxDailyActions) state.selectedActions = [...state.selectedActions, id];
    else toast(`한 달에 바꿀 수 있는 것은 ${GAME_CONFIG.maxDailyActions}가지뿐입니다.`);
    sounds.click();
    setView("monthPlan");
  }));
  screen.querySelectorAll("[data-edit-menu]").forEach((button) => button.addEventListener("click", () => {
    const menu = getById(MENUS, button.dataset.editMenu);
    const selected = sim.menus.some((item) => item.id === menu.id);
    if (selected) {
      if (sim.menus.length <= 2) { toast("메뉴가 두 개는 있어야 장사가 됩니다."); sounds.bad(); return; }
      sim.setMenus(sim.menus.filter((item) => item.id !== menu.id));
      toast(`${menu.name}을(를) 메뉴에서 뺐습니다. 이번 달부터 적용됩니다.`);
    } else {
      const gate = menuGate(menu);
      if (gate) { toast(gate); sounds.bad(); return; }
      sim.setMenus([...sim.menus, menu]);
      toast(`${menu.name}을(를) 메뉴에 넣었습니다. 손님 반응은 팔아봐야 압니다.`);
    }
    sounds.click();
    setView("monthPlan");
  }));
  document.querySelector("#buy-bakery-gear")?.addEventListener("click", () => {
    if (sim.cash < BAKERY_GEAR_COST) { toast("현금이 부족합니다."); sounds.bad(); return; }
    sim.spendOnce(BAKERY_GEAR_COST, "베이커리 기구 증설", true);
    state.bakeryGearBought = true;
    sounds.good();
    toast(`베이커리 기구를 증설했습니다. −${formatMoney(BAKERY_GEAR_COST)} — 이제 빵을 납품받아 팔 수 있습니다.`);
    setView("monthPlan");
  });
  screen.querySelectorAll("[data-fire]").forEach((button) => button.addEventListener("click", () => {
    const index = Number(button.dataset.fire);
    const hire = sim.hires[index];
    if (!hire) return;
    const result = sim.removeHire(index);
    if (!result.ok) { toast(result.reason); sounds.bad(); return; }
    if (!state.everFired) {
      // 절차 없는 해고의 값 — 노동부 민원과 한 달치 위로금
      const settlement = Math.round((sim.district.hourlyWage * hire.wageMultiplier * hire.hours * 30) / 10000);
      sim.spendOnce(settlement, "퇴사 전환 비용 (게임 가정)");
      state.everFired = true;
      const code = hire.role.charCodeAt(hire.role.length - 1);
      const josa = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0 ? "이" : "가";
      state.dismissalNotice = `인력 전환 비용 ${formatMoney(settlement)}을 반영했습니다. 첫 퇴사에 한 달 급여를 적용하는 게임 가정입니다. 실제 법적 비용·절차를 뜻하지 않습니다.`;
      sounds.bad();
      toast(`인력 전환 비용 ${formatMoney(settlement)} 반영`);
    } else {
      sounds.click();
      toast(`${hire.role} 퇴사 처리. 다음 영업일부터 인건비에서 빠집니다.`);
    }
    setView("monthPlan");
  }));
  screen.querySelectorAll("[data-hire]").forEach((button) => button.addEventListener("click", () => {
    const option = getById(HIRE_OPTIONS, button.dataset.hire);
    sim.addHire(option);
    sounds.good();
    toast(`${option.role} ${option.hours}시간 채용. 다음 영업일부터 출근합니다.`);
    setView("monthPlan");
  }));
  screen.querySelectorAll("[data-staffing]").forEach((button) => button.addEventListener("click", () => {
    state.staffingId = sim.setStaffing(getById(STAFFING_PLANS, button.dataset.staffing)).id;
    sounds.click();
    setView("monthPlan");
  }));
  screen.querySelectorAll("[data-hours]").forEach((button) => button.addEventListener("click", () => {
    state.hourPlanId = button.dataset.hours;
    sim.setHourPlan(getById(HOUR_PLANS, state.hourPlanId));
    sounds.click();
    setView("monthPlan");
  }));
  screen.querySelectorAll("[data-repday]").forEach((button) => button.addEventListener("click", () => {
    campaign.repDay = button.dataset.repday;
    sounds.click();
    setView("monthPlan");
  }));

  document.querySelector("#start-month").addEventListener("click", () => {
    sim.applyActions(state.selectedActions.map((id) => getById(ALL_ACTIONS, id)));
    state.selectedActions = [];
    sim.setHourPlan(getById(HOUR_PLANS, state.hourPlanId));
    sounds.bell();
    chargeEventChoices();
    applySeasonDemand();
    campaign.experimentBase = sim.exportState();
    if (campaign.repDay === "auto") {
      closeMonth();
      return;
    }
    campaign.stage = campaign.repDay;
    applySeasonDemand();
    sim.startDay(campaign.repDay === "weekend" ? 6 : 1);
    setView("brief");
  });
}

function renderYearEnd() {
  const campaign = state.campaign;
  campaign.runId ??= crypto.randomUUID();
  const sim = state.simulation;
  const ownerHours = campaign.ownerMinutesTotal / 60;
  const settlement = yearEndSettlement({
    months: campaign.months,
    businessTypeId: campaign.businessTypeId,
    ownerHours,
  });
  const grade = yearGrade(settlement, GAME_CONFIG.minimumWage);
  if (!campaign.taxSettled) {
    sim.cash -= settlement.tax;
    campaign.taxSettled = true;
    campaign.cashAfterTax = sim.cash;
  }
  const ending = endingFor({ netProfit: settlement.netProfit, ownerHours });
  const score = campaignScore({
    profit: settlement.netProfit,
    hourlyWon: settlement.hourlyWon,
    reputation: sim.reputation,
    served: campaign.months.reduce((sum, m) => sum + m.served, 0),
  });
  // 수업·리그에서는 게임 랭킹(다른 점수) 대신 리그 점수와 라운드 조건 충족 여부를 보여 준다
  const rule = leagueRule(campaign.learning?.rule);
  const leagueScore = excessProfit({ netProfit: settlement.netProfit, ownerHours });
  const leagueChecks = rule ? ruleChecks(rule, { district: sim.district.id, format: sim.format.id, ownerHours }) : [];
  const best = campaign.months.reduce((a, m) => (m.profit > a.profit ? m : a), campaign.months[0]);
  const worst = campaign.months.reduce((a, m) => (m.profit < a.profit ? m : a), campaign.months[0]);
  const monthsInBlack = campaign.months.filter((m) => m.profit > 0).length;
  topbarStatus.innerHTML = statusMarkup("연말정산 / YEAR-END SETTLEMENT");

  screen.innerHTML = `
    <section class="report-screen enter-up">
      <header class="report-header">
        <div>
          <p class="section-kicker">FOOREND BUSINESS REVIEW / YEAR ONE</p>
          <h1 class="report-title">당신은<br /><em>${ending.name}</em></h1>
          <p class="ending-tagline">${ending.tagline}</p>
        </div>
        <div class="report-verdict is-stats">
          <div><span class="metric-label">사업자</span><b>${settlement.business.name}</b></div>
          <div><span class="metric-label">등급</span><b class="grade-inline">${grade}</b></div>
          <div><span class="metric-label">사장 시급</span><b class="${settlement.hourlyWon >= GAME_CONFIG.minimumWage ? "is-good" : "is-bad"}">${settlement.hourlyWon >= 0 ? `₩${settlement.hourlyWon.toLocaleString("ko-KR")}` : `−₩${Math.abs(settlement.hourlyWon).toLocaleString("ko-KR")}`}</b></div>
        </div>
      </header>

      <div class="ending-card ${ending.id}">
        <span class="ending-icon" aria-hidden="true">${ending.icon}</span>
        <div class="ending-body">
          <p>${ending.body}</p>
          <div class="ending-axes">
            <div class="axis ${settlement.netProfit >= MONEY_LINE ? "is-hit" : ""}">
              <span>얼마를 벌었나</span>
              <b>${formatMoney(settlement.netProfit)}</b>
              <small>대표님 라인 ${formatMoney(MONEY_LINE)}</small>
            </div>
            <div class="axis ${ownerHours <= TIME_LINE ? "is-hit" : ""}">
              <span>내 시간을 지켰나</span>
              <b>${Math.round(ownerHours).toLocaleString("ko-KR")}시간</b>
              <small>여유 라인 ${TIME_LINE.toLocaleString("ko-KR")}시간</small>
            </div>
          </div>
        </div>
      </div>

      <div class="report-kpis">
        <div class="report-kpi"><span class="metric-label">연 매출</span><strong>${formatMoney(settlement.revenue)}</strong></div>
        <div class="report-kpi"><span class="metric-label">연 비용</span><strong>${formatMoney(settlement.cost)}</strong></div>
        <div class="report-kpi"><span class="metric-label">영업이익</span><strong class="${settlement.operatingProfit >= 0 ? "positive" : "negative"}">${formatMoney(settlement.operatingProfit)}</strong></div>
        <div class="report-kpi"><span class="metric-label">${settlement.business.id === "corp" ? "법인세" : "종합소득세"}</span><strong class="negative">−${formatMoney(settlement.tax)}</strong><small class="kpi-delta">세율 ${Math.round(settlement.taxRate * 100)}%</small></div>
        <div class="report-kpi"><span class="metric-label">세후 순이익</span><strong class="${settlement.netProfit >= 0 ? "positive" : "negative"}">${formatMoney(settlement.netProfit)}</strong></div>
        <div class="report-kpi"><span class="metric-label">흑자 달</span><strong>${monthsInBlack} / 12</strong></div>
        <div class="report-kpi"><span class="metric-label">세후 보유 현금</span><strong>${formatMoney(campaign.cashAfterTax)}</strong><small class="kpi-delta">초기 자본과 이익은 다릅니다 · 대출 원금 상환 미반영</small></div>
      </div>
      ${coachMarkup()}
      ${experimentMarkup()}

      <div class="hourly-verdict is-year ${settlement.hourlyWon >= GAME_CONFIG.minimumWage ? "good" : "bad"}">
        <span class="meta-label">1년을 시급으로 환산하면</span>
        <p>당신은 1년간 <b>${Math.round(ownerHours).toLocaleString("ko-KR")}시간</b> 일했고, 세금까지 내고 <b>${formatMoney(settlement.netProfit)}</b>이 남았습니다.</p>
        <strong>시급 ${settlement.hourlyWon >= 0 ? `₩${settlement.hourlyWon.toLocaleString("ko-KR")}` : `−₩${Math.abs(settlement.hourlyWon).toLocaleString("ko-KR")}`}</strong>
        <small>${settlement.hourlyWon >= GAME_CONFIG.minimumWage
          ? `최저시급 ₩${GAME_CONFIG.minimumWage.toLocaleString("ko-KR")}을 넘겼습니다. 1년을 버텨 사업이 됐습니다.`
          : `최저시급은 ₩${GAME_CONFIG.minimumWage.toLocaleString("ko-KR")}입니다. 같은 시간을 알바로 썼다면 ${formatMoney((GAME_CONFIG.minimumWage * ownerHours) / 10000)}을 벌었습니다.`}</small>
      </div>

      <div class="report-grid">
        <section class="report-panel">
          <span class="meta-label">TAX BREAKDOWN</span>
          <h2>세금·보험의 게임 추정</h2>
          <div class="month-ledger">
            <div class="ledger-row"><span>부가세 매출세액 적립 (수입÷11)</span><b>${formatMoney(settlement.vatPaid)}</b></div>
            <div class="ledger-row"><span>4대보험 사업자부담</span><b>${formatMoney(settlement.insurancePaid)}</b></div>
            <div class="ledger-row"><span>${settlement.business.id === "corp" ? "법인세" : "종합소득세"} ${settlement.taxableBase > 0 ? `(과세표준 ${formatMoney(settlement.taxableBase)})` : "(적자 — 과세표준 없음)"}</span><b>${formatMoney(settlement.tax)}</b></div>
            <div class="ledger-row is-monthly"><span>합계<em>세금·보험</em></span><b>${formatMoney(settlement.vatPaid + settlement.insurancePaid + settlement.tax)}</b></div>
          </div>
          <div class="tax-compare">
            <span class="meta-label">만약 ${settlement.alternativeName}였다면</span>
            <b class="${settlement.alternativeTax < settlement.tax ? "is-good" : settlement.alternativeTax > settlement.tax ? "is-bad" : ""}">${formatMoney(settlement.alternativeTax)}</b>
            <p>${settlement.taxableBase <= 0
              ? "적자라서 어느 쪽이든 소득세·법인세는 0원입니다. 세금이 문제가 아니라 이익이 문제입니다."
              : settlement.alternativeTax < settlement.tax
                ? `같은 과세표준의 기본세율만 비교하면 ${formatMoney(settlement.tax - settlement.alternativeTax)} 낮습니다. 실제 절세 판단은 아닙니다.`
                : settlement.alternativeTax > settlement.tax
                  ? `같은 과세표준의 기본세율만 비교하면 ${formatMoney(settlement.alternativeTax - settlement.tax)} 높습니다. 실제 절세 판단은 아닙니다.`
                  : "이 구간에서는 두 유형의 세금이 같습니다."}</p>
          </div>
        </section>

        <section class="report-panel">
          <span class="meta-label">TWELVE MONTHS</span>
          <h2>계절이 만든 굴곡</h2>
          <div class="year-bars is-large">
            ${campaign.months.map((m) => {
              const peak = Math.max(...campaign.months.map((x) => Math.abs(x.profit)), 1);
              return `<div class="year-bar ${m.profit >= 0 ? "is-good" : "is-bad"}" title="${m.name} ${formatMoney(m.profit)}">
                <i style="height:${Math.max(4, clamp(Math.abs(m.profit) / peak) * 100)}%"></i><span>${m.monthNumber}</span>
              </div>`;
            }).join("")}
          </div>
          <div class="month-extremes">
            <div><span>가장 좋았던 달</span><b class="is-good">${best.name} ${formatMoney(best.profit)}</b></div>
            <div><span>가장 나빴던 달</span><b class="is-bad">${worst.name} ${formatMoney(worst.profit)}</b></div>
          </div>
        </section>
      </div>

      <div class="lesson-panel">
        <span class="meta-label">이 게임이 하려던 말</span>
        <p>커피 한 잔에 남는 돈은 생각보다 작고, 그 작은 돈에서 재료·인건비·월세·부가세·4대보험·카드수수료·소모품이 차례로 빠져나갑니다. 그리고 1년이 끝나면 ${settlement.business.id === "corp" ? "법인세" : "종합소득세"}가 한 번 더 옵니다. 카페를 여는 일은 커피를 잘 만드는 일이 아니라, 이 모든 것을 매달 감당하는 일입니다.</p>
      </div>
      <details class="report-panel"><summary>12개월 원장 · 자동 정산한 달과 당시 선택</summary><div class="notebook-table-wrap"><table class="comparison-table"><thead><tr><th>달</th><th>정산</th><th>영업이익</th><th>월말 현금</th><th>사장 시간</th><th>운영 조건·이벤트</th></tr></thead><tbody>${campaign.months.map((month) => `<tr><td>${month.name}</td><td>${month.autoAdvanced ? "자동" : "직접 결정"}</td><td>${formatMoney(month.profit)}</td><td>${formatMoney(month.cashAfter)}</td><td>${(month.ownerMinutes / 60).toFixed(1)}</td><td>${escapeHtml(month.plan ? `${month.plan.hours} / ${month.plan.staffing} / ${month.plan.owner}` : "기존 기록")}<br />${(month.events ?? []).map((event) => escapeHtml(`${event.title}: ${event.picked ?? "선택 없음"}`)).join(" · ")}</td></tr>`).join("")}</tbody></table></div><p>12월 월말 현금 ${formatMoney(campaign.months.at(-1).cashAfter)} − 연말 세금 ${formatMoney(settlement.tax)} = 세후 현금 ${formatMoney(campaign.cashAfterTax)}. 초기 보증금은 회수하지 않았습니다.</p></details>

      ${campaign.learning ? `<div class="platform-panel">
        <div class="platform-head"><span class="meta-label">${rule ? `리그 ${campaign.learning.rule} 점수` : "수업 점수"} · 최저임금 초과 이익</span><b>${formatMoney(leagueScore)}</b></div>
        <p>연 순이익 ${formatMoney(settlement.netProfit)} − 사장 ${Math.floor(ownerHours).toLocaleString("ko-KR")}시간 × 최저임금 ${GAME_CONFIG.minimumWage.toLocaleString("ko-KR")}원(${formatMoney((ownerHours * GAME_CONFIG.minimumWage) / 10000)})</p>
        ${rule ? `<div class="ending-axes">${leagueChecks.map((check) => `<div class="axis ${check.ok ? "is-hit" : ""}"><span>${check.label}</span><b>${check.ok ? "충족" : "미충족"}</b></div>`).join("")}</div>
        <p>${leagueChecks.every((check) => check.ok) ? "라운드 조건을 모두 지켰습니다. 순위에는 라운드 기간 안에 시작한 판만 듭니다" : "<b>조건을 지키지 못해 순위에서 빠지고 참고 기록이 됩니다</b>"}${campaign.startedAt ? `(이 판 시작 ${new Date(campaign.startedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })})` : ""}. 아래 버튼으로 결과 JSON을 저장해 제출하세요. 실제 카페 순위가 아니라 참가자끼리의 명예 순위입니다.</p>` : ""}
      </div>` : `<div class="platform-panel">
        <div class="platform-head"><span class="meta-label">${escapeHtml(platform.name)} 랭킹</span><b>${score.toLocaleString("ko-KR")} pt</b></div>
        <ol class="rank-list" id="rank-list"><li class="rank-empty">기록을 올리는 중…</li></ol>
      </div>`}
      <div class="platform-panel">
        <span class="meta-label">업적</span>
        <div class="badge-row" id="badge-row"></div>
      </div>

      <div class="report-actions">
        ${campaign.initialSettings ? `<button class="secondary-button" id="same-setup-retry" type="button">같은 개업 조건으로 재도전</button>` : ""}
        ${campaign.learning ? `<button class="secondary-button" id="post-quiz" type="button">${campaign.learning.post ? "사후 이해도 응답 완료 · 결과 저장" : "사후 이해도 3문항 · 결과 저장"}</button>` : ""}
        <button class="secondary-button" id="review-months" type="button"><span>12월 리포트 다시 보기</span><span aria-hidden="true">←</span></button>
        <button class="cta" id="restart-game" type="button"><span>${rule?.district ? "같은 리그 조건으로 새 카페" : "다른 상권으로 다시 시작"}</span><span aria-hidden="true">↻</span></button>
      </div>
    </section>`;

  sounds.good();
  mountExperiment();
  mountCoach();
  document.querySelector("#post-quiz")?.addEventListener("click", () => campaign.learning.post ? openLearning() : openQuiz("post", openLearning));
  document.querySelector("#same-setup-retry")?.addEventListener("click", () => {
    if (!window.confirm("현재 결산 대신 같은 개업 조건의 새 캠페인을 시작할까요? 필요하면 결과를 먼저 저장하세요.")) return;
    Object.assign(state, structuredClone(campaign.initialSettings));
    state.selectedActions = []; state.everFired = false; state.bakeryGearBought = false; state.pendingExperiment = null;
    startCampaign();
    // 예전 저장이라 빠진 준비 단계가 있으면 끝난 캠페인 위에 그리지 않고 위저드로 보낸다
    if (state.campaign === campaign) { state.simulation = null; state.campaign = null; setView("wizard"); return; }
    if (campaign.initialEventChoices) { state.campaign.eventChoices = structuredClone(campaign.initialEventChoices); setView("brief"); }
  });
  document.querySelector("#restart-game").addEventListener("click", () => {
    if (window.confirm("1년 기록을 지우고 새 카페를 시작할까요?")) resetGame();
  });
  document.querySelector("#review-months").addEventListener("click", () => setView("monthClose"));

  const boardId = `year-${sim.district.id}`;
  if (!campaign.completeLogged) { platform.logEvent("year_complete", { district: sim.district.id, grade, score, hourly: settlement.hourlyWon }); campaign.completeLogged = true; }
  if (!campaign.learning) platform.submitScore(boardId, {
    score,
    name: state.restaurantName,
    district: sim.district.shortName,
    grade,
    hourlyWon: settlement.hourlyWon,
    at: campaign.runId,
  })
    .then(() => platform.getLeaderboard(boardId))
    .then((rows) => {
      const list = document.querySelector("#rank-list");
      if (!list) return;
      list.innerHTML = rows.length
        ? rows.slice(0, 5).map((row) => `
            <li class="${row.name === state.restaurantName && row.score === score ? "is-me" : ""}">
              <b>${String(row.rank).padStart(2, "0")}</b><span>${escapeHtml(row.name ?? "사장")}</span>
              <em>${escapeHtml(row.district ?? "")}</em><strong>${Number(row.score).toLocaleString("ko-KR")}</strong>
            </li>`).join("")
        : '<li class="rank-empty">아직 기록이 없습니다.</li>';
    })
    .catch(() => {});

  evaluateAchievements({
    day: 12,
    maxDays: 12,
    final: { hourlyWon: settlement.hourlyWon, minimumWage: GAME_CONFIG.minimumWage },
  })
    .then(() => platform.getAchievements())
    .then((owned) => {
      const row = document.querySelector("#badge-row");
      if (!row) return;
      row.innerHTML = ACHIEVEMENTS.map((item) => `
        <span class="badge ${owned.includes(item.id) ? "is-owned" : ""}" title="${escapeHtml(item.description)}">${escapeHtml(item.name)}</span>`).join("");
    })
    .catch(() => {});
}

soundToggle.addEventListener("click", async () => {
  const enabled = await sounds.toggle();
  state.soundOn = enabled;
  soundToggle.textContent = enabled ? "SOUND ON" : "SOUND OFF";
  soundToggle.classList.toggle("active", enabled);
  if (enabled) sounds.good();
});

const sourceDialog = document.createElement("dialog");
sourceDialog.className = "help-dialog source-dialog";
sourceDialog.innerHTML = `<button class="icon-button source-close" type="button">닫기</button>${sourceMarkup()}`;
document.body.append(sourceDialog);
document.querySelector(".footer-strip")?.insertAdjacentHTML("beforeend", `<button class="text-button source-toggle" type="button">${DATA_VERSION} · 공공데이터 출처</button>`);
document.querySelector(".footer-strip")?.insertAdjacentHTML("beforeend", `<button class="text-button learning-open" type="button">익명 수업·교육 결과</button>`);

const learningDialog = document.createElement("dialog");
learningDialog.className = "help-dialog learning-dialog";
document.body.append(learningDialog);

function recordLearning() {
  const campaign = state.campaign;
  if (!campaign?.learning) return null;
  const complete = !!campaign.taxSettled && campaign.months.length === 12;
  const settlement = complete ? yearEndSettlement({ months: campaign.months, businessTypeId: campaign.businessTypeId, ownerHours: campaign.ownerMinutesTotal / 60 }) : null;
  let row;
  try { row = validateLearning({ schema: 1, version: DATA_VERSION, runId: campaign.runId, participantId: campaign.learning.participantId, classCode: campaign.learning.classCode, goal: campaign.learning.goal,
    district: state.simulation.district.id, format: state.simulation.format.id, startingCapital: 15000, months: campaign.months.length, completed: complete, updatedAt: Math.max(Date.now(), campaign.startedAt ?? 0),   // 기기 시계가 뒤로 가도 저장이 막히지 않게
    ownerHours: campaign.ownerMinutesTotal / 60, comparisons: new Set(campaign.comparedConditions ?? (campaign.experiments ?? []).map((result) => `${result.before.monthNumber}:${result.change.key}:${result.change.id}`)).size,
    sources: campaign.learning.sources, pre: campaign.learning.pre, post: campaign.learning.post,
    netProfit: settlement?.netProfit ?? null, hourlyWon: settlement?.hourlyWon ?? null, cash: complete ? campaign.cashAfterTax : null, decisions: campaign.decisionLog ?? [],
    startedAt: campaign.startedAt ?? null, rule: campaign.learning.rule ?? null });
  } catch { return null; } // 손상된 수업 기록이 게임 진행 저장까지 막지 않는다.
  platform.saveLearning(row);
  return row;
}

function openQuiz(stage, onDone) {
  learningDialog.innerHTML = `<button class="icon-button learning-close" type="button">닫기</button><h2>${stage === "pre" ? "플레이 전" : "플레이 후"} · 비용 이해도</h2><p>이해도는 정답 3문항, 자신감은 별도 응답입니다. 동일 문항 반복의 영향이 있을 수 있습니다. 외부 전송 없이 저장합니다.</p><form id="quiz-form">${QUESTIONS.map((question, i) => `<label>${i + 1}. ${question.text}<select name="q${i}" required><option value="">답변 선택</option>${question.options.map((text, index) => `<option value="${index}">${text}</option>`).join("")}</select></label>`).join("")}<label>창업 비용·노동 결정을 설명할 자신감<select name="confidence" required><option value="">선택</option>${["매우 낮음", "낮음", "보통", "높음", "매우 높음"].map((label, index) => `<option value="${index + 1}">${index + 1} · ${label}</option>`).join("")}</select></label><button class="primary-button" type="submit">응답 저장</button><p id="quiz-error" role="status"></p></form>`;
  learningDialog.querySelector("form").onsubmit = (event) => {
    event.preventDefault();
    try { const form = new FormData(event.target); if ([...QUESTIONS.map((_, i) => form.get(`q${i}`)), form.get("confidence")].some((value) => value == null || value === "")) throw new Error("모든 문항에 답변하세요"); const quiz = scoreQuiz(QUESTIONS.map((_, i) => Number(form.get(`q${i}`))), Number(form.get("confidence")));
      if (stage === "pre") state.learning.pre = quiz; else state.campaign.learning.post = quiz;
      learningDialog.close(); saveProgress(); onDone();
    } catch (error) { document.querySelector("#quiz-error").textContent = error.message; }
  };
  if (!learningDialog.open) learningDialog.showModal();
}

function openLearning() {
  const row = recordLearning();
  const suggested = state.learning?.classCode ?? new URLSearchParams(location.search).get("class") ?? "";
  const saved = platform.readSession();
  const previous = saved?.version === DATA_VERSION ? saved.state?.learning : null;
  // 리그 링크의 라운드 조건(?rule=R1). 알 수 없는 값은 버린다.
  const linkRule = leagueRule(new URLSearchParams(location.search).get("rule")?.toUpperCase()) ? new URLSearchParams(location.search).get("rule").toUpperCase() : null;
  const sameCode = (learning) => learning?.classCode === String(suggested).toUpperCase();
  // 참여 버튼과 같은 순서로 조건을 고른다: 링크 → 같은 코드의 현재·저장 기록
  const shownRule = linkRule ?? (sameCode(state.learning) ? state.learning.rule : sameCode(previous) ? previous.rule : null) ?? null;
  // 저장 기록의 조건이 링크와 다르면 이어 하지 않고 참여로 보낸다(같은 참가자 ID로 조건을 다시 건다)
  const canResume = !state.simulation && sameCode(previous) && (!linkRule || previous.rule === linkRule);
  learningDialog.innerHTML = `<button class="icon-button learning-close" type="button">닫기</button><h2>익명 수업·파일럿</h2>${shownRule ? `<p><strong>리그 ${shownRule} 조건: ${ruleSummary(leagueRule(shownRule))}.</strong> 시작 화면에서 이 조건이 고정됩니다. 라운드 기간 안에 시작해 조건을 지킨 12개월 완주 기록만 순위에 들고, 연습판·기간 밖 판은 참고 기록입니다.</p>` : ""}<p>이름·이메일·연락처는 수집하지 않습니다. 고유 난수 ID, 수업 코드, 결정·결과·이해도만 이 브라우저에 저장합니다. 자동 서버 전송은 없습니다. 파일을 강사에게 전달할 때만 내용을 공유합니다.</p>
    ${canResume ? `<p>이 수업의 저장 기록이 있습니다. 새 시도를 시작해도 같은 익명 참가자 ID를 사용합니다.</p><button class="primary-button" id="resume-learning" type="button">기존 수업 이어하기</button>` : ""}
    ${row ? `<p>${escapeHtml(row.classCode)}${row.rule ? ` · 리그 ${row.rule}` : ""} · ${row.completed ? "12개월 완주" : `${row.months}개월 진행`} · 비교 ${row.comparisons}조건 · 사전 ${row.pre?.score ?? "—"}/3 · 사후 ${row.post?.score ?? "—"}/3</p><button class="primary-button" id="export-learning" type="button">이 시도 JSON 저장</button><button class="secondary-button" id="export-learning-all" type="button">이 참가자의 시작·재도전 기록 모두 저장</button>${row.completed && !row.post ? `<button class="secondary-button" id="open-post-quiz" type="button">사후 이해도 응답</button>` : ""}<p>시작 직후 파일을 먼저 강사에게 전달해야 미완주를 포함한 완주율을 셀 수 있습니다. 완료 후 같은 runId의 최신 파일을 다시 전달하세요.</p>` : ""}
    <form id="join-class"><label>수업 코드 (영문·숫자·_- / 개인 정보 금지)<input name="code" maxlength="20" pattern="[A-Za-z0-9_\\-]{3,20}" value="${escapeHtml(suggested)}" required></label><label>공통 주제<select name="goal"><option value="profit">현금과 손익 구분</option><option value="hours">사장 노동시간 비교</option></select></label><label class="consent-label"><input name="consent" type="checkbox" required> 익명 기록의 로컬 저장과 직접 파일 전달을 이해했습니다.</label><button class="secondary-button" type="submit" ${state.simulation ? "disabled" : ""}>공통 자본 1억 5천만원으로 참여</button><p>${state.simulation ? "진행 중 수업 변경은 지원하지 않습니다. 첫 화면의 새 게임에서 참여하세요." : `수업 코드가 같으면 시작 난수도 같습니다. ${shownRule ? "리그 조건 밖의 상권·카페 종류·사장 근무는 잠기고, 대출과 운영 결정은 직접 선택합니다." : "이후 상권·업태·대출과 운영 결정은 직접 선택합니다."}`}</p><p id="join-error" role="status"></p></form><button class="text-button" id="leave-class" type="button">수업 나가기 (기존 기록은 보존)</button>`;
  learningDialog.querySelector('[name="goal"]').value = state.learning?.goal ?? (new URLSearchParams(location.search).get("goal") === "hours" ? "hours" : "profit");
  document.querySelector("#export-learning")?.addEventListener("click", () => downloadFile(`ois-${row.classCode}-${row.runId}.json`, JSON.stringify(row, null, 2), "application/json"));
  document.querySelector("#resume-learning")?.addEventListener("click", () => { learningDialog.close(); restoreProgress(); });
  document.querySelector("#export-learning-all")?.addEventListener("click", () => downloadFile(`ois-${row.classCode}-attempts.json`, JSON.stringify(platform.readLearning().filter((item) => item.participantId === row.participantId && item.classCode === row.classCode), null, 2), "application/json"));
  document.querySelector("#open-post-quiz")?.addEventListener("click", () => openQuiz("post", openLearning));
  document.querySelector("#leave-class").onclick = () => { if (state.simulation) { toast("진행 중 수업 변경은 할 수 없습니다."); return; } state.learning = null; learningDialog.close(); setView(state.view); };
  document.querySelector("#join-class").onsubmit = (event) => {
    event.preventDefault();
    if (state.simulation) return;
    try { const form = new FormData(event.target); if (!form.get("consent") || !["profit", "hours"].includes(form.get("goal"))) throw new Error("주제와 저장·파일 전달 안내를 확인하세요");
      const code = classCode(form.get("code"));
      const identity = state.learning?.classCode === code ? state.learning : previous?.classCode === code ? previous : null;
      const rule = linkRule ?? identity?.rule ?? null;
      state.learning = identity ? { ...identity, goal: form.get("goal"), rule } : { classCode: code, goal: form.get("goal"), rule, participantId: crypto.randomUUID(), pre: null, sources: [] }; state.capitalId = "standard";
      applyRuleLock();
      learningDialog.close(); if (state.view === "landing") document.querySelector("#start-game").click(); else setView(state.view); toast("익명 수업 · 공통 자본으로 개업 준비를 시작합니다.");
    } catch(error) { document.querySelector("#join-error").textContent = error.message; }
  };
  if (!learningDialog.open) learningDialog.showModal();
}

function recordSource(id) {
  const learning = state.campaign?.learning ?? state.learning;
  if (learning && !learning.sources.includes(id)) { learning.sources.push(id); saveProgress(); }
}
document.addEventListener("click", (event) => {
  if (event.target.closest(".learning-open")) openLearning();
  if (event.target.closest(".learning-close") || event.target === learningDialog) learningDialog.close();
  if (event.target.closest(".source-toggle")) { sourceDialog.showModal(); platform.logEvent("source_view", { version: DATA_VERSION }); recordSource("dictionary"); }
  if (event.target.closest("[data-source-id]")) recordSource(event.target.closest("[data-source-id]").dataset.sourceId);
  if (event.target.closest(".source-close") || event.target === sourceDialog) sourceDialog.close();
});
helpToggle.addEventListener("click", () => helpDialog.showModal());
helpClose.addEventListener("click", () => helpDialog.close());
helpDialog.addEventListener("click", (event) => { if (event.target === helpDialog) helpDialog.close(); });
brandHome.addEventListener("click", () => {
  if (state.view === "landing") return;
  const hasProgress = state.simulation || state.districtId;
  if (!hasProgress || window.confirm("현재 진행을 끝내고 첫 화면으로 돌아갈까요?")) resetGame();
});
// 1·2·3 = 키친·홀·입구, 0 = 자동. 버튼과 같은 동작을 그대로 누른다. (스페이스 = 쉬기/복귀는 별도 핸들러)
window.addEventListener("keydown", (event) => {
  if (state.view !== "operations" || !state.simulation || state.simulation.activeDilemma || document.querySelector("dialog[open], .tutorial-layer")) return;
  if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]")) return;
  const station = OWNER_STATIONS.find((item) => item.key === event.key);
  const button = station ? screen.querySelector(`[data-station="${station.id}"]`) : event.key === "0" ? screen.querySelector("#station-auto") : null;
  if (!button) return;
  event.preventDefault();
  button.click();
});

// 플랫폼(로컬 또는 Hive) 세션을 연다. 실패해도 게임 진행에는 영향이 없다.
platform.signIn()
  .then((player) => {
    state.player = player;
    platform.logEvent("game_boot", { provider: platform.name });
  })
  .catch(() => { /* 오프라인·시크릿 모드에서도 그대로 플레이 */ });

render();
if (new URLSearchParams(location.search).has("class") && !state.learning) openLearning();

// URL 파라미터로 특정 상태까지 자동 진행한다.
// 헤드리스 캡처와 데모 영상 촬영에 쓰고, 일반 플레이에는 영향이 없다.
(function autoplayFromUrl() {
  const preset = new URLSearchParams(location.search).get("autoplay");
  if (!preset) return;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const pick = (selector, text) => {
    const el = [...document.querySelectorAll(selector)].find((item) => item.textContent.includes(text));
    el?.click();
    return !!el;
  };
  (async () => {
    try {
      localStorage.setItem("ois-cafe/tutorial-done-v5", "1");
    } catch { /* 저장 불가 환경에서도 진행 */ }
    document.querySelector("#start-game")?.click(); await wait(80);
    document.querySelector("#wizard-next")?.click(); await wait(60);
    pick("[data-district]", "성수"); await wait(60);
    document.querySelector("#wizard-next")?.click(); await wait(60);
    pick("[data-format]", "스페셜티"); await wait(60);
    document.querySelector("#wizard-next")?.click(); await wait(60);
    if (preset === "brief") return;
    // 발표용: 벚꽃 성수기 피크로 바로 점프해 코어 루프만 보여준다
    if (preset === "blossom") {
      state.campaign.month = 4;
      rollMonthEvents();
      state.simulation.reputation = 84;
      state.simulation.awareness = 78;
      setView("brief");
      return;
    }
    document.querySelector("#start-service")?.click(); await wait(160);
    const sim = state.simulation;
    for (let i = 0; i < 900 && sim.gameMinute < 12 * 60 + 40; i += 1) {
      if (sim.activeDilemma) break;
      window.__oisDebug.advance(0.5);
    }
    window.__oisDebug.redraw();
  })();
})();

// 개발·QA용 훅: rAF가 제한된 환경(헤드리스 캡처 등)에서 수동으로 시간을 진행한다.
window.__oisDebug = {
  state,
  advance(effectiveSeconds = 1) {
    const sim = state.simulation;
    if (!sim) return null;
    if (sim.speed <= 0 && !sim.activeDilemma && !sim.finished) sim.setSpeed(1);
    const snapshot = sim.update(effectiveSeconds / Math.max(1, sim.speed));
    if (state.view === "operations") {
      gameScene?.draw(snapshot, 0.016);
      consumeVisualEvents(sim);
      updateOperationsHud(snapshot);
    }
    return snapshot.clock;
  },
  redraw(deltaSeconds = 0.016) {
    const sim = state.simulation;
    if (!sim || state.view !== "operations") return;
    gameScene?.draw(sim.snapshot(), deltaSeconds);
    updateOperationsHud(sim.snapshot());
  },
};
