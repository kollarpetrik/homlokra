import { chromium } from 'playwright-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import assert from 'node:assert/strict';
const root = process.argv[2]; const shots = process.argv[3]; let base = process.argv[4];
fs.mkdirSync(shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let srv;
if (!base) {
  srv = http.createServer((q, r) => { let f = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (f.endsWith('/')) f += 'index.html';
    fs.readFile(path.join(root, f), (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain' }); r.end(d); } }); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); base = `http://localhost:${srv.address().port}/`;
}
const launch = () => chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const shared = await launch(); const extra = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
async function open({ w = 390, h = 844, st = {}, perm = null, cam = null } = {}) {
  const b = shared;
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA, locale: 'hu-HU', ...(cam ? { permissions: ['camera'] } : {}) });
  ctx.setDefaultTimeout(12000); const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.addInitScript(([s, pm]) => { if (!localStorage.getItem('homlokra.v1')) localStorage.setItem('homlokra.v1', JSON.stringify(s));
    if (pm) DeviceOrientationEvent.requestPermission = async () => { window.__gesture = navigator.userActivation.isActive; return pm; }; }, [st, perm]);
  // A gépi mikrofonengedély helyett generált hangsáv; a kamera a Chrome tesztkamerája.
  if (cam) await p.addInitScript((c) => { const o = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (q) => { if (c === 'deny') throw new DOMException('x', 'NotAllowedError'); const s = await o({ video: q.video }); const a = new AudioContext(); const d = a.createMediaStreamDestination(); const n = a.createOscillator(); n.connect(d); n.start(); s.addTrack(d.stream.getAudioTracks()[0]); return s; }; }, cam);
  await p.goto(base); await p.waitForSelector('.tile');
  const cdp = await ctx.newCDPSession(p);
  const pose = (beta, gamma) => cdp.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta, gamma });
  const hold = async (beta, gamma, ms = 260) => { const end = Date.now() + ms; let i = 0; while (Date.now() < end) { await pose(beta - (i++ % 2) * 0.4, gamma); await sleep(25); } };
  return { ctx, p, errors, hold, phase: () => p.evaluate(() => document.querySelector('#stage').dataset.phase), word: () => p.textContent('#word') };
}
const S = (o) => ({ settings: { time: 60, level: 0, sound: true, control: 'tilt', sensitivity: 'normal', video: false, ...o } });
// Homlokon, fekve: gamma -88 (jobb oldal felfelé). Padló felé: beta 180, gamma 30. Plafon felé: beta 0, gamma -30.
const UPR = [0, -88], DOWN = [179, 30], UP = [0, -30];
const tests = {
  async 'döntéses kör, forgászárral (álló oldal)'() {
    const t = await open({ st: S({ time: 9 }), perm: 'granted' });
    await t.p.click('[data-act="deck"][data-id="allatok"]'); await t.p.screenshot({ path: `${shots}/sheet.png` });
    const go = t.p.click('[data-act="start"]'); await t.hold(80, 0, 700); await go;
    await t.p.waitForFunction(() => document.querySelector('#stage').dataset.phase === 'ready'); assert.equal(await t.p.evaluate(() => window.__gesture), true);
    await t.hold(80, 0, 1200); assert.equal(await t.phase(), 'ready', 'állóban tartva nem indulhat');
    await t.hold(...UPR, 1300); assert.equal(await t.phase(), 'count');
    assert.match(await t.p.getAttribute('#stage', 'style'), /rotate\(90deg\)/); await t.p.screenshot({ path: `${shots}/count.png` });
    await t.hold(...UPR, 2700); assert.equal(await t.phase(), 'word'); const w1 = await t.word(); await t.p.screenshot({ path: `${shots}/word-portrait.png` });
    await t.hold(...DOWN); assert.equal(await t.phase(), 'correct'); await t.p.screenshot({ path: `${shots}/correct.png` });
    await t.hold(...DOWN, 500); assert.equal(await t.phase(), 'correct', 'lent tartva nem léphet tovább');
    await t.hold(...UPR, 420); assert.equal(await t.phase(), 'word'); const w2 = await t.word(); assert.notEqual(w1, w2);
    await t.hold(...UP); assert.equal(await t.phase(), 'pass'); await t.hold(...UPR, 420); const w3 = await t.word();
    await t.p.waitForSelector('.cards', { timeout: 15000 }); await sleep(300);
    const rows = await t.p.$$eval('.cards button', (els) => els.map((e) => [e.children[0].textContent, e.className]));
    assert.deepEqual(rows, [[w1, 'correct'], [w2, 'pass'], [w3, 'missed']]); assert.equal(await t.p.textContent('.big'), '1');
    await t.p.click('.cards li:nth-child(2) button'); assert.equal(await t.p.textContent('.big'), '2'); await t.p.screenshot({ path: `${shots}/result.png` });
    await t.p.click('[data-act="again"]'); await t.p.waitForFunction(() => !document.querySelector('#game').hidden);
    return t;
  },
  async 'fordított fekvő tartás és fekvő oldal'() {
    const t = await open({ st: S({ time: 30, level: 2 }), perm: 'granted' });
    await t.p.click('[data-id="szolasok"][data-act="deck"]'); const go = t.p.click('[data-act="start"]'); await t.hold(0, 88, 400); await go;
    await t.hold(0, 88, 4300); assert.equal(await t.phase(), 'word'); assert.match(await t.p.getAttribute('#stage', 'style'), /rotate\(-90deg\)/);
    await t.p.setViewportSize({ width: 844, height: 390 }); await sleep(200);
    assert.match(await t.p.getAttribute('#stage', 'style'), /rotate\(0deg\)/); await t.p.screenshot({ path: `${shots}/word-landscape.png` });
    const fits = await t.p.evaluate(() => { const b = document.querySelector('#wordBox'), w = document.querySelector('#word'); return w.scrollHeight <= b.clientHeight && w.scrollWidth <= b.clientWidth; }); assert.ok(fits);
    await t.hold(179, -30, 260); assert.equal(await t.phase(), 'correct'); await t.hold(0, 88, 450); assert.equal(await t.phase(), 'word');
    await t.p.click('#pauseBtn'); const a = await t.p.textContent('#timer'); await sleep(1500); assert.equal(await t.p.textContent('#timer'), a, 'szünetben áll az óra');
    await t.p.screenshot({ path: `${shots}/pause.png` }); await t.p.click('[data-act="quit"]'); await t.p.waitForSelector('.cards'); return t;
  },
  async 'későn ébredő érzékelő: gombosból döntésre vált'() {
    const t = await open({ st: S({ time: 30 }), perm: 'granted' });
    await t.p.click('[data-id="sport"][data-act="deck"]'); await t.p.click('[data-act="start"]'); await t.p.waitForFunction(() => /Fordítsd/.test(document.querySelector('#word').textContent)); await sleep(500);
    await t.hold(80, 0, 500); await t.p.waitForFunction(() => /homlokodra/.test(document.querySelector('#word').textContent));
    await t.hold(...UPR, 4300); assert.equal(await t.phase(), 'word'); await t.hold(...DOWN); assert.equal(await t.phase(), 'correct'); return t;
  },
  async 'letiltott mozgásérzékelő: gombokkal megy'() {
    const t = await open({ st: S({ time: 7 }), perm: 'denied' });
    await t.p.click('[data-id="hangok"][data-act="deck"]'); await t.p.click('[data-act="start"]'); await t.p.waitForSelector('#toast.on'); await t.p.click('[data-act="skipReady"]');
    await t.p.waitForSelector('.pad-ok'); await t.p.screenshot({ path: `${shots}/touch.png` }); await t.p.click('.pad-ok'); await t.p.waitForSelector('.pad-pass'); await t.p.click('.pad-pass');
    await t.p.waitForSelector('.cards', { timeout: 12000 }); assert.equal(await t.p.textContent('.big'), '1'); return t;
  },
  async 'csapatmeccs a győztesig'() {
    const t = await open({ st: { ...S({ time: 4, control: 'touch' }), rounds: 1 } });
    await t.p.click('[data-act="mode"][data-id="teams"]'); await t.p.click('[data-act="rounds"][data-id="1"]'); await t.p.fill('.teamName', 'Kovácsék'); await t.p.screenshot({ path: `${shots}/teams.png` }); await t.p.click('[data-act="teamStart"]');
    await t.p.waitForSelector('.board'); assert.match(await t.p.textContent('.turn'), /Kovácsék/); await sleep(300); await t.p.screenshot({ path: `${shots}/board.png` });
    for (const n of [2, 1]) {
      await t.p.click('[data-id="etelek"][data-act="deck"]'); await t.p.click('[data-act="start"]'); await t.p.click('[data-act="skipReady"]');
      for (let i = 0; i < n; i++) { await t.p.waitForSelector('.pad-ok'); await t.p.click('.pad-ok'); await t.p.waitForFunction(() => document.querySelector('#stage').dataset.phase !== 'correct'); }
      await t.p.waitForSelector('[data-act="commit"]', { timeout: 9000 }); await t.p.click('[data-act="commit"]');
      if (n === 2) { assert.match(await t.p.textContent('#sheetBody'), /Állás/); await t.p.click('.btn[data-act="close"]'); assert.match(await t.p.textContent('.turn'), /Kékek/); }
    }
    assert.match(await t.p.textContent('#sheetBody h2'), /Kovácsék nyert!/); await sleep(300); await t.p.screenshot({ path: `${shots}/winner.png` }); return t;
  },
  async 'saját pakli: létrehozás, szerkesztés, törlés, keresés, kedvenc'() {
    const t = await open({ st: S({}) }); await t.p.screenshot({ path: `${shots}/home.png` }); await t.p.screenshot({ path: `${shots}/home-full.png`, fullPage: true });
    await t.p.click('[data-act="fav"][data-id="filmek"]'); await t.p.click('[data-act="filter"][data-id="fav"]'); assert.equal(await t.p.locator('.tile').count(), 1);
    await t.p.fill('#search', 'arviz'); assert.match(await t.p.textContent('#decks'), /Nincs ilyen/); await t.p.fill('#search', 'szoboszlai'); assert.match(await t.p.textContent('#decks'), /Magyar hírességek/); await t.p.fill('#search', '');
    await t.p.click('[data-act="filter"][data-id="sajat"]'); await t.p.click('[data-act="edit"]'); await t.p.fill('#edName', 'Család <b>'); await t.p.fill('#edWords', 'Pista bácsi\nZsuzsi\nzsuzsi\n<img src=x onerror=alert(1)>'); await t.p.screenshot({ path: `${shots}/edit.png` }); await t.p.click('[data-act="edSave"]');
    await t.p.click('.tile [data-act="deck"]'); assert.match(await t.p.textContent('.note'), /^3 még/); await t.p.click('[data-act="edit"].line'); await t.p.fill('#edWords', 'a\nb\nc\nd'); await t.p.click('[data-act="edSave"]');
    await t.p.reload(); await t.p.click('[data-act="filter"][data-id="sajat"]'); await t.p.click('.tile [data-act="deck"]'); assert.match(await t.p.textContent('.note'), /^4 még/);
    await t.p.click('[data-act="edit"].line'); await t.p.click('[data-act="edDelete"]'); await t.p.click('[data-act="edDelete"]'); await sleep(200); assert.equal(await t.p.locator('.tile').count(), 1);
    await t.p.click('[data-act="settings"]'); await sleep(300); await t.p.screenshot({ path: `${shots}/settings.png` }); await t.p.click('[data-act="close"]'); await t.p.click('[data-act="rules"]'); await sleep(300); await t.p.screenshot({ path: `${shots}/rules.png` });
    return t;
  },
  async 'videó a körről'() {
    const t = await open({ st: S({ time: 5, control: 'touch', video: true }), cam: 'ok' });
    await t.p.click('[data-id="sport"][data-act="deck"]'); await t.p.click('[data-act="start"]'); await t.p.click('[data-act="skipReady"]'); await t.p.waitForSelector('.pad-ok'); await sleep(800); await t.p.click('.pad-ok');
    await t.p.waitForSelector('video', { timeout: 12000 }); await t.p.waitForFunction(() => document.querySelector('#sheetBody video').readyState >= 2); 
    const v = await t.p.evaluate(async () => { const e = document.querySelector('#sheetBody video'); e.muted = true; await e.play(); await new Promise((r) => setTimeout(r, 900)); e.pause(); return [e.videoWidth, e.videoHeight]; });
    assert.deepEqual(v, [960, 540]); await t.p.locator('video').screenshot({ path: `${shots}/video.png` }); return t;
  },
  async 'megtagadott kamera nem akasztja meg a kört'() {
    const t = await open({ st: S({ time: 30, control: 'touch', video: true }), cam: 'deny' });
    await t.p.click('[data-id="sport"][data-act="deck"]'); await t.p.click('[data-act="start"]'); await t.p.click('[data-act="skipReady"]'); await t.p.waitForSelector('.pad-ok'); return t;
  },
  async 'net nélkül is elindul, nincs vízszintes görgetés'() {
    const t = await open({ w: 320, h: 568, st: S({}) }); await t.p.evaluate(() => navigator.serviceWorker.ready); await sleep(600);
    assert.ok(await t.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await t.p.screenshot({ path: `${shots}/home-320.png` });
    await t.ctx.setOffline(true); await t.p.reload(); await t.p.waitForSelector('.tile'); assert.ok(await t.p.locator('.tile').count() > 30); t.errors.length = 0; return t;
  },
};
const res = await Promise.all(Object.entries(tests).filter(([n]) => !process.env.ONLY || n.includes(process.env.ONLY)).map(async ([n, f]) => { try { const t = await f(); assert.deepEqual(t.errors, []); return `OK    ${n}`; } catch (e) { return `HIBA  ${n}\n      ${String(e.stack || e).split('\n').slice(0, 6).join('\n      ')}`; } }));
console.log(res.join('\n')); await Promise.all([shared, ...extra].map((x) => x.close())); srv?.close(); process.exit(res.some((r) => r.startsWith('HIBA')) ? 1 : 0);
