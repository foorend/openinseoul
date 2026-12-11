// 간판 불 지키기의 화면. 아래 탭 셋을 그린다: OPEN IN SEOUL(살아남은 비율과 레벨), N분의 1(가게 한 곳의 한살이), 창업 계산기.
// 규칙은 levels.js(레벨)·game.js(골목·버티기)·life.js(인허가 기록과 한살이)·lessons.js(AI 수업), 가게 계산은 ../survive/engine.js, 계산기는 calc/에 있고 여기서는 그리기와 입력만 한다.
import { CATS, CRISES, MONTHS, context, run, evaluate } from '../survive/engine.js';
import { spots, opening, litCount, describe, verdict, fixes, newGame, attack, fix, dead, over, withstood, machine, STORES, FIXES } from './game.js';
import { LEVELS, DEMO, demoDesign, FREE, PRO_PRICE, CALC_DEMO, stars, canPlay, won, pct } from './levels.js';
import { mountShop } from './shop.js';
import { logoSVG } from './logo.js';
import { N, TRIES, SEOUL, WHERE, NOW, num, share, slice, store, story, scenes, shareText, drawCard } from './life.js';
import { STEPS, WHY, WHY_SOURCE, pages, seat, grade, fact, shock, fill, events } from './run.js';
import { PERMITS } from './permits.js';
import { LESSONS, MAIL, STUDY, INSTA, NEWS, YOUTUBE, IN_GAME, CLASS } from './lessons.js';

const $ = id => document.getElementById(id);
const DISTRICT = { seongsu: '성수', sinchon: '신촌', gangnam: '역삼', euljiro: '을지로', gangdong: '명일' };
const SIGN = { coffee: '#ffe45c', bakery: '#ffffff', restaurant: '#ff9a4d' }, NIGHT = '#141414', OFF = '#2b2b29'; // 켜진 불은 노랑·흰색·주황, 꺼진 불은 먹색
const HINT = ['자리가 많으면 더 앉히고, 집기 값이 들며 좁아지면 일이 느려집니다', '한 번에 받는 주문이 늘고 집기 값이 듭니다', '바쁜 시간에 더 많이 받고 인건비가 듭니다', '비싸면 손님이 줄고 한 건에 남는 돈이 늡니다',
  '좋은 재료는 손님을 끌고 재료비가 듭니다', '길게 열면 더 팔고 인건비와 공과금이 듭니다', '좋은 마감은 손님을 끌고 개업 비용이 듭니다', '손님이 늘고 매달 돈이 나갑니다'];
const BC = 25, BR = 20, SLOTS = BC * BR; // 건물 자리 500곳. 잘 버틴 순서가 한데 몰리지 않게 가게를 섞어 놓는다
const SLOT = Array.from({ length: SLOTS }, (_, i) => i), AT = [];
for (let i = SLOTS - 1, seed = 7; i > 0; i--) { seed = seed * 16807 % 2147483647; const j = seed % (i + 1); [SLOT[i], SLOT[j]] = [SLOT[j], SLOT[i]]; } // 늘 같은 순서로 섞는다
SLOT.forEach((s, i) => { AT[s] = i; });
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mix = (a, b, t) => '#' + [1, 3, 5].map(k => Math.round(parseInt(a.slice(k, k + 2), 16) * (1 - t) + parseInt(b.slice(k, k + 2), 16) * t).toString(16).padStart(2, '0')).join('');
// 간판 색은 업종마다 다르다. 켜진 불은 세 가지 밝기로 조금씩 달리해 골목처럼 보이게 한다.
const TONE = Object.fromEntries(Object.entries(SIGN).map(([k, c]) => [k, { on: [c, mix(c, '#ffffff', 0.25), mix(c, NIGHT, 0.18)], weak: mix(c, OFF, 0.64) }]));
const ticker = text => { $('ticker').textContent = text; }, say = text => { $('status').textContent = text; };
const stat = (...rows) => rows.forEach(([k, v], i) => { $('k' + (i + 1)).textContent = k; $('v' + (i + 1)).textContent = v; });
const toTop = () => scrollTo(0, 0); // 바로 올린다: 화면을 바꾸면서 부드럽게 올리면 아이폰에서 중간에 멈춘다
const eul = n => '2459'.includes(n % 10) ? '를' : '을'; // 숫자 뒤 조사: 이·사·오·구로 끝나면 '를'
const starText = n => '★'.repeat(n) + '☆'.repeat(3 - n);
const starHTML = n => `<span class="stars" role="img" aria-label="별 ${n}개">${'<i>★</i>'.repeat(n)}${'☆'.repeat(3 - n)}</span>`;
const shopNums = r => [['월평균 손익', won(r.monthlyNet)], r.status === 'dead' ? ['불이 꺼지는 때', `${r.bankruptAt}개월차`] : [`${MONTHS}개월 뒤 현금`, won(r.cash)], ['놓친 손님', pct(r.lostRate)], ['바쁜 시간 줄', r.peakWait >= 15 ? '15분 이상' : `약 ${Math.max(1, Math.round(r.peakWait))}분`]];

const night = $('night'), pen = night.getContext('2d'), shop = mountShop($('shop')), all = spots();
let mode = 'home', town = null, sel = 0, month = 0, glow = 0, timer = 0, geo = null, hover = -1, deaths = [], g = null, shown = [];
let no = 0, lv = null, pick = [], touched = -1, judged = '', res = null, tries = 0, b = null; // no: 하고 있는 레벨(0이면 자유 플레이), b: 위기 대비의 가게

// ── 저장: 별, 마친 AI 수업, 고른 인테리어만 이 기기에 둔다. 서버로 보내지 않는다.
const KEY = 'ois-play-2'; // 2: 레벨 순서를 바꿔서(2026-12-11) 예전 별 기록은 이어 쓰지 않는다
const save = (() => { let s = {}; try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* 저장이 막힌 브라우저 */ } return { stars: LEVELS.map((_, i) => Math.min(3, s.stars?.[i] | 0)), ai: LESSONS.map((_, i) => s.ai?.[i] ? 1 : 0), skin: Number.isInteger(s.skin) ? s.skin : -1, pro: s.pro ? 1 : 0 }; })(); // skin: 프로 인테리어(SKINS의 자리, −1이면 고른 마감대로), pro: 웹에서 비밀번호로 PRO를 열었는가
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* 이번 접속 동안만 기억한다 */ } };
const dots = () => { $('dots').innerHTML = LEVELS.map((_, i) => `<i class="${save.stars[i] ? 'on' : ''}${i === no - 1 ? ' now' : ''}"></i>`).join(''); };
const record = st => { if (st > save.stars[no - 1]) { save.stars[no - 1] = st; keep(); dots(); } };

// ── 프로 모드: 앱에서는 스토어 구매가 연다(app/App.swift가 setPro를 부른다). 웹에서는 비밀번호를 넣으면 열리고 이 브라우저에 남는다(알렉스 2026-12-12). 내 컴퓨터에서 검토할 때는 주소에 ?pro를 붙여도 열린다.
// ponytail: 비밀번호는 해시만 두지만 브라우저에서 견주는 것이라 가벼운 잠금이다. PRO 내용도 JS에 들어 있다. 진짜로 막으려면 서버가 있어야 한다.
const PW = '00d79f5dce0c055b3c7ee95704abcbb2bd5ffcd7a840e14cf5c2640ff3ba75e2'; // SHA-256
const noCalc = 'nocalc' in document.body.dataset; // 공개 웹 묶음에는 계산기 파일이 없다(app/bundle.mjs가 표시한다). PRO를 열어도 계산기는 예시 화면이다
const PRO_LV = FREE < LEVELS.length ? `레벨 ${FREE + 1}~${LEVELS.length}, ` : '';
const native = window.webkit?.messageHandlers?.pro;
const review = !native && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('pro');
let bought = !native && !!save.pro, price = PRO_PRICE.toLocaleString() + '원';
const isPro = () => review || bought, calcPro = () => isPro() && !noCalc;
const setPro = (on, text) => { const was = isPro(); bought = !!on; if (text) price = text; paintGate(); paintCalc(); paintSkins(); if (mode === 'run') paintRun(false); const opened = isPro() && !was && $('gate').open; if (opened) $('gate').close(); if (mode === 'home') home(opened ? `PRO가 열렸습니다. ${PRO_LV}${noCalc ? '' : '내 창업 계산기, '}인테리어 ${SKINS.length}가지, 자유 플레이를 쓸 수 있습니다.` : ''); }; // opened: 구매 창에서 방금 연 경우(앱을 켤 때 알려 오는 상태에는 알림을 띄우지 않는다)
if (native) window.setPro = setPro;
window.proNote = text => { $('gate-note').textContent = text; };

// ── 밤 골목: 건물 500채 × 창 20개. 창 하나가 '그 가게가 그 위기를 겪은 36개월'이다.
function fitNight() {
  const host = $('night-wrap'), dpr = devicePixelRatio || 1, width = Math.floor(host.clientWidth * dpr); if (!width) return;
  const wc = host.clientWidth < 520 ? 4 : 5, wr = 20 / wc; // 좁은 화면에서는 건물을 세로로 세운다
  const cell = Math.max(2, Math.floor((width - (BC + 1) * 2) / (BC * wc))), bg = Math.max(2, Math.min(Math.round(dpr * 2) + 2, Math.floor((width - BC * wc * cell) / (BC + 1)))); // 창을 되도록 크게, 남는 폭은 건물 사이에
  geo = { wc, bg, cell, gap: Math.max(1, Math.round(cell * 0.17)), bw: wc * cell + bg, bh: wr * cell + bg, edge: Math.round(dpr * 2) };
  night.width = BC * geo.bw + bg; night.height = BR * geo.bh + bg;
  night.style.width = night.width / dpr + 'px'; night.style.height = night.height / dpr + 'px';
}
function drawNight() {
  if (!geo) return;
  const { wc, bg, cell, gap, bw, bh, edge } = geo, size = cell - gap, settled = mode === 'alley';
  pen.fillStyle = NIGHT; pen.fillRect(0, 0, night.width, night.height);
  for (let slot = 0; slot < SLOTS; slot++) {
    const col = slot % BC, row = (slot - col) / BC, s = town?.stores[AT[slot]];
    if (town && !s) continue; // 이 돈으로 열지 못한 자리는 빈 터로 둔다
    const on = s && (col + row) / (BC + BR - 2) <= glow, tone = s && TONE[s.ctx.cat]; // 불은 왼쪽 위부터 차례로 켜진다
    for (let j = 0; j < 20; j++) {
      const r = on && s.cells[j];
      pen.fillStyle = !r || r.bankruptAt && r.bankruptAt <= month ? OFF : settled && r.status === 'weak' ? tone.weak : tone.on[(slot * 7 + j * 3) % 3];
      pen.fillRect(bg + col * bw + (j % wc) * cell, bg + row * bh + (j / wc | 0) * cell, size, size);
    }
  }
  const frame = (i, color) => { // 건물 둘레 테두리
    if (!settled || !town.stores[i]) return;
    const slot = SLOT[i], w = wc * cell - gap + 2 * edge + 2, h = bh - bg - gap + 2 * edge + 2, x = bg + (slot % BC) * bw - edge - 1, y = bg + (slot / BC | 0) * bh - edge - 1;
    pen.fillStyle = color; pen.fillRect(x, y, w, edge); pen.fillRect(x, y + h - edge, w, edge); pen.fillRect(x, y, edge, h); pen.fillRect(x + w - edge, y, edge, h);
  };
  frame(hover, '#ffffff88'); frame(sel, '#ffffff');
}
function storeAt(e) {
  const box = night.getBoundingClientRect(), k = night.width / box.width, col = Math.floor(((e.clientX - box.left) * k - geo.bg / 2) / geo.bw), row = Math.floor(((e.clientY - box.top) * k - geo.bg / 2) / geo.bh);
  const i = col >= 0 && col < BC && row >= 0 && row < BR ? AT[row * BC + col] : -1;
  return mode === 'alley' && town.stores[i] ? i : -1;
}
function choose(i) { sel = i; drawNight(); renderStore(); }
night.onpointermove = e => { const i = storeAt(e); if (i !== hover) { hover = i; night.style.cursor = i < 0 ? '' : 'pointer'; drawNight(); } };
night.onpointerleave = () => { if (hover >= 0) { hover = -1; drawNight(); } };
night.onclick = e => { const i = storeAt(e); if (i >= 0) choose(i); };
night.onkeydown = e => {
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -BC, ArrowDown: BC }[e.key]; if (!by || mode !== 'alley') return;
  e.preventDefault();
  for (let s = SLOT[sel] + by; s >= 0 && s < SLOTS; s += by) if (town.stores[AT[s]]) return choose(AT[s]);
};

// ── 화면 상태: home(첫 화면) → level(고르는 레벨), brace(위기 대비), idle → opening → lapse → alley(후보지 비교와 자유 플레이), duel(간판 불 지키기와 자유 플레이)
function setMode(m) {
  mode = document.body.dataset.mode = m;
  const duel = m === 'duel', paged = m === 'run', inside = duel || m === 'brace', lvl = m === 'level', nightly = !inside && !lvl && !paged && m !== 'home';
  document.body.toggleAttribute('data-compact', inside || lvl || paged);
  $('home').hidden = m !== 'home'; $('run').hidden = !paged; $('grid').hidden = m === 'home' || paged; $('go-home').hidden = m === 'home'; $('go-home').textContent = paged ? '← 처음으로' : '← 레벨 목록';
  $('night-wrap').hidden = $('legend').hidden = !nightly;
  $('shop-wrap').hidden = !inside; $('board-wrap').hidden = $('closed').hidden = $('viewbar').hidden = true; room3d?.pauseRoom();
  $('book').hidden = $('fixes').hidden = !inside; $('knobs').hidden = !lvl; $('book').className = 'ticket';
  $('brief').hidden = !no || m === 'home';
  $('setup').hidden = m !== 'idle';
  $('alley').hidden = !(m === 'lapse' || m === 'alley');
  $('facts').hidden = $('store').hidden = m !== 'alley';
  $('screen-title').textContent = lvl ? lv.title : inside ? '가게 안' : '밤 골목';
  if (no && m !== 'home') {
    $('brief-name').textContent = `레벨 ${no} ${lv.name}`; $('brief-text').textContent = lv.mission; dots();
    $('brief-goal').textContent = '별 기준: ' + (lv.goal || '좋은 선택이면 ★, 더 좋은 선택일수록 별이 늘고 가장 좋은 선택이 ★★★');
    $('where').textContent = `레벨 ${no}: ${lv.title}`;
  }
  if (!nightly) return;
  document.body.dataset.lamp = 'on';
  const st = no && m === 'alley' ? lv.rate(town.lit) : 0;
  $('screen-meta').textContent = town ? `${town.spot.name}, 간판 ${town.total.toLocaleString()}개` : `가게 ${STORES}곳 × 위기 ${CRISES.length}개`;
  $('primary').textContent = { idle: `가게 ${STORES}곳 열기`, opening: '가게를 여는 중', lapse: '건너뛰기', alley: !no ? '이 가게로 버티기' : st ? '다음 단계로' : '다른 동네 열기' }[m];
  $('primary').disabled = m === 'opening'; $('primary').className = m === 'lapse' || no && m === 'alley' && !st ? 'primary quiet' : 'primary';
  $('capital-field').hidden = !!no; $('change').textContent = no ? '다른 동네 열기' : '동네·돈 바꾸기';
  $('capital-note').textContent = (no ? `가진 돈은 어느 동네든 ${won(lv.capital * 1e4)}입니다. ` : '') + '대출은 가진 돈만큼까지 받는다고 가정합니다.';
  fitNight(); drawNight();
}

// ── 레벨 목록: 레벨 열 개와 AI 수업. 마친 레벨의 이름에 형광펜이 칠해진다(간판 불).
function home(note = '') {
  const came = mode !== 'home'; // 다른 화면에서 왔을 때만 스크롤을 옮긴다(구매 뒤에 다시 그릴 때는 보던 자리 그대로)
  clearTimeout(timer); no = 0; lv = town = g = b = null; setMode('home'); document.body.dataset.lamp = 'on';
  const got = save.stars, sum = got.reduce((a, x) => a + x, 0), done = got.filter(Boolean).length, at = got.findIndex(x => !x) + 1, pro = isPro(); // at: 다음에 할 레벨(0이면 모두 마침)
  $('where').textContent = `서울 외식업 인허가 기록 · ${PERMITS.asOf} 기준`; paintOdds();
  stat(['모은 별', `${sum} / ${LEVELS.length * 3}`], ['마친 레벨', `${done} / ${LEVELS.length}`], ['PRO', pro ? '열림' : '잠김']);
  const row = (attr, state, no, name, text, stars, go) => `<li><button type="button" class="signboard" ${attr} data-state="${state}"><small>${no}</small><b>${name}</b><em>${text}</em>${stars}<span class="go">${go}</span></button></li>`;
  const sign = (L, i) => {
    const n = i + 1, lock = n > FREE && !pro, open = n === at && !lock, state = got[i] ? 'lit' : open ? 'next' : 'off';
    return row(`data-n="${n}"`, state, String(n).padStart(2, '0'), L.name, got[i] || open || lock ? L.title : `${L.title} · 레벨 ${n - 1}${eul(n - 1)} 마치면 열림`, starHTML(got[i]), got[i] ? '다시 하기' : open ? (done ? '이어서' : '시작') : lock ? 'PRO' : '');
  };
  $('signs-free').innerHTML = LEVELS.slice(0, FREE).map(sign).join(''); $('signs-pro').innerHTML = LEVELS.slice(FREE).map((L, i) => sign(L, i + FREE)).join('');
  // AI 수업: 처음 몇 개만 게임에서 보여 주고, 나머지는 강의에서 직접 시연한다(문의로 이어진다)
  $('lessons').innerHTML = LESSONS.map((L, i) => i < IN_GAME
    ? row(`data-lesson="${i}"`, save.ai[i] ? 'lit' : 'open', i + 1, L.name, L.kitchen, '<span class="stars"></span>', save.ai[i] ? '다시 보기' : '보기')
    : row(`data-lesson="${i}"`, 'off', i + 1, L.name, L.kitchen, '<span class="stars"></span>', '강의에서 시연')).join('');
  $('ask').innerHTML = PROMO; links($('ask'));
  $('free-title').innerHTML = `레벨 1~${FREE} <small>무료</small>`; // 레벨이 전부 무료면 아래 PRO 줄은 숨는다 $('pro-title').textContent = `레벨 ${FREE + 1}~${LEVELS.length}`;
  $('pro-row').hidden = FREE >= LEVELS.length; $('pro-tag').textContent = pro ? '열림' : native ? `한 번 결제 ${price}` : '비밀번호로 열림';
  $('calc-row').querySelector('.go').textContent = calcPro() ? '열기' : '예시 보기';
  $('free-play').dataset.state = got.at(-1) && pro ? 'lit' : 'off'; $('free-note').textContent = !pro ? 'PRO에서 열림' : got.at(-1) ? '동네, 가진 돈, 가게를 직접 골라 버티기' : `레벨 ${LEVELS.length}${eul(LEVELS.length)} 마치면 열림`;
  $('home-meta').textContent = `간판 ${LEVELS.length}개 가운데 ${done}개에 불이 켜짐`;
  $('home-ticker').textContent = note || (at ? `다음은 레벨 ${at} ${LEVELS[at - 1].name}: ${LEVELS[at - 1].title}` : `간판 열 개에 모두 불이 켜졌습니다. 별을 더 모아 보세요.${pro ? ' 자유 플레이도 열렸습니다.' : ''}`);
  if (came) { toTop(); document.querySelector('.signboard[data-state=next], #free-play[data-state=lit]')?.scrollIntoView({ block: 'nearest' }); } // 다음에 할 간판(다 마쳤으면 자유 플레이)이 보이게
}
function enter(n) {
  if (n > FREE && !isPro()) return gate();
  if (!canPlay(save.stars, n, true)) return home(`레벨 ${n - 1}${eul(n - 1)} 먼저 마쳐야 합니다.`);
  clearTimeout(timer); no = n; lv = LEVELS[n - 1]; town = g = b = null; say(''); toTop();
  if (lv.kind === 'alley') return idle();
  if (lv.kind === 'duel') return startDuel(lv.shop());
  if (lv.kind === 'fix') { const s = lv.shop(); b = { ...s, left: lv.steps, prev: null }; setMode('brace'); ticker('창 하나가 위기 하나입니다. 한 번에 한 칸씩 고치고 켜진 창이 어떻게 바뀌는지 보세요.'); return renderBrace(); }
  pick = structuredClone(lv.start); touched = -1; judged = ''; res = null; tries = 0;
  setMode('level'); renderLevel();
}

// ── 고르는 레벨: 직접 정하고, 3D 가게가 바뀌는 것을 보고, 좋은 선택인지와 그 이유를 듣는다. 숫자는 접어 둔다.
const VERDICT = ['아쉬운 선택입니다', '좋은 선택입니다', '좋은 선택입니다', '가장 좋은 선택입니다'];
function renderLevel() {
  const cur = lv.play(pick), full = lv.knobs.every((k, i) => !k.pick || pick[i].length === k.pick), fresh = JSON.stringify(pick) === judged;
  const view = cur.shops?.[touched] || cur.shop || DEMO, down = fresh && !!cur.shop && view.r.status === 'dead'; // 가게가 둘인 레벨은 방금 고른 칸의 가게를, 가게 그림이 없는 레벨은 같은 가게에 손님 수만 달리 보여 준다
  document.body.dataset.lamp = down ? 'off' : 'on';
  $('screen-meta').textContent = lv.stage;
  stat(['레벨', `${no} / ${LEVELS.length}`], ['받은 별', starText(save.stars[no - 1])], ['결과 본 횟수', `${tries}번`]);
  $('shop-wrap').hidden = false; $('board-wrap').hidden = !lv.board; $('closed').hidden = !down;
  paintShop(view.ctx, view.d, fresh || !cur.shop ? view.r : { ...view.r, status: 'alive' }, cur.crowd, view.name);
  if (lv.board) $('board').innerHTML = lv.board(pick).map(([k, v], i) => `<li${i ? '' : ' class="title"'}><span>${k}</span><b>${v}</b></li>`).join('');
  ticker(fresh ? `${VERDICT[res.st]}. ${cur.head}` : '고를 때마다 가게가 바뀝니다. 좋은 선택인지는 결과를 볼 때 알려 드립니다.');
  // 고르는 자리
  $('knobs-title').textContent = '직접 정하기'; $('knobs-note').textContent = '몇 번이든 다시 고를 수 있습니다';
  $('knob-list').innerHTML = (lv.guide ? `<div class="guide"><h3>${lv.guide.title}</h3><ul>${lv.guide.items.map(t => `<li>${t}</li>`).join('')}</ul></div>` : '') + lv.knobs.map((k, i) => `<div class="knob" role="group" aria-label="${k.label}"><h3>${k.label}${k.pick ? `<small>${k.pick}가지 고르기 (${pick[i].length}/${k.pick})</small>` : ''}</h3>${k.hint ? `<p class="note">${k.hint}</p>` : ''}<div class="opts">`
      + k.options.map((o, j) => `<button type="button" data-k="${i}" data-o="${j}" aria-pressed="${k.pick ? pick[i].includes(j) : pick[i] === j}"><b>${o.name}</b>${o.note ? `<small>${o.note}</small>` : ''}</button>`).join('') + '</div></div>').join('')
      + `<p class="note source">${lv.source}</p>`;
  // 장부: 마지막으로 본 결과. 선택을 바꾸면 '지난 결과'로 흐려진다. 좋은지 아닌지와 이유가 먼저, 숫자는 접어 둔다.
  $('book').hidden = !res; $('book').className = fresh ? 'ticket' : 'ticket stale'; $('leave').hidden = true;
  if (res) paintBook({ title: `${fresh ? '결과' : '지난 결과'} (${tries}번째)`, st: res.st, got: res.st === 3 ? '더 좋은 선택이 없습니다.' : res.st ? '더 좋은 선택이 남아 있습니다.' : '선택을 바꿔 다시 해 보세요.',
    head: VERDICT[res.st], why: `${res.head}. ${res.why}`.replace(/\.\. /, '. '), line: res.line, prev: res.prev, nums: res.nums, rows: res.rows, learn: lv.learn, fold: true });
  const bt = $('primary'); bt.className = 'primary';
  bt.disabled = !full || fresh && !res.st;
  bt.textContent = !full ? `${lv.knobs.find(k => k.pick).pick}가지를 골라 주세요` : !fresh ? '결과 보기' : res.st ? '다음 단계로' : '선택을 바꿔 다시 해 보세요';
}
function levelStep() {
  if (JSON.stringify(pick) === judged) return levelUp(res.st, res.head);
  const r = lv.play(pick), st = stars(lv, pick, r);
  tries++; judged = JSON.stringify(pick); res = { ...r, st, prev: res?.line }; record(st);
  say(st ? `${VERDICT[st]}. ${st === 3 ? '' : '선택을 바꿔 더 좋은 선택을 찾아볼 수 있습니다.'}` : `${VERDICT[0]}. ${r.why}`);
  renderLevel(); if (innerWidth <= 650) $('book').scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
}
$('knob-list').onclick = e => {
  const bt = e.target.closest('button'); if (!bt || bt.disabled) return;
  const i = touched = +bt.dataset.k, j = +bt.dataset.o, k = lv.knobs[i];
  if (!k.pick) pick[i] = j;
  else if (pick[i].includes(j)) pick[i] = pick[i].filter(x => x !== j);
  else if (pick[i].length < k.pick) pick[i] = [...pick[i], j].sort((x, y) => x - y);
  else return say(`${k.pick}가지까지 고를 수 있습니다. 하나를 먼저 빼 주세요.`);
  say(''); renderLevel(); $('knob-list').querySelector(`[data-k="${i}"][data-o="${j}"]`).focus(); // 다시 그린 뒤에도 같은 자리에서 이어 누를 수 있게
};

// 장부 한 장: 레벨 결과, 위기 대비, 버티기가 같이 쓴다
let book = null, showNums = false;
$('more').ontoggle = () => { if (!book?.fold || $('more').open === showNums) return; showNums = $('more').open; if (showNums && book.line) drawCurve(book.line, book.prev); };
function paintBook(o) {
  $('book-title').textContent = o.title; $('verdict').textContent = o.head; $('cause').textContent = o.why || '';
  $('got').hidden = o.st === undefined; $('got').innerHTML = o.st === undefined ? '' : `${starHTML(o.st)}<span>${o.got}</span>`;
  book = o; $('more').open = !o.fold || showNums; $('more').classList.toggle('plain', !o.fold); // 고르는 레벨에서는 숫자를 접어 둔다
  $('curve').hidden = !o.line; if (o.line) drawCurve(o.line, o.prev);
  $('wins').hidden = !o.wins; $('wins').innerHTML = o.wins || '';
  $('nums').innerHTML = o.nums.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('rows').innerHTML = (o.rows || []).map(t => `<li>${t}</li>`).join('');
  $('chips-title').hidden = $('chips').hidden = o.chips === undefined; $('chips-title').textContent = o.chipsTitle || ''; $('chips').innerHTML = o.chips || '';
  $('learn').hidden = !o.learn; $('learn').textContent = o.learn || '';
}
function paintFixes(list, locked, pips) {
  shown = list; $('pips').innerHTML = pips;
  $('fix-grid').innerHTML = shown.map(f => `<div class="fix"><b>${f.label}</b><small>${HINT[f.i]}</small><div class="steps">${f.to.map((o, k) => o
    ? `<button type="button" data-dim="${f.i}" data-to="${k}" aria-label="${f.label}: ${f.now}에서 ${o.name}(으)로"${locked || !o.ok ? ' disabled' : ''}>${o.name}${o.ok ? '' : `<small>${o.why}</small>`}</button>` : '<span></span>').join(`<em>${f.now}</em>`)}</div></div>`).join('');
}

// ── 위기 대비: 가게 한 곳을 세 번까지 고쳐, 따로 만나는 위기 20개의 창을 켠다
function renderBrace() {
  const r = b.r = run(b.ctx, b.d), cells = evaluate(b.ctx, b.d).cells, n = b.n = cells.filter(c => c.status !== 'dead').length, st = lv.rate(n), d = describe(b.ctx, b.d), tone = TONE[b.ctx.cat], down = r.status === 'dead';
  record(st); document.body.dataset.lamp = down ? 'off' : 'on';
  paintShop(b.ctx, b.d, r); $('closed').hidden = !down;
  $('screen-meta').textContent = down ? `위기가 없어도 ${r.bankruptAt}개월차에 문을 닫음` : `가장 바쁜 시간: 한 시간에 주문 ${Math.round(r.peak.come)}건, 처리 ${Math.round(r.peak.can)}건`;
  stat(['켜진 창', `${n} / ${CRISES.length}`], ['고칠 기회', `${b.left}번`], ['받은 별', starText(save.stars[no - 1])]);
  $('leave').hidden = false; $('leave').textContent = '처음 가게로';
  paintBook({ title: `${d.title}, ${d.seats}석`, st, got: st === 3 ? '창을 모두 켰습니다.' : st ? '더 켤 수 있는 창이 남아 있습니다.' : '아직 별을 받기에 모자랍니다.',
    head: `창 ${CRISES.length}개 가운데 ${n}개에 불이 켜짐`, why: `위기가 없을 때: ${verdict(r)}.${r.cause ? ` 주된 이유는 ${r.cause}.` : ''}`, line: r.cashLine, prev: b.prev,
    wins: cells.map(c => `<i style="background:${c.status === 'dead' ? OFF : c.status === 'weak' ? tone.weak : tone.on[0]}"></i>`).join(''), nums: shopNums(r),
    chipsTitle: n < CRISES.length ? `불이 꺼지는 위기 ${CRISES.length - n}개` : '불이 꺼지는 위기 없음', chips: cells.map((c, i) => c.status === 'dead' ? `<li title="${CRISES[i].text}">${CRISES[i].name} ${c.bankruptAt}개월차</li>` : '').join('') });
  paintFixes(fixes(b.ctx, b.d), !b.left, `고칠 기회 ${b.left}번<b aria-hidden="true">${'●'.repeat(b.left)}${'○'.repeat(lv.steps - b.left)}</b>`);
  const bt = $('primary'); bt.className = 'primary'; bt.disabled = !st; bt.textContent = st ? '다음 단계로' : '창 15개부터 별을 받습니다';
}

// ── 후보지 비교와 자유 플레이: 한 동네에 가게 500곳을 연다
function idle() {
  clearTimeout(timer); town = g = null; hover = -1; setMode('idle');
  if (!no) $('where').textContent = `자유 플레이: 서울 다섯 동네, 상권 ${all.length}곳`;
  stat(['여는 가게', `${STORES}곳`], ['겪는 위기', `${CRISES.length}개`], ['지켜볼 시간', `${MONTHS}개월`]);
  ticker('건물 하나가 가게 한 곳, 창 하나가 위기 하나입니다.');
}
function start() {
  const capital = (no ? lv.capital : $('capital').value) * 1e4, it = opening($('area').value, capital);
  town = null; glow = month = 0; setMode('opening'); say(''); ticker('가게를 여는 중'); toTop();
  const work = () => { // 한 번에 25ms까지만 계산하고 화면에 차례를 넘긴다
    let s; const until = performance.now() + 25;
    try { do s = it.next(); while (!s.done && performance.now() < until); } catch (e) { idle(); return say(e.message); }
    if (!s.done) { ticker(`${s.value.label} 가게를 여는 중 (${s.value.done}/${s.value.of})`); timer = setTimeout(work); return; }
    if (!s.value.stores.length) { idle(); return say('이 돈으로는 이 동네에 열 수 있는 가게가 없습니다. 다른 동네를 골라 보세요.'); }
    town = s.value; sel = 0; deaths = Array(MONTHS + 1).fill(0);
    for (const x of town.stores) for (const r of x.cells) if (r.bankruptAt) deaths[r.bankruptAt]++;
    if (!no) $('where').textContent = `${town.spot.name} 골목, 가진 돈 ${won(capital)}`;
    $('alley-where').textContent = `${town.spot.name} 골목`;
    if (calm) return settle();
    setMode('lapse'); count(); ticker(`가게 ${town.stores.length}곳이 문을 열었습니다. 지금부터 ${MONTHS}개월이 지나갑니다.`);
    const on = () => { glow = Math.min(1, glow + 0.07); drawNight(); timer = setTimeout(glow < 1 ? on : pass, glow < 1 ? 40 : 600); };
    const pass = () => { month++; drawNight(); count(); ticker(`개업 ${month}개월차. 이번 달에 간판 ${deaths[month].toLocaleString()}곳의 불이 꺼졌습니다.`); timer = setTimeout(month < MONTHS ? pass : settle, month < MONTHS ? 110 : 700); };
    on();
  };
  timer = setTimeout(work, 40); // 눌린 버튼을 먼저 그리게 한 뒤 계산을 시작한다
}
function count() {
  const out = deaths.slice(0, month + 1).reduce((a, x) => a + x, 0), lit = town.total - out;
  $('lit').textContent = lit.toLocaleString(); $('lit-of').textContent = `/ ${town.total.toLocaleString()}곳에 불이 켜져 있음`; $('town-got').hidden = true;
  stat(['지난 시간', `${month}개월`], ['켜진 간판', lit.toLocaleString()], ['꺼진 간판', out.toLocaleString()]);
}
function settle() {
  clearTimeout(timer); g = null; month = MONTHS; glow = 1; setMode('alley'); count();
  ticker(town.lit ? no ? '건물 하나가 가게 한 곳, 창 하나가 위기 하나입니다. 간판을 누르면 그 가게를 볼 수 있습니다.' : '건물 하나가 가게 한 곳, 창 하나가 위기 하나입니다. 간판을 눌러 지킬 가게를 고르세요.' : '이 돈으로는 이 동네에서 위기를 버틴 가게가 없습니다. 다른 동네를 골라 보세요.');
  const t = town, n = t.stores.length;
  if (no) { const st = lv.rate(t.lit); record(st); $('town-got').hidden = false; $('town-got').innerHTML = `${starHTML(st)}<span>${st === 3 ? '가장 잘 버티는 동네 가운데 하나입니다.' : st ? '더 잘 버티는 동네가 있습니다.' : '별을 받으려면 켜진 창이 3,000개 이상이어야 합니다.'}</span>`; }
  $('lit-note').textContent = `가게 ${n}곳이 위기 ${CRISES.length}개를 하나씩 겪은 결과입니다.${t.weak ? ` 불이 켜진 곳 가운데 ${t.weak.toLocaleString()}곳은 마지막 1년이 적자입니다.` : ''}${n < STORES ? ` 이 돈으로 열 수 있는 가게가 ${n}곳이라 나머지 자리는 비어 있습니다.` : ''}`;
  $('cats').innerHTML = t.byCat.map(c => { const share = c.stores ? pct(c.lit / (c.stores * CRISES.length)) : ''; return `<li><i style="background:${SIGN[c.cat]}"></i><span>${c.label}</span><b>${share || '이 돈으로는 못 엶'}</b>${share ? `<div><u style="width:${share};background:${SIGN[c.cat]}"></u></div>` : ''}</li>`; }).join('');
  $('worst').innerHTML = t.byCrisis.slice(0, 3).map(x => `<li><span>${x.crisis.name}</span><b>${n}곳 가운데 ${x.out.toLocaleString()}곳</b></li>`).join('');
  renderStore();
}
function renderStore() {
  const s = town.stores[sel], d = describe(s.ctx, s.design), tone = TONE[s.ctx.cat];
  const out = s.cells.map((r, i) => r.status === 'dead' ? `${CRISES[i].name}(${r.bankruptAt}개월차)` : '').filter(Boolean);
  $('store-rank').textContent = `잘 버틴 순서 ${sel + 1} / ${town.stores.length}`;
  $('store-title').textContent = `${d.title}, ${d.seats}석`;
  $('store-desc').textContent = `${d.staff}. ${d.choices.join(', ')}. 개업 비용 ${won(s.cells[0].setup.cost)}.`;
  $('store-win').innerHTML = s.cells.map(r => `<i style="background:${r.status === 'dead' ? OFF : r.status === 'weak' ? tone.weak : tone.on[0]}"></i>`).join('');
  $('store-lit').textContent = `위기 ${CRISES.length}개 가운데 ${litCount(s)}개에서 불이 켜져 있습니다.`;
  say(no ? `${town.spot.name}: 창 ${town.total.toLocaleString()}개 가운데 ${town.lit.toLocaleString()}개에 불이 켜져 있습니다.` : `고른 가게: ${d.title}, ${d.seats}석. ${$('store-lit').textContent}`); // 좁은 화면에서는 전표가 아래에 있어, 늘 보이는 버튼 줄에도 알린다
  $('store-out').textContent = out.length ? `불이 꺼진 위기: ${out.slice(0, 3).join(', ')}${out.length > 3 ? ` 외 ${out.length - 3}개` : ''}` : '';
  $('prev').disabled = sel === 0; $('next').disabled = sel === town.stores.length - 1;
}

// ── 가게 그림: 3D. 평면 그림은 3D를 못 쓰는 기기에서만 대신 나온다(보기 전환 버튼은 뺐다, 알렉스 2026-12-11). 3D는 고를 때마다 다시 그린다: 평수와 좌석 배치, 일하는 사람, 마감(바닥과 벽), 가장 바쁜 시간의 손님 수가 달라진다.
let view3d = true, room3d = null, shopNow = null;
const LOOK = [{ floor: '#c9c9c4', wall: '#e4e4df', side: '#d6d6d0' }, {}, { floor: '#a9743f', wall: '#f3e9d8', side: '#e6d5ba', panel: '#5b3d26' }]; // 마감: 기본, 보통, 고급(게임이 정한 색)
// 프로 인테리어(알렉스 2026-12-11): 바닥 5 × 벽 5 × 허리 판재 2 = 50가지. 이름과 색은 게임이 정했다. 프로가 아니면 고른 값을 쓰지 않는다.
// ponytail: 바닥·벽·판재의 색 조합만 바뀐다. 가구 모양까지 바꾸려면 src/room3d.js에 가구 세트를 더한다
const FLOORS = [['밝은 오크', '#f0dcb8'], ['월넛', '#8a5c38'], ['콘크리트', '#b9b9b4'], ['테라코타 타일', '#cf9070'], ['먹색 타일', '#5f6264']];
const WALLS = [['흰 벽', '#f4f3ee', '#e6e5df'], ['크림 벽', '#f1e6cf', '#e3d6ba'], ['세이지 벽', '#cfd9c8', '#bccab6'], ['살구 벽', '#efd3bf', '#e2c0a9'], ['진회색 벽', '#8c8f8e', '#7b7e7d']];
const PANELS = [['원목 판재', '#8a6238'], ['짙은 녹색 판재', '#2f4f44']];
const SKINS = FLOORS.flatMap(f => WALLS.flatMap(w => PANELS.map(p => ({ name: `${f[0]} 바닥, ${w[0]}, ${p[0]}`, floor: f[1], wall: w[1], side: w[2], panel: p[1] }))));
const lookOf = i => (isPro() && SKINS[save.skin]) || LOOK[i];
function paintSkins() { // 3D 가게 아래의 '인테리어 바꾸기'. 프로가 아니면 칸마다 자물쇠가 붙고, 누르면 PRO 안내가 열린다
  const pro = isPro();
  document.querySelectorAll('[data-skins]').forEach(box => {
    box.innerHTML = `<details${box.firstElementChild?.open ? ' open' : ''}><summary>인테리어 바꾸기 <small>${pro ? '' : 'PRO · '}${SKINS.length}가지</small></summary><div class="swatches"><button type="button" class="swatch-auto" data-skin="-1" aria-pressed="${!pro || save.skin < 0}">고른 마감대로</button>`
      + SKINS.map((k, i) => `<button type="button" data-skin="${i}" aria-pressed="${pro && save.skin === i}" aria-label="${k.name}${pro ? '' : ', PRO에서 열림'}" title="${k.name}" style="--f:${k.floor};--w:${k.wall};--p:${k.panel}">${pro ? '' : '<i class="lock" aria-hidden="true"></i>'}</button>`).join('')
      + `</div><p class="note">${pro ? '바닥, 벽, 허리 판재의 조합입니다. 보이는 모습만 바뀌고 손익 계산은 그대로입니다.' : `PRO를 열면 바닥, 벽, 허리 판재를 조합한 인테리어 ${SKINS.length}가지를 골라 3D 가게에 입힐 수 있습니다.`}</p></details>`;
  });
}
document.addEventListener('click', e => {
  const bt = e.target.closest('[data-skin]'); if (!bt) return;
  if (!isPro()) return gate();
  save.skin = +bt.dataset.skin; keep(); document.querySelectorAll('[data-skin]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.skin === save.skin));
  if (mode === 'run') { roomKey = ''; runRoom(); } else if (document.body.dataset.tab === 'auto' && life) reelRoom(); else redraw();
});
const crowdOf = r => r.status === 'dead' ? 0 : Math.max(1, Math.min(6, Math.round(Math.min(r.peak.come, r.peak.can) / 5))); // 가장 바쁜 한 시간에 받는 주문 5건마다 손님 한 명
const redraw = () => ({ duel: renderDuel, level: renderLevel, brace: renderBrace })[mode]?.();
function paintShop(ctx, d, r, crowd = crowdOf(r), name = '') {
  shopNow = d; $('viewbar').hidden = false; $('shop').hidden = view3d; $('room3d').hidden = !view3d;
  $('view-note').textContent = view3d ? `끌면 돌아갑니다. 지금 가게: ${name && name + ', '}${d.room.pyeong}평, 손님 ${crowd}명이 들어오는 중. 고를 때마다 좌석, 일하는 사람, 마감, 손님 수가 바뀝니다. 가구 모델은 AI(Meshy)로 만들었습니다.` : '가장 바쁜 시간의 손님과 직원입니다.';
  if (!view3d) { fitShop(); return shop.show(ctx, d, r); }
  (async () => {
    try {
      room3d ??= await import('../src/room3d.js');
      if (view3d && shopNow === d) room3d.mountRoom($('room3d'), { room: d.room, layout: d.layout, nextItemId: d.nextItemId, phase: 'service', turn: 0, staff: d.staff, crowd, look: lookOf(d.lv[6]), last: { wait: r.peakWait } }, { selected: -1, measure: true, tool: 'table', rotation: 0 }, () => {});
    } catch { view3d = false; redraw(); say('이 기기에서는 3D를 쓸 수 없어 평면으로 보여 드립니다.'); }
  })();
}

// ── 간판 불 지키기와 자유 플레이의 버티기: 위기가 하나씩 겹치고, 올 때마다 세 번까지 고친다
function fitShop() {
  const cv = $('shop'), dpr = devicePixelRatio || 1, w = $('shop-wrap').clientWidth; if (!w) return;
  const tall = mode === 'level' ? [0.5, 0.4] : [0.66, 0.56]; // 레벨 화면은 고르는 자리가 함께 보이도록 그림을 낮게 잡는다
  const k = Math.max(1, Math.round(w * dpr / 270)), W = Math.floor(w * dpr / k), H = Math.round(W * tall[w < 520 ? 0 : 1]); // 그림 한 점이 화면 픽셀 k개가 되게 맞춘다
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  cv.style.width = W * k / dpr + 'px'; cv.style.height = H * k / dpr + 'px';
}
function startDuel(s = g?.shop ?? town.stores[sel]) { // s: 골목에서 고른 가게나 레벨이 정해 둔 가게
  const design = s.design ?? s.d;
  g = newGame(s.ctx, design); g.shop = s; g.rival = s.rival ??= machine(s.ctx, design); setMode('duel'); toTop(); // 같은 가게를 컴퓨터가 고쳤을 때의 기록(견줄 목표)
  ticker('위기가 없을 때의 가게입니다. 지금부터 이 가게에 가장 아픈 위기가 하나씩 겹칩니다.');
  say(dead(g) ? `위기가 없어도 ${g.result.bankruptAt}개월차에 불이 꺼지는 가게입니다. 첫 위기를 맞은 뒤 세 번 안에 살려 보세요.` : '위기가 올 때마다 세 번까지 가게를 고칠 수 있습니다.');
  renderDuel();
}
function renderDuel() {
  const r = g.result, n = g.active.length, d = describe(g.ctx, g.design), down = dead(g), ended = n > 0 && over(g);
  document.body.dataset.lamp = down ? 'off' : 'on';
  paintShop(g.ctx, g.design, r);
  $('closed').hidden = !down;
  $('screen-meta').textContent = down ? `${r.bankruptAt}개월차에 문을 닫음` : `가장 바쁜 시간: 한 시간에 주문 ${Math.round(r.peak.come)}건, 처리 ${Math.round(r.peak.can)}건`;
  stat(['겹친 위기', `${n} / ${CRISES.length}`], ['고칠 기회', `${g.fixesLeft}번`], ['컴퓨터 기록', `${g.rival}개`]);
  $('leave').hidden = !!no; $('leave').textContent = '가게 바꾸기';
  paintBook({ title: `${d.title}, ${d.seats}석`, head: verdict(r), why: r.cause ? `주된 이유: ${r.cause}` : '', line: r.cashLine, prev: g.prev?.cashLine, nums: shopNums(r), chipsTitle: `겹친 위기 ${n}개`,
    chips: g.active.map((id, i) => { const c = CRISES.find(x => x.id === id); return `<li${i === n - 1 ? ' class="new"' : ''} title="${c.text}">${c.name}</li>`; }).join('') });
  paintFixes(fixes(g.ctx, g.design), !g.fixesLeft || ended, n ? `이번 위기에 고칠 기회 ${g.fixesLeft}번<b aria-hidden="true">${'●'.repeat(g.fixesLeft)}${'○'.repeat(FIXES - g.fixesLeft)}</b>` : '위기가 오면 고칠 수 있습니다');
  const bt = $('primary'); bt.disabled = false; bt.className = down && !ended ? 'primary quiet' : 'primary';
  bt.textContent = ended ? '같은 가게로 다시 버티기' : !n ? '첫 위기 맞기' : down ? '여기서 접기' : '다음 위기 맞기';
}
function strike() {
  attack(g);
  const r = g.result, c = g.crisis;
  ticker(`위기 ${g.active.length}. ${c.name}: ${c.text}`);
  say(`‘${c.name}’ 위기가 겹쳤습니다. ` + (dead(g) ? `${r.bankruptAt}개월차에 불이 꺼집니다. 세 번 안에 고쳐서 다시 켜 보세요.` : '버텼습니다. 더 고쳐 두거나 바로 다음 위기를 맞으세요.'));
  renderDuel(); if (over(g)) finish();
}
$('fix-grid').onclick = e => {
  const bt = e.target.closest('button'); if (!bt || bt.disabled) return;
  const f = shown[bt.dataset.dim], o = f.to[bt.dataset.to];
  if (mode === 'brace') {
    const was = b.n; b.prev = b.r.cashLine; b.d = o.design; b.left--; renderBrace();
    say(`${f.label}: ${f.now} → ${o.name}. 켜진 창 ${was}개 → ${b.n}개.${b.left ? ` 고칠 기회 ${b.left}번 남음.` : ' 기회를 다 썼습니다. 처음 가게로 되돌려 다른 순서를 시험할 수 있습니다.'}`);
  } else {
    try { fix(g, f, o); } catch (err) { return say(err.message); }
    say(`${f.label}: ${f.now} → ${o.name}. ${dead(g) ? `아직 ${g.result.bankruptAt}개월차에 불이 꺼집니다.` : verdict(g.result) + '.'}${g.fixesLeft && !over(g) ? ` 고칠 기회 ${g.fixesLeft}번 남음.` : ''}`);
    renderDuel();
  }
  ($('fix-grid').querySelector(`[data-dim="${bt.dataset.dim}"][data-to="${bt.dataset.to}"]:enabled`) || $('primary')).focus(); // 다시 그린 뒤에도 같은 자리에서 이어 누를 수 있게
  if (mode === 'duel' && over(g)) finish();
};
function finish() {
  if (dead(g)) g.fixesLeft = 0; // 기회가 남았어도 접으면 끝난 것으로 친다
  const n = withstood(g), r = g.result, m = g.rival, d = describe(g.ctx, g.start), st = no ? lv.rate(n, m) : 0;
  const versus = n > m ? `같은 가게를 컴퓨터가 고쳤을 때(${m}개)보다 ${n - m}개 더 버텼습니다.` : n === m ? '같은 가게를 컴퓨터가 고쳤을 때와 같은 기록입니다.' : `같은 가게를 컴퓨터가 고치면 ${m}개까지 버팁니다.`;
  $('over-title').textContent = dead(g) ? `위기 ${n}개를 버텼습니다` : `위기 ${n}개를 모두 버텼습니다`;
  $('over-text').textContent = (dead(g) ? `${n + 1}번째 위기 ‘${g.crisis.name}’까지 겹치자 ${r.bankruptAt}개월차에 불이 꺼졌습니다. ` : '끝까지 간판 불을 지켰습니다. ') + versus + (no ? ' 별을 받으려면 위기 8개를 버텨야 합니다.' : '');
  $('over-list').innerHTML = [['처음 가게', `${d.title}, ${d.seats}석`], dead(g) && ['주된 이유', r.cause], ['고친 횟수', `${g.log.reduce((a, x) => a + x.changes.length, 0)}번`], ['컴퓨터 기록', `${m}개`]]
    .filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('other').hidden = !!no; $('reset').textContent = no ? '레벨 목록으로' : '동네·돈 바꾸기';
  say(dead(g) ? `불이 꺼졌습니다. 위기 ${n}개를 버텼습니다.` : `위기 ${n}개를 모두 버텼습니다.`);
  renderDuel();
  if (st) { record(st); levelUp(st, `위기 ${n}개를 버텼습니다. ${versus}`); } else $('over').showModal();
}

// 남은 현금을 달마다 계단으로 그린다. 흐린 선은 바로 전 결과(위기를 맞기 전이나 고치기 전).
function drawCurve(line, prev) {
  const cv = $('curve'), dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (!w) return;
  cv.width = w * dpr; cv.height = h * dpr;
  const c = cv.getContext('2d'), every = [...line, ...(prev || []), 0], lo = Math.min(...every), hi = Math.max(...every, 1), T = 14, B = 16;
  const X = m => Math.round((w - 3) * m / MONTHS), Y = v => Math.round(T + (h - T - B) * (1 - (v - lo) / (hi - lo)));
  const steps = (pts, color, t) => { c.fillStyle = color; pts.forEach((v, m) => { if (!m) return; const x = X(m - 1), y = Y(v), from = Y(pts[m - 1]); c.fillRect(x, y, X(m) - x + t, t); c.fillRect(x, Math.min(y, from), t, Math.abs(y - from) + t); }); };
  c.scale(dpr, dpr); c.font = '11px system-ui,sans-serif'; c.textBaseline = 'top';
  c.fillStyle = '#e2e0d9'; for (const m of [12, 24]) c.fillRect(X(m), T, 1, h - T - B);
  c.fillStyle = '#ff6b1a'; for (let x = 0; x < w; x += 6) c.fillRect(x, Y(0) + 1, 3, 1); // 현금 0원 선
  if (prev) steps(prev, '#cfcec5', 2);
  steps(line, '#141414', 3);
  if (line.length <= MONTHS) { c.fillStyle = '#ff6b1a'; c.fillRect(X(line.length - 1) - 3, Y(line.at(-1)) - 3, 8, 8); } // 불이 꺼진 달
  c.fillStyle = '#75756d'; c.fillText(`가장 많을 때 ${won(hi)}`, 0, 0);
  ['개업', '1년', '2년', '3년'].forEach((t, i) => { c.textAlign = i === 0 ? 'left' : i === 3 ? 'right' : 'center'; c.fillText(t, i === 3 ? w : X(i * 12), h - 12); });
}

// ── 레벨을 마쳤을 때, 이어지는 교육 안내, 프로 모드 안내
function levelUp(st, detail) {
  const last = no === LEVELS.length, stay = no >= FREE && !isPro();
  $('up-title').textContent = last ? '전 레벨 완료!' : stay ? '무료 레벨 완료!' : 'LEVEL UP!';
  $('up-stars').innerHTML = '<i>★</i>'.repeat(st) + '☆'.repeat(3 - st); $('up-stars').setAttribute('aria-label', `별 ${st}개`);
  $('up-path').textContent = last ? '간판 열 개에 모두 불이 켜졌습니다' : stay ? `레벨 ${no + 1} ${LEVELS[no].name}부터는 PRO입니다` : `레벨 ${no} ${lv.name} → 레벨 ${no + 1} ${LEVELS[no].name}`;
  $('up-detail').textContent = detail || ''; $('up-learn').textContent = lv.learn + (last && isPro() ? ' 이제 자유 플레이가 열립니다.' : '');
  $('up-next').textContent = last ? '레벨 목록으로' : stay ? 'PRO 보기' : '다음 단계로';
  const ask = lv.more === 'trend' ? `지금 팔리는 메뉴와 가게는 푸렌드가 계속 올립니다. <a data-go="insta" target="_blank" rel="noopener">푸렌드 인스타그램</a> · <a data-go="mail">푸드 트렌드 교육 문의</a>`
    : lv.name === 'AI 운영' ? `발주와 장부를 AI에게 맡기는 과정은 강의에서 직접 보여 드립니다. <a data-go="study" target="_blank" rel="noopener">AI 수업 자료</a> · <a data-go="youtube" target="_blank" rel="noopener">유튜브</a> · <a data-go="mail">교육 문의</a>` : '';
  $('up-ask').hidden = !ask; $('up-ask').innerHTML = ask; links($('up-ask'));
  $('up-more').hidden = st === 3; $('up-home').hidden = last;
  $('levelup').showModal();
}
function onward() {
  const n = no;
  if (n === LEVELS.length) return home();
  if (n >= FREE && !isPro()) { home(); return gate(); }
  enter(n + 1);
}
$('up-next').onclick = () => { $('levelup').close(); onward(); };
$('up-more').onclick = () => { $('levelup').close(); if (mode === 'duel') startDuel(g.shop); };
$('up-home').onclick = () => { $('levelup').close(); home(); };

function paintGate() {
  $('buy').hidden = $('restore').hidden = !native; $('pw-form').hidden = !!native; $('gate-calc').hidden = noCalc; $('buy').textContent = `PRO 열기 ${price}`; $('calc-open').textContent = native ? `PRO 열기 ${price}` : 'PRO 열기';
  if (!native) $('gate-note').textContent = '웹에서는 비밀번호를 넣으면 열립니다.' + (noCalc ? ' 내 창업 계산기에 내 숫자 넣기는 iOS·Mac 앱에서만 됩니다(앱은 준비 중).' : '');
}
function gate() {
  $('gate-list').innerHTML = (FREE < LEVELS.length ? `<li><b>레벨 ${FREE + 1}~${LEVELS.length}</b> ${LEVELS.slice(FREE).map(L => L.name).join(', ')}</li>` : '')
    + (noCalc ? '' : '<li><b>내 창업 계산기</b> 예시 대신 내 동네와 내 숫자로: 월 손익, 손익분기, 회수 기간, 내 시급</li>') + `<li><b>인테리어 ${SKINS.length}가지</b> 바닥, 벽, 판재 조합을 골라 3D 가게에 입히기</li><li><b>자유 플레이</b> 동네, 가진 돈, 가게를 직접 골라 버티기</li>`;
  if (native) $('gate-note').textContent = '';
  paintGate(); $('gate').showModal();
}
$('buy').onclick = () => { $('gate-note').textContent = '스토어에 물어보는 중입니다.'; native.postMessage('buy'); };
$('pw-form').onsubmit = async e => {
  e.preventDefault();
  const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode($('pw').value.trim())))].map(x => x.toString(16).padStart(2, '0')).join('');
  if (hex !== PW) { $('gate-note').textContent = '비밀번호가 맞지 않습니다.'; return $('pw').select(); }
  $('pw').value = ''; save.pro = 1; keep(); setPro(true);
};
$('restore').onclick = () => { $('gate-note').textContent = '전에 산 기록을 찾는 중입니다.'; native.postMessage('restore'); };

// ── 배경음악: 누를 때만 내려받아 켠다(기본 꺼짐)
let ac, tune, playing;
$('music').onclick = async e => {
  const bt = e.currentTarget; if (bt.disabled) return;
  bt.disabled = true;
  if (playing) { playing.stop(); playing = null; }
  else try {
    ac ||= new AudioContext(); await ac.resume();
    tune ||= await ac.decodeAudioData(await (await fetch('../assets/audio/neighborhood-cafe.mp3')).arrayBuffer());
    const vol = ac.createGain(); vol.gain.value = 0.12;
    playing = ac.createBufferSource(); playing.buffer = tune; playing.loop = true; playing.connect(vol).connect(ac.destination); playing.start();
  } catch { playing = null; }
  bt.disabled = false; bt.setAttribute('aria-pressed', !!playing);
};

// ── 입력
$('area').innerHTML = Object.entries(DISTRICT).map(([k, name]) => `<optgroup label="${name}">${all.filter(s => s.district === k).map(s => `<option value="${s.id}">${s.name}</option>`).join('')}</optgroup>`).join('');
$('area').value = (all.find(s => s.name === '성수역') || all[0]).id;
const areaNote = () => { // 고른 상권의 자료: 업종마다 점포 한 곳의 월 매출(추정)과 12평 월세
  const s = all.find(x => x.id === $('area').value), cs = s.cats.map(cat => context({ areaId: s.id, cat }));
  $('area-note').textContent = `점포당 월 매출: ${cs.map(c => `${c.c.label} ${won(c.baseTxn * c.ticket)}`).join(', ')}. 12평 월세 ${won(cs[0].rent)}.`;
};
const showCapital = () => { const t = won($('capital').value * 1e4); $('capital-out').textContent = t; $('capital').setAttribute('aria-valuetext', t); };
$('area').onchange = areaNote; $('capital').oninput = showCapital; areaNote(); showCapital();
$('legend').innerHTML = Object.entries(CATS).map(([k, c]) => `<li><i style="background:${SIGN[k]}"></i>${c.label}</li>`).join('')
  + `<li><i style="background:${TONE.coffee.weak}"></i>흐린 불: 켜져 있지만 마지막 1년은 적자</li><li><i style="background:${OFF}"></i>꺼진 불: 현금이 바닥남</li>`;
$('primary').onclick = () => {
  if (mode === 'level') return levelStep();
  if (mode === 'brace') return levelUp(lv.rate(b.n), `창 ${CRISES.length}개 가운데 ${b.n}개에 불이 켜졌습니다.`);
  if (mode === 'alley' && no) return lv.rate(town.lit) ? levelUp(lv.rate(town.lit), `${town.spot.name}: 창 ${town.total.toLocaleString()}개 가운데 ${town.lit.toLocaleString()}개에 불이 켜졌습니다.`) : idle();
  if (mode !== 'duel') return ({ idle: start, lapse: settle, alley: () => startDuel() })[mode]?.();
  if (g.active.length && over(g)) return startDuel(); // 끝난 뒤에는 같은 가게로 다시
  if (g.active.length && dead(g)) return finish();    // 불이 꺼진 채 접는다
  strike();
};
$('home').onclick = e => {
  const bt = e.target.closest('.signboard'); if (!bt) return;
  if (bt.dataset.lesson !== undefined) return +bt.dataset.lesson < IN_GAME ? lesson(+bt.dataset.lesson) : $('ask').scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }); // 뒤의 수업은 강의 안내로
  if (bt.id === 'calc-row') return tab('calc');
  if (bt.id !== 'free-play') return enter(+bt.dataset.n);
  if (!isPro()) return gate();
  if (!save.stars.at(-1)) return home(`자유 플레이는 레벨 ${LEVELS.length}${eul(LEVELS.length)} 마치면 열립니다.`);
  no = 0; lv = null; say(''); idle(); toTop();
};
$('go-home').onclick = () => home();
$('prev').onclick = () => choose(sel - 1); $('next').onclick = () => choose(sel + 1);
$('change').onclick = () => { idle(); say(''); };
$('reset').onclick = () => { $('over').close(); say(''); no ? home() : idle(); };
$('leave').onclick = () => mode === 'brace' ? enter(no) : (settle(), toTop());
$('other').onclick = () => { $('over').close(); settle(); toTop(); };
$('again').onclick = () => { $('over').close(); startDuel(); };
$('help').onclick = () => { delete $('wipe').dataset.sure; $('wipe').textContent = '기록 지우고 처음부터'; $('help-dialog').showModal(); $('help-dialog').scrollTop = 0; }; // 글의 처음부터 보이게: 초점은 제목에 둔다(index.html의 autofocus)
$('wipe').onclick = e => { // 한 번 더 눌러야 지운다(앱 안에서는 confirm 창이 뜨지 않는다)
  const bt = e.currentTarget; if (!bt.dataset.sure) { bt.dataset.sure = 1; bt.textContent = '한 번 더 누르면 별과 수업 기록을 모두 지웁니다'; return; }
  save.stars.fill(0); save.ai.fill(0); keep(); $('help-dialog').close(); home('기록을 지웠습니다.');
};
let wide = innerWidth; // 폰에서 주소창이 접힐 때도 resize가 오므로 폭이 바뀔 때만 다시 그린다
addEventListener('resize', () => { if (wide === innerWidth) return; wide = innerWidth; const draw = { duel: renderDuel, level: renderLevel, brace: renderBrace }[mode]; if (draw) draw(); else if (mode !== 'home') { fitNight(); drawNight(); } });
$('setup').onsubmit = e => { e.preventDefault(); start(); };
if (native) { document.body.dataset.native = ''; $('logo').removeAttribute('href'); native.postMessage('state'); } // 앱에는 웹 허브가 없다
// 아이폰·맥의 브라우저(WebKit)는 한글이 섞인 글에서 '3,000'이나 '1.6배'를 쉼표·점 뒤에서 줄바꿈한다(크롬은 하지 않고, 스타일 설정으로는 막히지 않는다).
// 그런 숫자를 줄바꿈 없는 칸(.nb)으로 싼다. 화면을 그리는 곳마다 하지 않고 글이 바뀔 때 여기서 한 번에 한다.
const NUM = /(\d+(?:[,.:\/]\d+)+)/;
function wrapNumbers(el) {
  if (!el?.closest || el.closest('.nb')) return;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), found = [];
  for (let t; (t = walker.nextNode());) if (NUM.test(t.data) && !t.parentElement.closest('.nb') && !/flex|grid/.test(getComputedStyle(t.parentElement).display)) found.push(t); // 플렉스·그리드 칸 바로 아래 글은 그대로 둔다: 쪼개면 칸이 여러 개로 갈린다
  for (const t of found) t.replaceWith(...t.data.split(NUM).map((part, i) => i % 2 ? Object.assign(document.createElement('span'), { className: 'nb', textContent: part }) : part));
}
new MutationObserver(list => list.forEach(m => m.type === 'characterData' ? wrapNumbers(m.target.parentElement) : m.addedNodes.forEach(n => wrapNumbers(n.nodeType === 1 ? n : n.parentElement))))
  .observe(document.body, { childList: true, subtree: true, characterData: true });
wrapNumbers(document.body);
// ── AI 수업: 처음 IN_GAME개만 게임에서 본다. 한 수업은 세 장(식당 비유와 설명, 부탁 예시, 어느 쪽이 나은지 고르기). 고르면 마친 것으로 적는다. 뒤의 수업은 강의 안내로 이어진다.
let les = 0, page = 0, picked = null;
function lesson(i) { les = i; page = 0; picked = null; paintLesson(); if (!$('lesson').open) $('lesson').showModal(); }
function paintLesson() {
  const L = LESSONS[les], q = L.quiz, last = page === 2;
  $('lesson-no').textContent = `AI 수업 ${les + 1} / ${IN_GAME} · ${L.term}`; $('lesson-title').textContent = L.name; $('lesson-page').textContent = `${page + 1} / 3`;
  $('lesson-body').innerHTML = page === 0 ? `<p class="kitchen"><small>식당이라면</small>${L.kitchen}</p><p>${L.body}</p>`
    : page === 1 ? `<p>이렇게 부탁합니다.</p><div class="chat"><p class="me"><small>나</small><span>${L.ask}</span></p><p><small>AI</small><span>${L.reply}</span></p></div><p class="note">대화는 보기로 든 것입니다.</p>`
    : `<p class="q">${q.q}</p><div class="opts col">${q.options.map((o, k) => `<button type="button" data-a="${k}"${picked === null ? '' : ` disabled class="${k === q.answer ? 'right' : k === picked ? 'wrong' : ''}"`}>${o}</button>`).join('')}</div>`
      + (picked === null ? '' : `<p class="why"><b>${picked === q.answer ? '좋은 선택입니다.' : `‘${q.options[q.answer]}’ 쪽이 낫습니다.`}</b> ${q.why}</p>`);
  $('lesson-prev').disabled = page === 0;
  const bt = $('lesson-next'); bt.disabled = last && picked === null; bt.textContent = !last ? '다음 →' : picked === null ? '보기를 고르세요' : les < IN_GAME - 1 ? '다음 수업 →' : '강의 안내 보기';
}
$('lesson-body').onclick = e => { const a = e.target.closest('button:enabled')?.dataset.a; if (a === undefined) return; picked = +a; save.ai[les] = 1; keep(); paintLesson(); $('lesson-next').focus(); };
$('lesson-prev').onclick = () => { page--; paintLesson(); };
$('lesson-next').onclick = () => { if (page < 2) { page++; return paintLesson(); } if (les < IN_GAME - 1) return lesson(les + 1); $('lesson').close(); $('ask').scrollIntoView({ block: 'center' }); };
$('lesson').onclose = () => { if (mode === 'home') home(save.ai.slice(0, IN_GAME).every(Boolean) ? `여기까지가 게임에서 보는 수업입니다. 나머지는 강의에서 직접 보여 드립니다(${CLASS}).` : ''); };
// 밖으로 나가는 링크: 푸렌드 인스타그램, 수업 자료, 유튜브, 교육 문의 메일. 직접 누를 때만 열린다(앱에서는 app/App.swift가 밖의 브라우저로 넘긴다).
// 푸렌드와 AI 교육 안내(글은 알렉스 2026-12-11): 첫 탭 아래, 장 넘기기의 결말, 둘째 탭의 끝에 같은 상자가 나온다
const PROMO = '<div><h3>매일 업데이트 되는 최신 한국·글로벌 F&amp;B 트렌드가 궁금하시다면?</h3><p>푸드 트렌드, 푸렌드(FOOREND)에서 지금 한국 뿐만 아니라 해외에서도 잘 팔리는 메뉴부터 핫한 F&amp;B 소식까지 전부 받아보세요!</p>'
  + '<p><a class="secondary" data-go="news" target="_blank" rel="noopener">푸렌드 받아보기</a><a class="text-link" data-go="insta" target="_blank" rel="noopener">푸렌드 인스타그램</a></p></div>'
  + '<div><h3>AI, 시작하고 싶은데 아직 어려운 분이라면?</h3><p>익숙하지만 어렵게 느끼고 있던 F&amp;B 매장 본사 직원들부터 아예 처음 써보는 점장들까지 단 두 시간만에 각자의 업무 자동화 및 발주 앱 등을 만들 수 있었던 AI 교육을 경험해보세요!</p>'
  + '<p class="star">*간단한 설명부터 직접 시연은 물론, 교육을 듣는 분들과 함께 각자에 맞는 도구를 현장에서 함께 AI로 만들어보는 것까지 합니다!</p>'
  + `<p><a class="secondary" data-go="mail">교육·강의 문의 메일 쓰기</a><span class="fee">${CLASS}</span><a class="text-link" data-go="study" target="_blank" rel="noopener">AI 수업 자료</a><a class="text-link" data-go="youtube" target="_blank" rel="noopener">유튜브</a></p></div>`;
const GO = { insta: INSTA, news: NEWS, study: STUDY, youtube: YOUTUBE, mail: `mailto:${MAIL}?subject=${encodeURIComponent('교육·강의 문의 (OPEN IN SEOUL)')}` };
function links(root) { root.querySelectorAll('[data-go]').forEach(a => { a.href = GO[a.dataset.go]; }); }
$('life-next').innerHTML = PROMO; links(document);

// ── 아래 탭: OPEN IN SEOUL(levels), N번의 도전(auto), 내 창업 계산기(calc). 레벨 안에 들어가 있는 동안에는 탭을 감춘다(style.css).
function tab(name) {
  document.body.dataset.tab = name;
  for (const t of ['levels', 'auto', 'calc']) $('tab-' + t).hidden = t !== name;
  $('tabs').querySelectorAll('button').forEach(bt => bt.setAttribute('aria-current', bt.dataset.tab === name ? 'page' : 'false'));
  if (name === 'calc') paintCalc(); if (name === 'auto') paintLife();
  if (name !== 'auto' && reel && !ended && !reel.paused) $('reel-pause').click(); // 다른 탭으로 가면 재생을 멈춰 둔다
  if (name === 'auto') { if (life) reelRoom(); } else if (name !== 'calc' || calcPro()) room3d?.pauseRoom(); // 계산기 예시는 3D를 쓴다(paintCalc)
  if (name === 'levels' && room3d) { if (mode === 'run') { roomKey = ''; runRoom(); } else redraw(); } // 3D 그림은 한 장뿐이라 다른 탭이 가져갔으면 되찾아 온다
  toTop();
}
$('tabs').onclick = e => { const t = e.target.closest('button')?.dataset.tab; if (t) tab(t); };

// ── 계산기: 프로가 아니면 예시 화면(칸은 잠김, 숫자와 그림은 예시)을 보여 주고, 프로면 calc/의 파일을 읽어 진짜 계산기를 붙인다. 웹에 올릴 때 calc/ 폴더를 빼도 나머지는 그대로 돈다.
let calcOn = false, demoOn = false;
function calcDemo() { // 숫자는 levels.js의 CALC_DEMO(계산기 기본값으로 낸 것)
  const D = CALC_DEMO, I = D.input, man = v => `${v < 0 ? '−' : ''}${Math.round(Math.abs(v) / 1e4).toLocaleString()}만 원`, w = v => `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString()}원`, p = v => +(v * 100).toFixed(1) + '%';
  if (!demoOn) {
    demoOn = true;
    const top = Math.max(...D.months), ex = '<b class="demo-tag">예시</b>';
    const sec = (title, rows) => `<section class="demo-sec"><h3>${title}</h3><div class="demo-fields">${rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b><i class="lock" role="img" aria-label="잠김"></i></div>`).join('')}</div></section>`;
    $('calc-demo').innerHTML = `<p class="edition">${ex} ${D.where}</p>`
      + `<div class="demo-figs"><figure><div class="room" id="calc-room" role="img" aria-label="예시 가게의 3D 그림"></div><figcaption>${ex} 3D 가게입니다. PRO에서는 내 평수와 좌석으로 바뀝니다.</figcaption></figure>`
      + `<figure><div class="demo-bars" role="img" aria-label="예시 가게의 월별 매출 막대 그래프">${D.months.map((m, i) => `<i style="height:${Math.round(m / top * 100)}%"><span>${i + 1}</span></i>`).join('')}</div><figcaption>${ex} 1~12월 매출입니다(${Math.min(...D.months).toLocaleString()}만~${top.toLocaleString()}만 원). PRO에서는 내 동네의 계절 흐름으로 바뀝니다.</figcaption></figure></div>`
      + `<dl class="nums demo-nums">${[['월 매출', man(D.out.revenue)], ['월 손익', man(D.out.profit)], ['손익분기', `하루 손님 ${D.out.breakevenCustomers}명`], ['처음 드는 돈', man(D.out.initial)], ['회수 기간', D.out.paybackMonths ? `${Math.ceil(D.out.paybackMonths)}개월` : '적자라 회수 못 함'], ['사장 시급', w(D.out.ownerHourly)]].map(([k, v]) => `<div><dt>${k} ${ex}</dt><dd>${v}</dd></div>`).join('')}</dl>`
      + sec('매장', [['평수', I.pyeong + '평'], ['좌석', I.seats + '석'], ['주 영업일', I.openDays + '일'], ['하루 영업시간', I.openHours + '시간']])
      + sec('매출', [['결제 1건 금액', w(D.ticket)], ['하루 손님', D.customers + '명']])
      + sec('사람', [[D.staff.role, `${D.staff.count}명 · 시급 ${w(D.staff.amount)}`], ['일하는 시간', `하루 ${D.staff.hoursPerDay}시간 · 주 ${D.staff.daysPerWeek}일`], ['사장', `하루 ${I.ownerHoursPerDay}시간 · 주 ${I.ownerDaysPerWeek}일`]])
      + sec('원가', D.menu.map(m => [m.name, `매출의 ${p(m.share)} · 원가율 ${p(m.costRate)}`]))
      + sec('매달 나가는 돈', [['월세', man(I.rent)], ['관리비', man(I.maintenance)], ['전기·가스·수도', man(I.utilities)], ['통신·포스', man(I.telecom)], ['세무 기장', man(I.keeping)], ['보험', man(I.insurance)], ['마케팅', man(I.marketing)], ['카드 수수료', p(I.cardRate)], ['포장재·소모품', p(I.suppliesRate)], ['4대보험 사업주 부담', p(I.socialInsurance)], ['대출 금액', man(I.loan)], ['대출 금리', p(I.loanRate)]])
      + sec('처음 드는 돈', [['보증금', man(I.deposit)], ['권리금', man(I.keyMoney)], ['인테리어', man(I.interior)], ['설비 공사', man(I.facility)], ['집기·주방기물', man(I.equipment)], ['개업 행정·보험', man(I.openingAdmin)], ['재료 첫 구매', man(I.initialStock)]])
      + '<p class="note">예시의 숫자는 서울시 상권 자료의 그 동네 평균과 계산기의 기본 가정으로 낸 것입니다. 실제 가게의 숫자가 아닙니다.</p>';
  }
  mount3d($('calc-room'), {}, 4, () => document.body.dataset.tab === 'calc' && !calcPro());
}
function paintCalc() {
  const pro = calcPro(); $('calc-lock').hidden = pro; $('planner').hidden = !pro;
  $('calc-open').hidden = isPro(); if (isPro() && noCalc) $('calc-note').textContent = 'PRO가 열려 있습니다. 계산기에 내 숫자 넣기는 iOS·Mac 앱에서만 됩니다(앱은 준비 중).';
  if (!pro) return calcDemo();
  if (calcOn) return;
  calcOn = true; import('./calc/page.js').then(m => m.mount($('planner'))).catch(() => { calcOn = false; $('planner').innerHTML = '<p class="note">계산기를 불러오지 못했습니다.</p>'; });
}
$('calc-open').onclick = gate;

// ── 첫 탭 머리: 지금 영업 중인 가게 / 지금까지 문을 연 가게. 자치구, 업종, 업태를 고를 때마다 한 줄씩 좁혀진다. 업태까지 골라야 가게를 열 수 있다.
const F = { gu: -1, group: '', kind: -1 };
$('f-gu').innerHTML = '<option value="-1">서울 전체</option>' + PERMITS.gus.slice(0, SEOUL).map((g, i) => `<option value="${i}">${g}</option>`).join('');
const seg = (list, on, key) => list.map(([id, name]) => `<button type="button" data-${key}="${id}" aria-pressed="${id === on}">${name}</button>`).join('');
const place = () => `${F.gu >= 0 ? PERMITS.gus[F.gu] : '서울'} ${PERMITS.kinds[F.kind].name}`;
function paintOdds() {
  const kinds = PERMITS.kinds.map((k, i) => [i, k.name, k.group]).filter(k => k[2] === F.group);
  if (kinds.length === 1) F.kind = kinds[0][0]; // 업태가 하나뿐인 업종은 바로 정해진다
  $('f-group').innerHTML = seg([['', '전체'], ...PERMITS.groups.map(g => [g.id, g.name])], F.group, 'group');
  $('f-kind-field').hidden = !F.group; $('f-kind').innerHTML = seg(kinds, F.kind, 'kind');
  const steps = [['서울 전체', slice()]]; // 고른 조건만큼 줄이 늘어난다
  if (F.gu >= 0) steps.push([PERMITS.gus[F.gu], slice({ gu: F.gu })]);
  if (F.group) steps.push([`${F.gu >= 0 ? PERMITS.gus[F.gu] + ' ' : ''}${PERMITS.groups.find(g => g.id === F.group).name}`, slice({ gu: F.gu, group: F.group })]);
  if (F.kind >= 0 && kinds.length > 1) steps.push([`${F.gu >= 0 ? PERMITS.gus[F.gu] + ' ' : ''}${PERMITS.kinds[F.kind].name}`, slice(F)]);
  const [name, s] = steps.at(-1), rate = s.total ? s.alive / s.total : 0;
  $('odds-alive').textContent = num(s.alive); $('odds-total').textContent = num(s.total); $('odds-rate').textContent = share(s.alive, s.total, 2);
  $('odds-line').textContent = `지금까지 ${F.gu >= 0 ? PERMITS.gus[F.gu] : '서울'}에서 문을 연 ${F.kind >= 0 ? PERMITS.kinds[F.kind].name : F.group ? PERMITS.groups.find(g => g.id === F.group).name : '외식업 가게'} ${num(s.total)}곳 가운데 지금도 불이 켜진 곳은 ${num(s.alive)}곳입니다.`;
  $('ladder').innerHTML = steps.map(([n, x], i) => `<li${i === steps.length - 1 ? ' class="now"' : ''}><span>${n}</span><b>${num(x.alive)} / ${num(x.total)}</b><em>${share(x.alive, x.total, 2)}</em></li>`).join('');
  const lit = Math.round(rate * 100); // 창 100개 가운데 켜진 창
  $('lamps').innerHTML = Array.from({ length: 100 }, (_, i) => `<i${i < lit ? ' class="on"' : ''}></i>`).join(''); $('lamps').setAttribute('aria-label', `가게 100곳 가운데 ${lit}곳에 불이 켜져 있음`);
  $('odds-note').textContent = `서울 열린데이터광장의 일반음식점·휴게음식점·제과점영업 인허가 정보를 ${PERMITS.asOf}에 받아 센 숫자입니다. 문을 연 가게는 영업 신고 기록 수이고, 같은 자리에서 이름을 바꿔 다시 신고한 가게는 따로 셉니다. 업태 묶음은 이 게임이 정했습니다. 비율은 있었던 일을 센 것이고 앞으로의 확률이 아닙니다.`;
  const ready = F.kind >= 0 && s.total >= 30;
  $('run-go').disabled = !ready; $('run-go').textContent = F.kind >= 0 ? `${place()}, 이곳에서 열기` : '이곳에서 열기';
  $('run-hint').textContent = F.kind < 0 ? '업종과 업태를 고르면 그 조건으로 가게를 엽니다. 기록에 있었던 일이 한 장씩 나오고, 장마다 선택을 고릅니다.'
    : ready ? `${num(s.total)}곳이 지나온 길을 한 장씩 넘깁니다. 문을 연 지 1년, 3년, 5년, 10년에 몇 곳이 남았는지 보고, 장마다 내 가게의 선택을 고릅니다.` : '이 조건으로 문을 연 가게가 30곳이 안 되어 비율을 낼 수 없습니다. 자치구를 서울 전체로 넓혀 보세요.';
}
$('f-gu').onchange = e => { F.gu = +e.target.value; paintOdds(); };
$('f-group').onclick = e => { const g = e.target.closest('button')?.dataset.group; if (g === undefined) return; F.group = g; F.kind = -1; paintOdds(); $('f-group').querySelector(`[data-group="${g}"]`).focus(); };
$('f-kind').onclick = e => { const k = e.target.closest('button')?.dataset.kind; if (k === undefined) return; F.kind = +k; paintOdds(); $('f-kind').querySelector(`[data-kind="${k}"]`).focus(); };

// ── 이곳에서 열기: 고른 조건으로 가게를 열고 한 장씩 넘긴다. 기록 장과 선택 장의 규칙은 run.js. R: 지금 하는 한 판
let R = null, roomKey = '';
function openRun() {
  const s = slice(F);
  R = { s, label: place(), group: PERMITS.kinds[F.kind]?.group ?? F.group, list: pages(s), at: 0, moves: [], picks: {}, set: {}, crowd: 3, out: null };
  roomKey = ''; setMode('run'); say(''); toTop(); paintRun();
}
const MORE = {
  trend: `최신 트렌드를 고르고 싶다면 <a data-go="news" target="_blank" rel="noopener">푸렌드 뉴스레터</a>와 <a data-go="insta" target="_blank" rel="noopener">푸렌드 인스타그램</a>에서 지금 잘 팔리는 메뉴와 가게를 봅니다. 푸드 트렌드 교육은 <a data-go="mail">메일로 문의</a>해 주세요(${CLASS}).`,
  ai: `직접 만드는 과정은 <a data-go="study" target="_blank" rel="noopener">AI 수업 자료</a>와 <a data-go="youtube" target="_blank" rel="noopener">유튜브</a>에 있고, 내 가게 일로 해 보는 교육은 <a data-go="mail">메일로 문의</a>해 주세요(${CLASS}).`,
  calc: 'PRO에서는 세 번째 탭 ‘내 창업 계산기’에 후보지마다 내 월세, 인건비, 원가를 넣어 손익분기와 회수 기간까지 견줄 수 있습니다.',
};
const EDU_LEVEL = { 마케팅: '마케팅', AI: 'AI 운영' }; // 안내 글의 말 → 그 내용을 숫자로 연습하는 레벨 이름
const edu = (what, pro) => pro ? `<div class="run-lock"><p><b>PRO가 열려 있습니다.</b> 처음 화면의 레벨 ‘${EDU_LEVEL[what]}’에서 숫자로 연습해 보세요.</p></div>`
  : `<div class="run-lock"><p><b>좀 더 실무에 쓸 수 있는 ${what} 교육이 필요하시다면?</b> PRO 버전을 열어주세요!</p><button type="button" class="secondary" data-gate>PRO 열기</button></div>`;
let pctTimer = 0;
function runLamps(lit, to = lit) { // lit곳이 켜진 채로 그린 뒤, to곳만 남을 때까지 뒤에서부터 끈다
  const me = seat(R.moves) - 1, box = $('run-lamps');
  box.innerHTML = Array.from({ length: 100 }, (_, i) => `<i class="${i < lit ? 'on' : ''}${i === me ? ' me' : ''}"${i >= to && i < lit && !calm ? ` style="transition-delay:${(lit - 1 - i) * 45 + 350}ms"` : ''}></i>`).join('');
  box.setAttribute('aria-label', `가게 100곳 가운데 ${to}곳에 불이 켜져 있음. 내 가게는 ${me + 1}번째 자리이고 ${me < to ? '불이 켜져 있음' : '불이 꺼짐'}`);
  if (to < lit) requestAnimationFrame(() => requestAnimationFrame(() => [...box.children].forEach((el, i) => { if (i >= to) el.classList.remove('on'); })));
  const pct = $('run-pct'); clearTimeout(pctTimer); pct.textContent = `${calm ? to : lit}%`; pct.classList.toggle('drop', to < lit && !calm); $('run-seat').textContent = R.out ? '내 가게는 문을 닫음' : `내 가게 ${me + 1}번째`;
  if (to < lit && !calm) { let v = lit; const tick = () => { pct.textContent = `${--v}%`; if (v > to) pctTimer = setTimeout(tick, 45); else pct.classList.remove('drop'); }; pctTimer = setTimeout(tick, 350); } // 창이 꺼지는 박자(45ms)에 맞춘다
}
// 3D 가게 한 채를 host에 올린다(3D는 한 번에 한 곳에만 그려진다). live: 그 화면에 아직 있는지
async function mount3d(host, set, crowd, live) {
  try {
    const d = demoDesign(set); room3d ??= await import('../src/room3d.js');
    if (live()) room3d.mountRoom(host, { room: d.room, layout: d.layout, nextItemId: d.nextItemId, phase: 'service', turn: 0, staff: d.staff, crowd, look: lookOf(set[6] ?? 1), last: { wait: 0 } }, { selected: -1, measure: false, tool: 'table', rotation: 0 }, () => {});
  } catch { host.hidden = true; } // 3D를 못 쓰는 기기에서는 창과 글만으로 진행한다
}
function runRoom() {
  const key = JSON.stringify([R.set, R.out ? 0 : R.crowd]); $('run-rent').hidden = !R.out;
  if (key !== roomKey) { roomKey = key; mount3d($('run-room'), R.set, R.out ? 0 : R.crowd, () => mode === 'run'); }
}
function paintRun(turn = true) {
  const p = R.list[R.at], n = R.list.length, me = seat(R.moves), pro = isPro(), last = R.at === n - 1;
  if (turn && p.type !== 'pick' && !R.out && me > p.left) R.out = p; // 이 장에서 내 가게 불이 꺼진다
  const lit = p.type === 'pick' ? R.list.slice(0, R.at).findLast(x => x.type === 'record')?.left ?? 100 : turn ? p.from : p.left;
  $('where').textContent = `${R.label}에서 연 내 가게`; $('run-step').textContent = `${R.at + 1} / ${n}`; $('run-fill').style.width = (R.at + 1) / n * 100 + '%';
  stat(['내 가게 자리', R.out ? '불 꺼짐' : `100곳 중 ${me}번째`], ['불이 켜진 가게', `${p.type === 'pick' ? lit : p.left} / 100`], ['고른 선택', `${Object.values(R.picks).filter(i => i >= 0).length} / ${STEPS.length}`]);
  runLamps(lit, p.type === 'pick' ? lit : p.left); runRoom();
  let html = '';
  if (p.type === 'pick') {
    const st = p.step, got = R.picks[st.id], f = fact(st.id, R.s, R.label), o = st.options[got], T = x => fill(x, R.group);
    html = `<p class="run-when">${st.when} · ${st.topic}</p><h2>${T(st.ask)}</h2><p class="run-basis"><b>기준</b>폐업 이유 ${st.guard.map(g => `${g + 1}위 ${WHY[g].name}`).join(', ')}</p>${f ? `<p class="run-fact"><b>기록</b>${f}</p>` : ''}`
      + `<div class="choices">${st.options.map((x, i) => `<button type="button" data-pick="${i}" aria-pressed="${got === i}"${got != null ? ' disabled' : ''}>${T(x.text)}</button>`).join('')}</div>`
      + (o ? `<div class="run-result" data-tone="${o.move < -2 ? 'best' : o.move < 0 ? 'fine' : 'poor'}" role="status"><b>${grade(o.move)}</b><p>${T(o.why)}</p><p class="learn">${st.learn}</p><p class="run-move">내 가게 자리: ${seat(R.moves.slice(0, -1))}번째 → ${me}번째</p>${st.more ? `<p class="up-ask">${MORE[st.more]}</p>` : ''}</div>${st.edu ? edu(st.edu, pro) : ''}` : '');
    $('run-next').disabled = !o; $('run-next').textContent = '다음 장';
  } else if (!last) {
    const on = me <= p.left, w = WHY[p.why], sh = shock(p.why, R.s), mine = STEPS.filter(t => t.guard.includes(p.why) && R.picks[t.id] >= 0);
    html = `<p class="run-when">문을 연 지 ${p.years}년 · 폐업 이유 ${p.why + 1}위</p><h2>${w.full}</h2>`
      + `<p class="run-drop"><b>${p.from}%</b><i aria-hidden="true">→</i><b>${p.left}%</b><span>같은 조건의 가게 100곳 가운데 ${p.from - p.left}곳이 ${p.from < 100 ? '더 ' : ''}문을 닫았습니다</span></p>`
      + `<p class="run-fact"><b>설문</b>폐업한 소상공인이 장사가 안된 까닭으로 ${['가장', '두 번째로', '세 번째로', '네 번째로'][p.why]} 많이 꼽은 이유입니다(${w.rate.toFixed(1)}%).</p>`
      + `<p class="run-fact"><b>기록</b>${R.label} 가운데 문을 연 지 ${p.years}년이 지난 ${num(p.total)}곳을 보면, ${num(p.closed)}곳(${share(p.closed, p.total)})이 ${p.years}년 안에 문을 닫았습니다.${sh ? ' ' + sh : ''}</p>`
      + (mine.length ? `<h3>이 이유에 대비한 내 선택</h3><ol class="run-review">${mine.map(t => `<li><span>${t.topic}</span><b>${grade(t.options[R.picks[t.id]].move).replace('입니다', '')}</b></li>`).join('')}</ol>` : '')
      + `<p class="run-me" data-on="${on}">${on ? `내 가게는 ${me}번째 자리입니다. 남은 ${p.left}곳 안에 들어 문을 열고 있습니다.` : `내 가게는 ${me}번째 자리였습니다. ${p.left}번째 자리까지만 남았고, 내 가게도 문을 닫았습니다.`}</p>`
      + `<p class="note">이유와 응답 비율은 ${WHY_SOURCE}에서 왔고, 문을 닫은 가게 수는 서울시 인허가 기록입니다. 기록 속 가게가 이 이유로 닫았다는 뜻은 아닙니다.</p>`;
    $('run-next').disabled = false; $('run-next').textContent = on ? '다음 장' : '결말 보기';
  } else {
    const on = !R.out, review = STEPS.map(st => { const g = R.picks[st.id]; return `<li><span>${st.topic}</span><b>${g >= 0 ? grade(st.options[g].move).replace('입니다', '') : g === -1 ? '고르지 않음' : '가기 전에 문을 닫음'}</b></li>`; }).join('');
    html = `<p class="run-when">${PERMITS.asOf} · 지금</p><h2 class="run-end" data-on="${on}">${on ? '<b>내 가게에 불이 켜져 있습니다</b>' : R.out.years ? `문을 연 지 ${R.out.years}년 안에 문을 닫았습니다` : '지금까지 버티지 못하고 문을 닫았습니다'}</h2>`
      + `<p class="run-fact"><b>기록</b>${R.label}: 지금까지 문을 연 ${num(p.total)}곳 가운데 지금 영업 중인 곳은 ${num(p.alive)}곳(${share(p.alive, p.total, 2)})입니다. 100곳으로 치면 ${p.left}곳입니다.</p>`
      + `<p class="run-me" data-on="${on}">내 가게 자리는 100곳 가운데 ${me}번째${on ? '입니다' : '였습니다'}.</p><h3>내가 고른 것</h3><ol class="run-review">${review}</ol>`
      + `<details class="run-events"><summary>이 조건의 가게가 지나온 해 <small>사건이 있던 해의 폐업 비율(기록)</small></summary><ol class="run-review">${events(R.s).map(r => `<li><span>${r.name}<small>${r.text}${r.prior == null ? '' : `. ${r.before}에는 ${share(r.prior, 1)}`}</small></span><b>${share(r.rate, 1)}</b></li>`).join('')}</ol></details>`
      + '<p class="note">내 가게 자리는 이 게임이 정한 규칙입니다(50번째에서 시작해 가장 좋은 선택이면 8칸 앞으로, 나쁘지 않은 선택이면 2칸 앞으로, 아쉬운 선택이면 8칸 뒤로). 문을 닫은 가게 수는 서울시 인허가 기록이고, 폐업 이유의 순서는 ' + WHY_SOURCE + '에서 왔습니다. 내 가게가 그 안에 드는지는 게임이며 실제 생존 확률이 아닙니다.</p>'
      + '<p class="life-actions"><button type="button" class="primary" data-again>같은 조건으로 다시 열기</button><button type="button" class="secondary" data-home>조건 바꾸기</button></p>'
      + `<section class="next">${PROMO}</section>`;
  }
  $('run-next').hidden = last; $('run-page').innerHTML = html; links($('run-page')); wrapNumbers($('run-page'));
  if (turn && !calm) { $('run-page').classList.remove('turn'); void $('run-page').offsetWidth; $('run-page').classList.add('turn'); }
}
$('run-go').onclick = openRun;
$('run-next').onclick = () => {
  R.at = R.out ? R.list.length - 1 : R.at + 1; toTop(); paintRun();
};
$('run-page').onclick = e => {
  const bt = e.target.closest('button'); if (!bt) return;
  if (bt.dataset.gate !== undefined) return gate();
  if (bt.dataset.again !== undefined) return openRun();
  if (bt.dataset.home !== undefined) return home();
  const i = bt.dataset.pick, st = R.list[R.at].step; if (i === undefined || R.picks[st.id] != null) return;
  const o = st.options[+i]; R.picks[st.id] = +i; R.moves.push(o.move); if (o.lv) R.set[o.lv[0]] = o.lv[1]; R.crowd = o.crowd;
  paintRun(false); $('run-page').querySelector('.run-result').scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
};

// ── N번의 도전(무료): 서울 외식업 인허가 기록 한 건이 무작위로 내 가게가 된다. 번호가 같으면 같은 가게다. 지난 번호 열 개를 이 기기에 둔다.
// 문을 연 해부터 한 줄씩 재생하고(연도가 올라가고 창이 한 해씩 켜진다), 어떻게 됐는지는 끝에 나온다. 카드와 통계도 끝난 뒤에 보인다.
const PAST = 'ois-life-1', SHARE_URL = 'https://openinseoul.foodtrend.news/'; // SHARE_URL: 공개 주소(12/11 공개). 공유 글 끝에 '주소?s=번호'가 붙고, 그 주소로 들어오면 같은 가게가 열린다.
let past = [], life = null, tale = null, ended = false, reel = null, stage = [-1, false];
const reelRoom = (crowd = stage[0], shut = stage[1]) => { stage = [crowd, shut]; $('reel-rent').hidden = !shut; mount3d($('reel-room'), {}, crowd, () => document.body.dataset.tab === 'auto' && !!life); }; // 장마다 손님 수가 달라지고, 문을 닫으면 '임대'가 붙는다
try { past = (JSON.parse(localStorage.getItem(PAST)) || []).filter(n => Number.isInteger(n) && n >= 1 && n <= N).slice(0, 10); } catch { /* 저장이 막힌 브라우저 */ }
async function openLife(n = 1 + Math.floor(Math.random() * N), seen = false) { // seen: 전에 본 가게는 재생 없이 결말부터 보여 준다
  life = store(n); tale = story(life); ended = false;
  past = [n, ...past.filter(x => x !== n)].slice(0, 10);
  try { localStorage.setItem(PAST, JSON.stringify(past)); } catch { /* 이번 접속 동안만 기억한다 */ }
  $('auto-note').textContent = '카드를 인스타그램이나 카카오톡에 올려 서로 견줘 보세요. 가게 번호가 같으면 같은 가게가 나옵니다.';
  await paintLife(); playLife(seen);
}
async function paintLife() {
  const done = !!life && ended;
  document.body.dataset.life = !life ? 'idle' : done ? 'done' : 'play'; $('reel').hidden = !life;
  await Promise.all([document.fonts.load('700 100px Pretendard'), document.fonts.load('400 30px Pretendard')]).catch(() => {}); // 카드에 쓰는 글꼴을 먼저 읽는다
  drawCard($('card'), done ? life : null, tale); // 결말 전에는 카드를 비워 둔다
  $('card').setAttribute('aria-label', done ? `${num(life.no)}번째 가게 ‘${life.name}’. ${tale.summary} ${tale.headline}.` : '아직 열지 않은 가게 카드');
  $('auto-line').textContent = done ? `‘${life.name}’: ${tale.headline}.` : '아직 열지 않았습니다.';
  $('auto-go').textContent = life ? '다른 가게 열기' : '가게 열기';
  $('auto-share').hidden = !done; $('auto-save').hidden = !done || !!native; $('life').hidden = !done;
  $('auto-past-wrap').hidden = !past.length;
  $('auto-past').innerHTML = past.filter(n => done || n !== life?.no).map(n => { const s = store(n); return `<li><button type="button" data-seed="${n}"><span>${s.oy}년 ${s.gu} ${s.kindName}</span><b>${s.alive ? '영업 중' : s.lost ? '폐업' : `${s.cy}년 폐업`}</b></button></li>`; }).join('');
  if (!life) return;
  $('life-no').textContent = `기록 No. ${num(life.no)} / ${num(N)}`; $('life-name').textContent = life.name; $('life-sum').textContent = `${tale.summary} ${tale.headline}.`;
  $('life-time').innerHTML = tale.timeline.map(([when, what], i, all) => `<li${i === all.length - 1 ? ` class="${life.alive ? 'on' : 'off'}"` : ''}><b>${when}</b><span>${what}</span></li>`).join('');
  $('life-chapters').innerHTML = tale.chapters.map(([mark, title, lines]) => `<section class="chapter"><h3><i>${mark}</i>${title}</h3>${lines.map(t => `<p>${t}</p>`).join('')}</section>`).join('');
  $('life-stats').innerHTML = tale.stats.map(t => `<li>${t}</li>`).join('');
  $('life-facts').innerHTML = tale.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('life-reflect').textContent = tale.reflect;
}
// 재생: 한 줄씩 나오고, 줄마다 연도가 올라가며 창이 켜진다. 움직임을 줄인 기기에서는 스스로 넘어가지 않고 '다음 장'을 눌러 한 장씩 본다.
const press = (id, on) => $(id).setAttribute('aria-pressed', on);
function playLife(seen) {
  clearTimeout(reel?.timer); clearInterval(reel?.tick);
  const span = NOW - life.oy + 1;
  reel = { list: scenes(life, tale), i: -1, year: life.oy, span, cells: Math.min(span, 60), timer: 0, tick: 0, paused: false, fast: false };
  $('reel-no').textContent = `기록 No. ${num(life.no)} / ${num(N)} · ${life.gu} · ${life.kindName}`;
  $('reel-windows').innerHTML = '<i></i>'.repeat(reel.cells); $('reel-end').hidden = true; $('reel-ctl').hidden = false; $('reel').dataset.end = '';
  press('reel-pause', false); press('reel-fast', false); $('reel-pause').textContent = '멈춤'; $('reel-pause').hidden = $('reel-fast').hidden = calm; $('reel-step').textContent = calm ? '다음 장' : '다음 줄';
  paintYear(life.oy);
  if (seen) return skipLife();
  stepLife(); $('reel').scrollIntoView({ block: 'start' });
}
function paintYear(y) {
  $('reel-year').textContent = y; const age = y - life.oy;
  $('reel-age').textContent = age ? `문을 연 지 ${age}년` : `${life.oy}년 ${life.om}월, 문을 엽니다`;
  const lit = Math.ceil((age + 1) / reel.span * reel.cells); [...$('reel-windows').children].forEach((el, i) => el.classList.toggle('on', i < lit));
}
function setYear(y) { // 연도를 한 해씩 올린다
  clearInterval(reel.tick); if (calm || y - reel.year > 40) { reel.year = y; return paintYear(y); }
  reel.tick = setInterval(() => { if (reel.year >= y) return clearInterval(reel.tick); paintYear(++reel.year); }, Math.max(30, Math.min(140, 900 / (y - reel.year || 1))));
}
function stepLife() {
  clearTimeout(reel.timer); const { list } = reel; if (reel.i >= list.length - 1) return endLife();
  do {
    const prev = list[reel.i], sc = list[++reel.i];
    if (prev?.c !== sc.c) { // 새 장: 한 화면을 새로 채운다
      $('reel-mark').textContent = sc.mark; $('reel-title').textContent = sc.title; $('reel-lines').innerHTML = '';
      [...$('reel-dots').children].forEach((li, k) => { li.className = k < sc.c ? 'done' : k === sc.c ? 'now' : ''; });
      if (!calm) { $('reel-page').classList.remove('turn'); void $('reel-page').offsetWidth; $('reel-page').classList.add('turn'); }
      reelRoom([1, 5, 2, life.alive ? 4 : 1][sc.c]);
    }
    const line = document.createElement('p'); line.textContent = sc.text; $('reel-lines').append(line); wrapNumbers(line); setYear(sc.year);
    if (!calm && !reel.paused && line.getBoundingClientRect().bottom > innerHeight - 90) line.scrollIntoView({ block: 'end', behavior: 'smooth' });
  } while (calm && reel.i < list.length - 1 && list[reel.i + 1].c === list[reel.i].c); // 움직임을 줄인 기기: 한 장을 한꺼번에
  const sc = list[reel.i], turn = list[reel.i + 1]?.c !== sc.c;
  if (!calm && !reel.paused) reel.timer = setTimeout(stepLife, (Math.min(3600, 1000 + sc.text.length * 45) + (turn ? 900 : 0)) / (reel.fast ? 3 : 1));
}
function skipLife() { reel.paused = true; while (reel.i < reel.list.length - 1) stepLife(); endLife(); }
async function endLife() {
  if (ended) return; ended = true; clearTimeout(reel.timer); clearInterval(reel.tick);
  const end = life.alive ? NOW : life.lost ? life.oy : life.cy; reel.year = end; paintYear(end);
  $('reel-ctl').hidden = true; $('reel').dataset.end = life.alive ? 'on' : 'off'; // 켜진 채 남거나(영업 중), 창이 차례로 꺼진다(폐업)
  $('reel-age').textContent = life.alive ? `${NOW}년, 지금` : life.lost ? '날짜가 기록에 없습니다' : `${life.cy}년 ${life.cm}월`;
  $('reel-end-when').textContent = life.alive ? '지금도 영업 중' : '폐업'; $('reel-end-line').innerHTML = `<b>${tale.headline}</b>`; $('reel-end-sum').textContent = `‘${life.name}’. ${tale.summary}`;
  $('reel-end').hidden = false; wrapNumbers($('reel-end')); reelRoom(life.alive ? 4 : 0, !life.alive);
  await paintLife();
  (reel.paused && reel.i ? $('reel') : $('reel-end')).scrollIntoView({ block: reel.paused ? 'start' : 'center', behavior: calm ? 'auto' : 'smooth' }); // 끝까지 본 사람에게는 결말을, 건너뛴 사람에게는 처음부터 보여 준다
}
$('reel-pause').onclick = () => { reel.paused = !reel.paused; press('reel-pause', reel.paused); $('reel-pause').textContent = reel.paused ? '이어 보기' : '멈춤'; if (reel.paused) clearTimeout(reel.timer); else stepLife(); };
$('reel-fast').onclick = () => { reel.fast = !reel.fast; press('reel-fast', reel.fast); if (!reel.paused) stepLife(); };
$('reel-step').onclick = $('reel-page').onclick = () => { if (reel && !ended) stepLife(); };
$('reel-skip').onclick = skipLife;
$('to-levels').onclick = () => tab('levels');
const shareLine = () => shareText(life, tale, SHARE_URL && `${SHARE_URL}?s=${life.no}`);
function saveCard() {
  $('card').toBlob(blob => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `open-in-seoul-${life.no}.png` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    $('auto-note').textContent = '카드를 이미지로 저장했습니다. 인스타그램이나 카카오톡에 올려 보세요.';
  }, 'image/png');
}
$('auto-share').onclick = $('life-share').onclick = async () => {
  if (native) return window.webkit.messageHandlers.share?.postMessage({ image: $('card').toDataURL('image/png'), text: shareLine() }); // 앱: 기기의 공유 창(app/App.swift)
  const blob = await new Promise(done => $('card').toBlob(done, 'image/png')), file = new File([blob], `open-in-seoul-${life.no}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], text: shareLine() }).catch(() => {}); // 고르다 닫아도 그대로 둔다
  saveCard(); // 공유 창이 없는 브라우저에서는 이미지를 저장한다
};
$('auto-save').onclick = saveCard;
$('auto-go').onclick = $('life-again').onclick = () => openLife();
$('auto-past').onclick = e => { const n = e.target.closest('button')?.dataset.seed; if (n) openLife(+n, true); };

// 화면 곳곳의 총 가게 수와 기준일, 무료·프로 안내
document.querySelectorAll('.n-total').forEach(el => { el.textContent = num(N); }); document.querySelectorAll('.n-tries').forEach(el => { el.textContent = TRIES; }); document.querySelectorAll('.n-where').forEach(el => { el.textContent = WHERE; }); document.querySelectorAll('.gg-only').forEach(el => { el.hidden = PERMITS.gus.length <= SEOUL; }); document.querySelectorAll('.as-of').forEach(el => { el.textContent = PERMITS.asOf; });
$('help-free').textContent = `OPEN IN SEOUL의 선택 ${STEPS.length}개와 위기 네 번, ${TRIES}번의 도전, 레벨 1~${FREE}, AI 수업 ${IN_GAME}개, 내 창업 계산기의 예시 화면은 무료입니다. PRO를 한 번 열면 ${PRO_LV}${noCalc ? '' : '내 창업 계산기에 내 숫자 넣기, '}인테리어 ${SKINS.length}가지, 자유 플레이가 함께 열립니다.`;
if (!(isPro() && noCalc)) $('calc-note').textContent = noCalc ? `계산기에 내 숫자 넣기는 iOS·Mac 앱에서만 됩니다(앱은 준비 중). 웹에서 PRO를 열면 ${PRO_LV}인테리어 ${SKINS.length}가지와 자유 플레이가 열립니다.` : `PRO를 한 번 열면 계산기에 내 숫자 넣기, ${PRO_LV}인테리어 ${SKINS.length}가지, 자유 플레이가 함께 열립니다.`;
paintSkins();
$('logo').innerHTML = logoSVG(); home();
const linked = +new URLSearchParams(location.search).get('s'); // 공유받은 주소: 같은 번호의 가게를 바로 연다
if (Number.isInteger(linked) && linked >= 1 && linked <= N) { tab('auto'); openLife(linked); }
