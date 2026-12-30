import test from 'node:test';
import assert from 'node:assert/strict';
import { DECKS, GROUPS, MODES } from '../decks.js';
import {
  pose, TiltDetector, wordPool, buildQueue, newMatch, addTurn, currentTeam, currentRound,
  matchOver, winners, parseWords, fold,
} from '../logic.js';

const near = (a, b, eps = 0.5) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('minden pakli ép: egyedi azonosító, ismert csoport és mód, nincs ismétlődő szó', () => {
  assert.equal(new Set(DECKS.map((d) => d.id)).size, DECKS.length);
  for (const d of DECKS) {
    assert.ok(GROUPS.some((g) => g.id === d.group), d.id);
    assert.ok(MODES[d.mode], d.id);
    assert.equal(d.words.length, 3);
    d.words.forEach((w, l) => assert.ok(w.length >= 12, `${d.id} ${l}. szint: ${w.length}`));
    const all = d.words.flat().map(fold);
    const dup = all.filter((w, i) => all.indexOf(w) !== i);
    assert.deepEqual(dup, [], d.id);
  }
});

test('helyzet: homlokon 0°, plafon felé +90°, padló felé -90°, mindkét fekvő irányban', () => {
  near(pose(0, 0).pitch, 90);
  near(pose(180, 0).pitch, -90);
  near(pose(90, 0).pitch, 0);
  for (const g of [-90, 90]) near(pose(0, g).pitch, 0);
  near(pose(0, -90).right, 1, 0.01);
  near(pose(0, 90).right, -1, 0.01);
  // A gamma ±90°-os ugrásánál a dőlés folytonos marad.
  near(pose(0, -88).pitch, 2);
  near(pose(180, 88).pitch, -2);
  assert.ok(pose(180, 88).right > 0.9);
});

const feed = (det, samples) => {
  const out = [];
  samples.forEach((p, i) => { const r = det.update(p, i * 30); if (r) out.push(r); });
  return out;
};
const hold = (p, n = 6) => Array(n).fill(p);

test('döntés: egy mozdulat egy pont, visszaegyenesedés kell a következőhöz', () => {
  const d = new TiltDetector();
  d.calibrate(0);
  assert.deepEqual(feed(d, [...hold(0), ...hold(-60, 30), ...hold(0), ...hold(55), ...hold(3)]),
    ['correct', 'level', 'pass', 'level']);
});

test('döntés: remegés és egyetlen kiugró minta nem számít', () => {
  const d = new TiltDetector();
  d.calibrate(5);
  assert.deepEqual(feed(d, [5, -15, 20, -20, 5, -70, 5, 5, 25, 8]), []);
});

test('döntés: érzékenység és ferde homlok', () => {
  const low = new TiltDetector('low');
  low.calibrate(0);
  assert.deepEqual(feed(low, hold(-42)), []);
  const high = new TiltDetector('high');
  high.calibrate(-12);
  assert.deepEqual(feed(high, hold(-32)), []);
  assert.deepEqual(feed(high, hold(-42)), ['correct']);
});

test('húzás: előbb az új szavak, az ismétlés a végére kerül', () => {
  const pool = wordPool(DECKS[0], 0);
  const seen = pool.slice(0, 15).map((c) => c.word);
  const { queue, fresh } = buildQueue(pool, seen);
  assert.equal(fresh, pool.length - 15);
  assert.equal(queue.length, pool.length);
  assert.ok(queue.slice(0, fresh).every((c) => !seen.includes(c.word)));
  assert.equal(wordPool(DECKS[0], 'mix').length, DECKS[0].words.flat().length);
});

test('csapatmeccs: sorrend, körök, győztes, döntetlen', () => {
  let m = newMatch(['A', 'B'], 2);
  for (const p of [5, 3, 1, 3]) { assert.equal(matchOver(m), false); m = addTurn(m, p); }
  assert.equal(matchOver(m), true);
  assert.deepEqual(winners(m).map((t) => t.name), ['A', 'B']);
  const n = addTurn(newMatch(['A', 'B', 'C'], 2), 4);
  assert.equal(currentTeam(n), 1);
  assert.equal(currentRound(n), 1);
});

test('saját szavak: sorok vagy vesszők, ismétlés és üres sor nélkül', () => {
  assert.deepEqual(parseWords('Alma\n\n körte  fa \nalma\nLassan, de biztosan'), ['Alma', 'körte fa', 'Lassan, de biztosan']);
  assert.deepEqual(parseWords('a, b; c'), ['a', 'b', 'c']);
  assert.equal(fold('Árvíztűrő'), 'arvizturo');
});
