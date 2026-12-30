import { DECKS, GROUPS, MODES } from './decks.js';
import {
  pose, TiltDetector, wordPool, buildQueue, scoreOf, newMatch, currentTeam, currentRound, matchOver,
  addTurn, winners, parseWords, fold,
} from './logic.js';
import { play, setSound, unlock } from './sound.js';
import { canRecord, createRecorder } from './recorder.js';

const $ = (s, root = document) => root.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

// ---------- Mentett állapot ----------
const KEY = 'homlokra.v1';
const DEFAULTS = {
  settings: { time: 60, level: 'mix', sound: true, control: 'tilt', sensitivity: 'normal', video: false },
  fav: [], seen: {}, custom: [], match: null, teams: false, names: ['Pirosak', 'Kékek'], rounds: 3, noInstall: false,
};
const state = structuredClone(DEFAULTS);
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  Object.assign(state, saved, { settings: { ...DEFAULTS.settings, ...saved.settings } });
} catch { /* sérült mentésnél az alapállapot marad */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* privát mód */ } };
setSound(state.settings.sound);

const LEVELS = [[0, 'Könnyű'], [1, 'Közepes'], [2, 'Nehéz'], ['mix', 'Vegyes']];
const TIMES = [30, 60, 90, 120];
const ui = { filter: 'all', query: '', round: null, last: null, videoUrl: null };

const customDeck = (c) => ({ ...c, group: 'sajat', mode: c.mode || 'describe', desc: 'Saját pakli', words: [c.words], custom: true });
const mixDeck = () => ({
  id: 'mix', name: 'Mindent bele', emoji: '🎲', group: 'mix', mode: 'describe',
  desc: 'Minden körülírós téma egy pakliban.',
  words: [0, 1, 2].map((l) => DECKS.filter((d) => d.mode === 'describe').flatMap((d) => d.words[l])),
});
const allDecks = () => [mixDeck(), ...state.custom.map(customDeck), ...DECKS];
const findDeck = (id) => allDecks().find((d) => d.id === id);

// ---------- Kezdőlap ----------
const EYES = '<span class="eyes" aria-hidden="true"><i></i><i></i></span>';

function tile(d, hero = false) {
  const fav = state.fav.includes(d.id);
  return `<div class="tile g-${d.group}${hero ? ' hero' : ''}">
    <button data-act="deck" data-id="${esc(d.id)}"><span class="card"><span class="emoji">${esc(d.emoji)}</span>
      <span class="name">${esc(d.name)}${hero ? `<small>${esc(d.desc)}</small>` : ''}</span></span>${EYES}</button>
    ${hero ? '' : `<button class="fav" data-act="fav" data-id="${esc(d.id)}" aria-pressed="${fav}" aria-label="${esc(d.name)} kedvencnek">${fav ? '★' : '☆'}</button>`}
  </div>`;
}

function renderDecks() {
  const q = fold(ui.query.trim());
  const decks = allDecks();
  const match = (d) => !q || fold(`${d.name} ${d.desc} ${MODES[d.mode].name}`).includes(q) || d.words.some((l) => l.some((w) => fold(w).includes(q)));
  const grid = (items) => `<div class="grid">${items.join('')}</div>`;
  let html = '';
  if (q) {
    const hits = decks.filter((d) => d.id !== 'mix' && match(d));
    html = hits.length ? grid(hits.map((d) => tile(d)))
      : '<p class="empty">Nincs ilyen téma vagy szó. Készíts belőle saját paklit a lista alján!</p>';
  } else {
    const own = state.custom.map(customDeck);
    const newTile = '<div class="tile g-sajat"><button data-act="edit"><span class="card"><span class="emoji">✏️</span><span class="name">Új saját pakli</span></span><span class="eyes" aria-hidden="true"><i></i><i></i></span></button></div>';
    if (ui.filter === 'all') html += grid([tile(decks[0], true)]).replace('class="grid"', 'class="grid" style="margin-top:8px"');
    if (ui.filter === 'fav') {
      const favs = decks.filter((d) => state.fav.includes(d.id));
      html += favs.length ? grid(favs.map((d) => tile(d))) : '<p class="empty">Még nincs kedvenced. Koppints egy pakli csillagára!</p>';
    }
    for (const g of GROUPS) {
      if (ui.filter !== 'all' && ui.filter !== g.id) continue;
      html += `<h2 class="group">${g.name}</h2>${grid(DECKS.filter((d) => d.group === g.id).map((d) => tile(d)))}`;
    }
    if (ui.filter === 'all' || ui.filter === 'sajat') html += `<h2 class="group">Saját paklik</h2>${grid([...own.map((d) => tile(d)), newTile])}`;
  }
  $('#decks').innerHTML = html;
}

function renderChips() {
  const chips = [['all', 'Mind'], ['fav', '★ Kedvencek'], ...GROUPS.map((g) => [g.id, g.name]), ['sajat', 'Saját']];
  $('#chips').innerHTML = chips.map(([id, name]) => `<button data-act="filter" data-id="${id}" aria-pressed="${ui.filter === id}">${name}</button>`).join('');
}

const scoresHtml = (m) => `<ul class="scores">${m.teams.map((t, i) => `<li class="${!matchOver(m) && i === currentTeam(m) ? 'on' : ''}"><span>${esc(t.name)}</span><b>${t.score}</b></li>`).join('')}</ul>`;

function renderMatch() {
  const m = state.match;
  $('#match').innerHTML = `<div class="seg">
      <button data-act="mode" data-id="solo" aria-pressed="${!state.teams}">Gyors kör</button>
      <button data-act="mode" data-id="teams" aria-pressed="${state.teams}">Csapatjáték</button></div>
    ${state.teams && m ? `<div class="board">
      <p class="turn">${esc(m.teams[currentTeam(m)].name)} következik</p>
      <p class="meta">${currentRound(m)}/${m.rounds}. kör. Válasszatok témát!</p>${scoresHtml(m)}
      <div class="links"><button class="link" data-act="teamSetup">Új meccs</button></div></div>` : ''}`;
}

const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const SHARE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-label="Megosztás ikon"><path d="M12 15V3m0 0L8 7m4-4 4 4M7 11H5v10h14V11h-2"/></svg>';
function renderInstall() {
  $('#install').innerHTML = isIOS() && !standalone() && !state.noInstall
    ? `<p>Legyen rendes app: koppints a Megosztás ${SHARE} gombra, majd a <b>Főképernyőhöz adás</b> pontra.</p><button data-act="noInstall">Kösz, tudom</button>` : '';
}

function renderHome() { renderInstall(); renderMatch(); renderChips(); renderDecks(); }

// ---------- Alsó lapok ----------
const sheet = $('#sheet');
let onSheetClose = null;
function openSheet(html, onClose = null) {
  onSheetClose = onClose;
  $('#sheetBody').innerHTML = html;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
function closeSheet() { if (sheet.open) sheet.close(); }
sheet.addEventListener('close', () => {
  const cb = onSheetClose;
  onSheetClose = null;
  if (ui.videoUrl) { URL.revokeObjectURL(ui.videoUrl); ui.videoUrl = null; }
  cb?.();
});
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });
const head = (title, emoji = '') => `<div class="sheet-head">${emoji ? `<span class="emoji">${esc(emoji)}</span>` : ''}<h2>${esc(title)}</h2><button class="close" data-act="close" aria-label="Bezárás">✕</button></div>`;
const seg = (act, options, value) => `<div class="seg">${options.map(([v, label, sub]) => `<button data-act="${act}" data-id="${v}" aria-pressed="${String(v) === String(value)}">${label}${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>`;

const seg2 = (...a) => seg(...a).replace('class="seg"', 'class="seg two"');

function deckSheet(id) {
  const d = findDeck(id);
  if (!d) return;
  const { level, time } = state.settings;
  const pool = wordPool(d, d.custom ? 0 : level);
  const { fresh } = buildQueue(pool, state.seen[d.id] || []);
  const m = state.teams && state.match;
  openSheet(`${head(d.name, d.emoji)}
    <p>${esc(d.desc)}</p>
    <p class="how"><b>${MODES[d.mode].name}.</b> ${MODES[d.mode].rule}</p>
    ${d.custom ? '' : `<div class="field"><h3>Nehézség</h3>${seg('level', LEVELS, level)}</div>`}
    <div class="field"><h3>Idő</h3>${seg('time', TIMES.map((t) => [t, `${t} mp`]), time)}</div>
    <p class="note">${fresh ? `${fresh} még nem látott szó ebből a pakliból.` : 'Minden szót láttatok már, elölről kezdődik.'}</p>
    <button class="btn go" data-act="start" data-id="${esc(d.id)}">${m ? `Indulhat: ${esc(m.teams[currentTeam(m)].name)}` : 'Indulhat a kör'}</button>
    ${d.custom ? `<div class="stack"><button class="btn line" data-act="edit" data-id="${esc(d.id)}">Szavak szerkesztése</button></div>` : ''}`);
  $('#sheetBody').dataset.deck = d.id;
}

function settingsSheet() {
  const s = state.settings;
  const on = [['true', 'Be'], ['false', 'Ki']];
  openSheet(`${head('Beállítások')}
    <div class="field"><h3>Hang</h3>${seg('set-sound', on, s.sound)}<p class="note">A néma kapcsoló az iPhone oldalán ezt is elhallgattatja.</p></div>
    <div class="field"><h3>Irányítás</h3>${seg('set-control', [['tilt', 'Döntés'], ['touch', 'Gombok']], s.control)}</div>
    <div class="field"><h3>Mekkora döntés kell?</h3>${seg('set-sensitivity', [['high', 'Kicsi'], ['normal', 'Közepes'], ['low', 'Nagy']], s.sensitivity)}<p class="note">Ha magától lép, válaszd a nagyot. Ha nem érzékeli, a kicsit.</p></div>
    ${canRecord() ? `<div class="field"><h3>Videó a körről (kísérleti)</h3>${seg('set-video', on, s.video)}<p class="note">Az előlapi kamera a magyarázókat veszi. A videó a telefonon marad, a kör végén mentheted.</p></div>` : ''}
    <div class="stack"><button class="btn line" data-act="resetSeen">Látott szavak törlése</button></div>`);
}

function rulesSheet() {
  openSheet(`${head('Így játsszátok')}<div class="rules">
    <ol><li>Válasszatok témát, nehézséget és időt.</li>
    <li>A kitaláló fekve a homlokára teszi a telefont, a kijelző a többiek felé néz.</li>
    <li>A többiek magyarázzák a szót, ő kitalálja.</li></ol>
    <table><tr><td>Eltalálta</td><td>Döntse a telefont a <b>padló</b> felé. A kijelző zöld lesz.</td></tr>
    <tr><td>Passz</td><td>Döntse a <b>plafon</b> felé. A kijelző narancs lesz.</td></tr>
    <tr><td>Következő szó</td><td>Akkor jön, amikor újra egyenesen tartja.</td></tr></table>
    <h3>Pontozás</h3><p>Minden eltalált szó 1 pont. A passz nem ér semmit, de nem is von le. A kör végén a listában javíthattok, ha rosszul döntött valaki.</p>
    <h3>Mit nem ér?</h3><ul><li>Kimondani a szót, a részét vagy a ragozott alakját.</li><li>Betűzni, rímelni, más nyelvre lefordítani.</li><li>Mutogatásnál beszélni, tátogni vagy tárgyra mutatni.</li></ul>
    <h3>Játékmódok</h3><table>${Object.values(MODES).map((m) => `<tr><td>${m.name}</td><td>${m.rule}</td></tr>`).join('')}</table>
    <h3>Mutogatós jelek</h3><table>
    <tr><td>Felmutatott ujjak</td><td>Ennyi szóból áll a megfejtés.</td></tr>
    <tr><td>Ujjak az alkaron</td><td>Ennyi szótagos a szó.</td></tr>
    <tr><td>Fül megfogása</td><td>Hasonlóan hangzik.</td></tr>
    <tr><td>Hívogató kéz</td><td>Közel jársz, folytasd!</td></tr>
    <tr><td>Orr megérintése</td><td>Pontosan ez az!</td></tr></table>
    <h3>Csapatjáték</h3><p>2–4 csapat felváltva játszik, minden körben más legyen a kitaláló. A beállított körök után a legtöbb pont nyer.</p>
    <h3>Más változatok</h3><ul><li><b>Fordítva:</b> egy ember mutogat, az egész társaság találgat.</li><li><b>Egyszavas:</b> minden magyarázó csak egy szót mondhat.</li><li><b>Láncban:</b> szavanként más magyaráz.</li></ul>
    </div>`);
}

function teamSheet(count = state.names.length) {
  const fallback = ['Pirosak', 'Kékek', 'Zöldek', 'Sárgák'];
  const names = Array.from({ length: count }, (_, i) => state.names[i] || fallback[i]);
  openSheet(`${head('Új csapatmeccs')}
    <div class="field"><h3>Hány csapat?</h3>${seg('teamCount', [2, 3, 4].map((n) => [n, n]), count)}</div>
    <div class="field"><h3>Csapatnevek</h3><div style="display:grid;gap:8px">${names.map((n, i) => `<input type="text" class="teamName" maxlength="18" value="${esc(n)}" aria-label="${i + 1}. csapat neve">`).join('')}</div></div>
    <div class="field"><h3>Hány kör csapatonként?</h3>${seg('rounds', [1, 2, 3, 5].map((n) => [n, n]), state.rounds)}</div>
    <button class="btn go" data-act="teamStart">Meccs indítása</button>`, () => {
    if (!state.match) { state.teams = false; save(); }
    renderMatch();
  });
}
const readNames = () => [...document.querySelectorAll('.teamName')].map((el) => el.value.trim());

function editSheet(id) {
  const c = state.custom.find((x) => x.id === id) || { id: '', name: '', emoji: '🎯', words: [], mode: 'describe' };
  openSheet(`${head(id ? 'Pakli szerkesztése' : 'Új saját pakli')}
    <div class="field" style="display:grid;grid-template-columns:78px 1fr;gap:10px">
      <input type="text" id="edEmoji" maxlength="8" value="${esc(c.emoji)}" aria-label="Emoji" style="text-align:center">
      <input type="text" id="edName" maxlength="40" value="${esc(c.name)}" placeholder="Pakli neve" aria-label="Pakli neve"></div>
    <div class="field"><h3>Játékmód</h3>${seg2('edMode', Object.entries(MODES).map(([k, m]) => [k, m.name]), c.mode)}</div>
    <div class="field"><label for="edWords">Szavak, soronként egy</label>
      <textarea id="edWords" rows="9" placeholder="Pista bácsi&#10;a tavalyi nyaralás&#10;Zsuzsi autója">${esc(c.words.join('\n'))}</textarea></div>
    <div class="stack"><button class="btn" data-act="edSave" data-id="${esc(c.id)}">Mentés</button>
    ${id ? `<button class="btn danger" data-act="edDelete" data-id="${esc(c.id)}">Pakli törlése</button>` : ''}</div>`);
}

function resultSheet() {
  const r = ui.last;
  const score = scoreOf(r.cards);
  const m = r.team;
  const verdict = score === 0 ? 'Előfordul a legjobbakkal is.' : score < 5 ? 'Bemelegítésnek jó volt.' : score < 10 ? 'Ez már szép kör!' : 'Gondolatolvasás!';
  const label = { correct: 'Megvan', pass: 'Passz', missed: 'Lejárt' };
  openSheet(`${head(m ? state.match.teams[currentTeam(state.match)].name : r.deck.name, r.deck.emoji)}
    <div class="result-top"><span class="big">${score}</span><p>pont<br>${verdict}</p></div>
    <p class="note">Rossz helyre került valami? Koppints rá, és átvált.</p>
    <ul class="cards">${r.cards.map((c, i) => `<li><button class="${c.result}" data-act="flip" data-id="${i}"><span>${esc(c.word)}</span><span class="mark">${label[c.result]}</span></button></li>`).join('') || '<li class="empty">Ebben a körben nem jött elő szó.</li>'}</ul>
    ${r.video ? `<video controls playsinline src="${ui.videoUrl ??= URL.createObjectURL(r.video)}"></video><div class="stack"><button class="btn line" data-act="saveVideo">Videó mentése vagy küldése</button></div>` : ''}
    <div class="stack">${m ? '<button class="btn" data-act="commit">Pontok beírása</button>'
    : `<button class="btn" data-act="again">Még egy kör</button><button class="btn line" data-act="close">Másik téma</button>`}</div>`,
  () => { if (r.team && !r.committed) commitTurn(false); ui.last = null; });
}

function commitTurn(show = true) {
  const r = ui.last;
  if (!r || r.committed) return;
  r.committed = true;
  state.match = addTurn(state.match, scoreOf(r.cards));
  const m = state.match;
  const over = matchOver(m);
  if (over) { state.match = null; state.teams = false; }
  save();
  renderMatch();
  if (!show && !over) return;
  const win = winners(m);
  const title = over ? (win.length > 1 ? 'Döntetlen!' : `${win[0].name} nyert!`) : 'Állás';
  openSheet(`${head(title, over ? '🏆' : '')}${scoresHtml(m)}
    <div class="stack">${over ? '<button class="btn" data-act="teamSetup">Visszavágó</button>' : ''}
    <button class="btn ${over ? 'line' : ''}" data-act="close">${over ? 'Vissza a témákhoz' : `${esc(m.teams[currentTeam(m)].name)} jön, témaválasztás`}</button></div>`);
}

let toastTimer = 0;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 3400);
}

// ---------- Mozgásérzékelő ----------
const motion = { live: false, pitch: 0, right: 0, at: 0 };
let motionAsked = false;
function onOrientation(e) {
  if (e.beta == null || e.gamma == null) return;
  Object.assign(motion, pose(e.beta, e.gamma), { live: true, at: performance.now() });
  ui.round?.onPose();
}
/** Az engedélykérésnek közvetlenül az érintésből kell indulnia (iOS). */
function requestMotion() {
  if (state.settings.control !== 'tilt') return Promise.resolve('touch');
  const D = window.DeviceOrientationEvent;
  if (!D) return Promise.resolve('none');
  const listen = async () => {
    if (!motionAsked) { window.addEventListener('deviceorientation', onOrientation); motionAsked = true; }
    for (let i = 0; i < 12 && !motion.live; i++) await sleep(80);
    return motion.live ? 'tilt' : 'none';
  };
  if (typeof D.requestPermission !== 'function') return listen();
  return D.requestPermission().then((r) => (r === 'granted' ? listen() : 'denied'), () => 'denied');
}

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on) wakeLock = await navigator.wakeLock?.request('screen');
    else { await wakeLock?.release(); wakeLock = null; }
  } catch { /* régi iOS: a kör ettől még játszható */ }
}

// ---------- Egy kör ----------
const stage = $('#stage');
const wordEl = $('#word');

function fitWord() {
  const box = $('#wordBox');
  const maxH = box.clientHeight;
  const maxW = box.clientWidth;
  if (!maxH) return;
  let lo = 18;
  let hi = 190;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    wordEl.style.fontSize = `${mid}px`;
    if (wordEl.scrollHeight <= maxH && wordEl.scrollWidth <= maxW) lo = mid; else hi = mid - 1;
  }
  wordEl.style.fontSize = `${lo}px`;
}

/** Fekvő színpad akkor is, ha a telefon forgászára miatt az oldal állóban maradt. */
function layoutStage() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const portrait = h > w;
  const r = ui.round;
  if (r && Math.abs(motion.right) > 0.5) r.side = motion.right >= 0 ? 1 : -1;
  const angle = portrait && r?.tilt ? 90 * (r.side || 1) : 0;
  const key = `${w}x${h}@${angle}`;
  if (stage.dataset.key === key) return;
  stage.dataset.key = key;
  stage.style.width = `${angle ? h : w}px`;
  stage.style.height = `${angle ? w : h}px`;
  stage.style.transform = `translate(-50%, -50%) rotate(${angle}deg)`;
  fitWord();
}
window.addEventListener('resize', () => { if (ui.round) layoutStage(); });

class Round {
  constructor(deck, input) {
    const { level, time, sensitivity } = state.settings;
    this.deck = deck;
    this.tilt = input === 'tilt';
    this.lateTilt = input === 'none';
    this.pool = wordPool(deck, deck.custom ? 0 : level);
    this.showLevel = !deck.custom && level === 'mix';
    this.queue = buildQueue(this.pool, state.seen[deck.id] || []).queue;
    this.left = time * 1000;
    this.cards = [];
    this.det = new TiltDetector(sensitivity);
    this.paused = false;
    this.side = 1;
    this.recorder = null;
  }

  phase(name, text, foot = '') {
    this.state = name;
    stage.dataset.phase = name;
    wordEl.textContent = text;
    $('#foot').innerHTML = foot;
    $('#hudInfo').textContent = this.info();
    fitWord();
    if (['word', 'correct', 'pass'].includes(name)) this.recorder?.label({ text: this.card?.word ?? '', phase: name, right: this.side });
  }

  info() {
    if (this.state === 'word') {
      return `${scoreOf(this.cards)} pont${this.showLevel ? `  ·  ${LEVELS[this.card.level][1].toLowerCase()}` : ''}`;
    }
    return ['ready', 'count'].includes(this.state) ? `${this.deck.name}: ${MODES[this.deck.mode].name.toLowerCase()}` : '';
  }

  start() {
    $('#game').hidden = false;
    $('#pausePanel').hidden = true;
    stage.classList.remove('hurry');
    delete stage.dataset.key;
    document.body.classList.add('playing');
    $('meta[name="theme-color"]').content = '#2B3FF2';
    keepAwake(true);
    $('#timer').textContent = Math.ceil(this.left / 1000);
    layoutStage();
    this.ready();
    this.lastTick = performance.now();
    this.loop = () => { this.frame(performance.now()); this.raf = requestAnimationFrame(this.loop); };
    this.raf = requestAnimationFrame(this.loop);
  }

  ready() {
    this.wornSince = 0;
    if (this.tilt) this.phase('ready', 'Tedd a homlokodra!', '<button class="btn" data-act="skipReady">Indítás érintéssel</button>');
    else this.phase('ready', 'Fordítsd a többiek felé!', '<button class="btn" data-act="skipReady">Kezdés</button>');
  }

  onPose() {
    // Az érzékelő első jele késhet: ilyenkor gombos módból még a kezdés előtt visszavált döntésre.
    if (this.lateTilt && this.state === 'ready') {
      this.lateTilt = false;
      this.tilt = true;
      this.ready();
    }
    layoutStage();
    if (this.paused || !this.tilt) return;
    const now = performance.now();
    if (this.state === 'ready') {
      const worn = Math.abs(motion.pitch) < 32 && Math.abs(motion.right) > 0.7;
      if (!worn) this.wornSince = 0;
      else if (!this.wornSince) this.wornSince = now;
      else if (now - this.wornSince > 900) this.countdown();
    } else if (this.state === 'count') {
      this.samples.push(motion.pitch);
    } else if (this.state === 'word') {
      const r = this.det.update(motion.pitch, now);
      if (r === 'correct' || r === 'pass') this.answer(r);
    } else if (this.state === 'correct' || this.state === 'pass') {
      if (this.det.update(motion.pitch, now) === 'level') this.level = true;
    }
  }

  countdown() {
    if (this.state !== 'ready') return;
    this.samples = [];
    this.countLeft = 3;
    this.nextCount = 0;
    this.phase('count', '3', this.tilt ? 'Padló felé: megvan. Plafon felé: passz.' : '');
  }

  frame(now) {
    const dt = Math.min(now - this.lastTick, 1000);
    this.lastTick = now;
    if (this.paused) return;
    if (this.state === 'count') {
      this.nextCount -= dt;
      if (this.nextCount > 0) return;
      if (this.countLeft > 0) {
        this.phase('count', String(this.countLeft), $('#foot').innerHTML);
        play('count');
        this.countLeft -= 1;
        this.nextCount = 850;
        return;
      }
      play('go');
      const tail = this.samples.slice(-25);
      this.det.calibrate(tail.length ? tail.reduce((a, b) => a + b, 0) / tail.length : 0);
      this.recorder?.start();
      this.next();
      return;
    }
    if (!['word', 'correct', 'pass'].includes(this.state)) return;

    const before = Math.ceil(this.left / 1000);
    this.left -= dt;
    const sec = Math.max(0, Math.ceil(this.left / 1000));
    if (sec !== before) {
      $('#timer').textContent = sec;
      stage.classList.toggle('hurry', sec <= 10);
      if (sec > 0 && sec <= 5) play('tick');
    }
    if (this.left <= 0) { this.finish(); return; }
    if (this.state !== 'word') {
      const shown = now - this.answeredAt;
      if (this.tilt ? this.level && shown > 350 : shown > 550) this.next();
    }
  }

  next() {
    if (!this.queue.length) {
      // Rövid pakli egyetlen kör alatt is elfogyhat: elölről, de ne ugyanaz a szó jöjjön kétszer egymás után.
      this.queue = buildQueue(this.pool.filter((c) => c.word !== this.card?.word || this.pool.length === 1), []).queue;
    }
    this.card = this.queue.shift();
    this.markSeen(this.card.word);
    this.level = false;
    this.phase('word', this.card.word, this.tilt ? '' : '<div class="pads"><button class="pad-pass" data-act="ans" data-id="pass">Passz</button><button class="pad-ok" data-act="ans" data-id="correct">Megvan</button></div>');
  }

  markSeen(word) {
    let seen = state.seen[this.deck.id] || [];
    if (!seen.includes(word)) seen = [...seen, word];
    if (this.pool.every((c) => seen.includes(c.word))) {
      const inPool = new Set(this.pool.map((c) => c.word));
      seen = seen.filter((w) => !inPool.has(w));
    }
    state.seen[this.deck.id] = seen;
  }

  answer(result) {
    if (this.state !== 'word' || this.paused) return;
    this.cards.push({ ...this.card, result });
    this.answeredAt = performance.now();
    this.level = false;
    play(result);
    navigator.vibrate?.(result === 'correct' ? 60 : [30, 40, 30]);
    this.phase(result, result === 'correct' ? 'Megvan!' : 'Passz!');
  }

  pause(on) {
    if (this.state === 'over' || this.paused === on) return;
    this.paused = on;
    $('#pausePanel').hidden = !on;
    this.recorder?.pause(on);
    this.lastTick = performance.now();
    this.det.candidate = null;
    this.wornSince = 0;
  }

  async finish() {
    if (this.state === 'over') return;
    if (this.state === 'word') this.cards.push({ ...this.card, result: 'missed' });
    const started = !['ready', 'count'].includes(this.state);
    this.paused = false;
    $('#pausePanel').hidden = true;
    if (started) { play('over'); this.phase('over', 'Lejárt az idő!'); } else this.state = 'over';
    save();
    const [video] = await Promise.all([
      started ? this.recorder?.stop().catch(() => null) : this.recorder?.cancel(),
      sleep(started ? 1500 : 0),
    ]);
    this.leave();
    if (!started) return;
    ui.last = { deck: this.deck, cards: this.cards, video: video || null, team: state.teams && !!state.match, committed: false };
    resultSheet();
  }

  leave() {
    cancelAnimationFrame(this.raf);
    keepAwake(false);
    ui.round = null;
    $('#game').hidden = true;
    document.body.classList.remove('playing');
    $('meta[name="theme-color"]').content = '#FFC400';
    renderHome();
  }
}

const CAMERA_WAIT = 15000;
let starting = false;
async function startRound(id) {
  const deck = findDeck(id);
  if (!deck || starting || ui.round) return;
  starting = true;
  unlock();
  const asked = requestMotion();
  try {
    const input = await asked;
    let recorder = null;
    if (state.settings.video && canRecord()) {
      const btn = $('#sheetBody [data-act="start"], #sheetBody [data-act="again"]');
      if (btn) { btn.disabled = true; btn.textContent = 'Kamera indítása…'; }
      try { recorder = await createRecorder(CAMERA_WAIT); } catch { toast('A kamera nem indult el, a kör videó nélkül megy.'); }
    }
    closeSheet();
    ui.round = new Round(deck, input);
    ui.round.recorder = recorder;
    ui.round.start();
    if (input === 'denied') toast('A mozgásérzékelő nincs engedélyezve, ezért gombokkal megy. Zárd be és nyisd meg újra az appot, majd engedélyezd.');
  } finally { starting = false; }
}

document.addEventListener('visibilitychange', () => {
  if (!ui.round) return;
  if (document.hidden) ui.round.pause(true);
  else keepAwake(true);
});

// ---------- Események ----------
const ACTIONS = {
  close: closeSheet,
  rules: rulesSheet,
  settings: settingsSheet,
  noInstall() { state.noInstall = true; save(); renderInstall(); },
  filter(id) { ui.filter = id; ui.query = ''; $('#search').value = ''; renderChips(); renderDecks(); },
  fav(id) { state.fav = state.fav.includes(id) ? state.fav.filter((x) => x !== id) : [...state.fav, id]; save(); renderDecks(); },
  deck: deckSheet,
  level(id) { state.settings.level = id === 'mix' ? 'mix' : Number(id); save(); deckSheet($('#sheetBody').dataset.deck); },
  time(id) { state.settings.time = Number(id); save(); deckSheet($('#sheetBody').dataset.deck); },
  start: startRound,
  again() { const { id } = ui.last.deck; startRound(id); },
  mode(id) {
    state.teams = id === 'teams';
    save();
    renderMatch();
    if (state.teams && !state.match) teamSheet();
  },
  teamSetup() { teamSheet(); },
  teamCount(id) { state.names = readNames(); teamSheet(Number(id)); },
  rounds(id) { state.rounds = Number(id); const n = readNames(); state.names = n; teamSheet(n.length); },
  teamStart() {
    state.names = readNames().map((n, i) => n || `${i + 1}. csapat`);
    state.match = newMatch(state.names, state.rounds);
    state.teams = true;
    save();
    closeSheet();
    window.scrollTo(0, 0);
  },
  edit: editSheet,
  edMode(id, el) { el.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === el))); },
  edSave(id) {
    const words = parseWords($('#edWords').value);
    const name = $('#edName').value.trim();
    if (!name) { toast('Adj nevet a paklinak.'); $('#edName').focus(); return; }
    if (words.length < 3) { toast('Legalább 3 szó kell a paklihoz.'); $('#edWords').focus(); return; }
    const next = { id: id || `sajat-${Date.now().toString(36)}`, name, emoji: $('#edEmoji').value.trim() || '🎯', words, mode: $('#sheetBody [data-act="edMode"][aria-pressed="true"]').dataset.id };
    state.custom = id ? state.custom.map((c) => (c.id === id ? next : c)) : [...state.custom, next];
    save();
    closeSheet();
    renderDecks();
    toast(`${name}: ${words.length} szó elmentve.`);
  },
  edDelete(id, el) {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Biztos? Koppints még egyszer a törléshez'; return; }
    state.custom = state.custom.filter((c) => c.id !== id);
    state.fav = state.fav.filter((x) => x !== id);
    delete state.seen[id];
    save();
    closeSheet();
    renderDecks();
  },
  resetSeen() { state.seen = {}; save(); toast('Kész, minden szó újra előjöhet.'); },
  flip(id) {
    const c = ui.last.cards[Number(id)];
    c.result = c.result === 'correct' ? 'pass' : 'correct';
    const top = sheet.scrollTop;
    const keep = onSheetClose;
    resultSheet();
    onSheetClose = keep;
    sheet.scrollTop = top;
  },
  commit() { commitTurn(); },
  async saveVideo() {
    const file = ui.last?.video;
    if (!file) return;
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
    Object.assign(document.createElement('a'), { href: ui.videoUrl, download: file.name }).click();
  },
  skipReady() { ui.round?.countdown(); },
  ans(id) { ui.round?.answer(id); },
  resume() { unlock(); ui.round?.pause(false); },
  quit() { ui.round?.finish(); },
};
const SETTERS = {
  sound(v) { state.settings.sound = v === 'true'; setSound(state.settings.sound); if (state.settings.sound) { unlock(); play('correct'); } },
  control(v) { state.settings.control = v; },
  sensitivity(v) { state.settings.sensitivity = v; },
  video(v) { state.settings.video = v === 'true'; },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const { act, id } = el.dataset;
  if (act.startsWith('set-')) { SETTERS[act.slice(4)](id); save(); settingsSheet(); return; }
  ACTIONS[act]?.(id, el);
});
$('#pauseBtn').addEventListener('click', () => ui.round?.pause(true));
$('#search').addEventListener('input', (e) => { ui.query = e.target.value; renderDecks(); });
document.addEventListener('keydown', (e) => {
  const r = ui.round;
  if (!r) return;
  if (e.key === 'ArrowDown') r.answer('correct');
  else if (e.key === 'ArrowUp') r.answer('pass');
  else if (e.key === 'Escape') r.pause(!r.paused);
  else return;
  e.preventDefault();
});

renderHome();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
