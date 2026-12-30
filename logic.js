// Tiszta játéklogika, böngésző nélkül is tesztelhető.

const RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * A telefon helyzete a W3C DeviceOrientation szögekből.
 * pitch: a kijelző dőlése fokban. 0 = függőleges (homlokon), +90 = plafon felé, -90 = padló felé.
 * right: mennyire néz felfelé a készülék jobb oldala (-1..1). Fekve tartva ±1 közeli.
 * Mindkettő független attól, hogy a játékos melyik irányba fordítva tartja a telefont.
 */
export function pose(beta, gamma) {
  const b = beta * RAD;
  const g = gamma * RAD;
  return {
    pitch: Math.asin(clamp(Math.cos(b) * Math.cos(g), -1, 1)) / RAD,
    right: -Math.cos(b) * Math.sin(g),
  };
}

const TRIGGER = { low: 50, normal: 38, high: 28 };

/** Döntésfigyelő: egy döntés egy jelzés, és csak visszaegyenesedés után jöhet a következő. */
export class TiltDetector {
  constructor(sensitivity = 'normal') {
    this.trigger = TRIGGER[sensitivity] ?? TRIGGER.normal;
    this.release = this.trigger * 0.5;
    this.base = 0;
    this.reset();
  }

  reset() {
    this.tilted = false;
    this.candidate = null;
    this.since = 0;
  }

  /** A homlok természetes dőlése eltér, ezért a kör elején mért helyzet az alap. */
  calibrate(pitch) {
    this.base = clamp(pitch, -18, 18);
    this.reset();
  }

  /** @returns {'correct'|'pass'|'level'|null} */
  update(pitch, now) {
    const rel = pitch - this.base;
    let next = null;
    if (!this.tilted && rel <= -this.trigger) next = 'correct';
    else if (!this.tilted && rel >= this.trigger) next = 'pass';
    else if (this.tilted && Math.abs(rel) <= this.release) next = 'level';

    if (!next) {
      this.candidate = null;
      return null;
    }
    if (this.candidate !== next) {
      this.candidate = next;
      this.since = now;
      return null;
    }
    if (now - this.since < 60) return null;
    this.candidate = null;
    this.tilted = next !== 'level';
    return next;
  }
}

export function shuffle(items, rng = Math.random) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** level: 0 könnyű, 1 közepes, 2 nehéz, 'mix' mind. */
export function wordPool(deck, level) {
  const levels = level === 'mix' ? [0, 1, 2] : [level];
  const seen = new Set();
  const out = [];
  for (const l of levels) {
    for (const word of deck.words[l] ?? []) {
      if (seen.has(word)) continue;
      seen.add(word);
      out.push({ word, level: l });
    }
  }
  return out;
}

/** Először a még nem látott szavak jönnek; ha elfogytak, újrakezdi az egészet. */
export function buildQueue(pool, seenWords, rng = Math.random) {
  const seen = new Set(seenWords);
  const fresh = pool.filter((c) => !seen.has(c.word));
  const used = pool.filter((c) => seen.has(c.word));
  return { queue: [...shuffle(fresh, rng), ...shuffle(used, rng)], fresh: fresh.length };
}

export const scoreOf = (cards) => cards.filter((c) => c.result === 'correct').length;

export function newMatch(names, rounds) {
  return { teams: names.map((name) => ({ name, score: 0 })), rounds, turn: 0 };
}
export const currentTeam = (m) => m.turn % m.teams.length;
export const currentRound = (m) => Math.floor(m.turn / m.teams.length) + 1;
export const matchOver = (m) => m.turn >= m.teams.length * m.rounds;
export function addTurn(m, points) {
  const i = currentTeam(m);
  return {
    ...m,
    turn: m.turn + 1,
    teams: m.teams.map((t, k) => (k === i ? { ...t, score: t.score + points } : t)),
  };
}
export function winners(m) {
  const top = Math.max(...m.teams.map((t) => t.score));
  return m.teams.filter((t) => t.score === top);
}

/** Saját pakli szövegdobozából: soronként vagy vesszővel elválasztott szavak, ismétlés nélkül. */
export function parseWords(text) {
  const seen = new Set();
  const out = [];
  const separator = text.includes('\n') ? /\n/ : /[\n,;]/;
  for (const raw of text.split(separator)) {
    const w = raw.replace(/\s+/g, ' ').trim().slice(0, 80);
    const key = w.toLocaleLowerCase('hu');
    if (!w || seen.has(key)) continue;
    seen.add(key);
    out.push(w);
  }
  return out;
}

/** Kereséshez: kisbetű, ékezet nélkül. */
export const fold = (s) => s.toLocaleLowerCase('hu').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
