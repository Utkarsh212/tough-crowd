'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createReader, calibrate, thresholds } = require('../game/signals');
const { runShow, buildReview, chooseJoke } = require('../game/engine');
const voiceId = require('../game/voice-id');
const { JOKES, STYLES, LINES } = require('../game/script');

function seeded(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

// Plays a whole show on a pretend clock. mood(ctx) decides what the audience does.
async function play(mood, { length = 8, seed = 1, seen } = {}) {
  let t = 0;
  let speaking = null;
  let lastPunch = -1e9;
  const said = [];
  const player = { mood: () => mood({ t, sincePunch: t - lastPunch, speaking, said }), smile: () => 70 };
  const waiting = [];
  const stage = {
    say: (text) => new Promise((resolve) => {
      speaking = text;
      said.push(text);
      if (JOKES.some((j) => j.punch === text)) lastPunch = t;
      waiting.push({ at: t + 400 + text.length * 55, resolve: () => { speaking = null; resolve(); } });
    }),
    hush: () => { waiting.length = 0; speaking = null; },
    live: () => {}, sting: () => {}, verdict: () => {}, laughs: () => {},
  };
  const wait = async (ms) => {
    t += ms;
    if (t > 1e7) throw new Error('the show never ends');
    for (const w of [...waiting]) if (w.at <= t) { waiting.splice(waiting.indexOf(w), 1); w.resolve(); }
    await null;
    await null;
  };
  const result = await runShow({ player, stage, wait, now: () => t, random: seeded(seed), length, seen });
  return { ...result, said, t };
}

test('jokes are complete, unique and spread over every style', () => {
  assert.strictEqual(new Set(JOKES.map((j) => j.setup)).size, JOKES.length);
  for (const style of Object.keys(STYLES)) {
    assert.ok(JOKES.filter((j) => j.style === style).length >= 5);
    assert.ok(LINES.favourite[style] && LINES.drop[style]);
  }
  const all = [...JOKES.flatMap((j) => [j.setup, j.punch, j.flop]), ...Object.values(LINES).flatMap((v) => (Array.isArray(v) ? v.flat() : Object.values(v).flat()))];
  assert.strictEqual(new Set(all).size, all.length, 'no line is used twice');
  assert.strictEqual(new Set(all.map(voiceId)).size, all.length, 'two lines would share a sound file');
  const recorded = new Set(fs.readdirSync(path.join(__dirname, '..', 'voice', 'lines')));
  assert.deepStrictEqual(all.filter((l) => !recorded.has(`${voiceId(l)}.mp3`)), [], 'lines without a recording: run voice/make-voice.mjs');
  assert.strictEqual(recorded.size, all.length, 'left-over sound files');
  for (const line of all) assert.ok(line.length > 5 && line.length <= 135, `too long to read aloud: ${line}`);
});

test('a laughing audience ends with a confident comedian and five stars', async () => {
  const r = await play(({ sincePunch }) => (sincePunch > 500 && sincePunch < 6000 ? 'laugh' : 'still'));
  assert.strictEqual(r.stats.laughs, 8);
  assert.ok(r.confidence > 90);
  assert.strictEqual(buildReview(r).stars, 5);
  assert.ok(r.said.some((s) => LINES.closing.high.includes(s)));
});

test('a blank audience makes Gus nervous, but the show still ends', async () => {
  const r = await play(() => 'still');
  assert.strictEqual(r.told.length, 8);
  assert.ok(r.confidence < 10);
  assert.strictEqual(buildReview(r).stars, 1);
  assert.strictEqual(buildReview(r).best, null);
  assert.ok(r.said.includes(r.told[0].joke.flop));
  assert.ok(r.said.some((s) => LINES.panic.includes(s)));
  const scene = LINES.meltdown.find((m) => r.said.includes(m[0]));
  assert.ok(scene && r.said.includes(scene[1]));
});

test('a smile counts for less than a laugh', async () => {
  const r = await play(({ sincePunch }) => (sincePunch > 500 && sincePunch < 6000 ? 'smile' : 'still'));
  assert.strictEqual(buildReview(r).smiles, 8);
  assert.strictEqual(r.stats.laughs, 0);
  assert.strictEqual(buildReview(r).stars, 3);
});

test('one laugh counts exactly once, whenever it comes', async () => {
  for (let from = 1000; from < 60000; from += 900) {
    const r = await play(({ t }) => (t > from && t < from + 700 ? 'laugh' : 'still'), { length: 4 });
    assert.strictEqual(r.stats.laughs, 1, `laugh at ${from} ms`);
    assert.strictEqual(buildReview(r).laughs, 1);
    assert.ok(r.told.filter((x) => x.verdict === 'laugh').length <= 1);
  }
});

test('laughing at Gus\'s reply saves the joke', async () => {
  const r = await play(({ speaking }) => (JOKES.some((j) => j.flop === speaking) ? 'laugh' : 'still'), { length: 4 });
  assert.strictEqual(buildReview(r).favourite, 'watching Gus panic');
  assert.ok(r.said.includes(LINES.closing.panic[0]));
  assert.ok(r.told.some((x) => x.first === 'still' && x.verdict === 'laugh'));
  assert.ok(r.said.some((s) => LINES.late.includes(s)));
  assert.ok(r.stats.laughs >= 1);
});

test('looking away in a setup stops the joke; it is told again when you look back', async () => {
  let from = null;
  const r = await play(({ t, speaking }) => {
    if (from === null && JOKES.some((j) => j.setup === speaking)) from = t + 500;
    return from !== null && t > from && t < from + 4000 ? 'away' : 'still';
  }, { length: 4 });
  assert.strictEqual(r.stats.lookedAway, 1);
  assert.strictEqual(r.stats.left, 0);
  assert.strictEqual(r.said.filter((s) => s === r.told[0].joke.setup).length, 2);
  assert.ok(r.said.some((s) => LINES.back.includes(s)));
});

test('leaving for a few seconds brings a happy return', async () => {
  const r = await play(({ t }) => (t > 20000 && t < 27000 ? 'gone' : 'still'), { length: 4 });
  assert.strictEqual(r.stats.left, 1);
  assert.ok(r.said.includes(LINES.gone[0]));
  assert.ok(r.said.some((s) => LINES.returned.includes(s)));
  assert.strictEqual(r.told.length, 4);
});

test('leaving for good ends the show, so no more credits are used', async () => {
  const r = await play(({ t }) => (t > 20000 ? 'gone' : 'still'));
  assert.ok(r.walkedOut);
  assert.ok(r.t < 75000, `ended after ${r.t} ms`);
  assert.match(buildReview(r).headline, /CHAIR/);
});

test('Gus moves towards the style you laugh at', async () => {
  let picked = 0;
  let total = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const r = await play(({ said, sincePunch }) => {
      const joke = JOKES.find((j) => j.punch === [...said].reverse().find((s) => JOKES.some((k) => k.punch === s)));
      return joke && joke.style === 'silly' && sincePunch > 500 && sincePunch < 6000 ? 'laugh' : 'still';
    }, { seed });
    picked += r.told.slice(4).filter((x) => x.joke.style === 'silly').length;
    total += 4;
  }
  assert.ok(picked / total > 0.5, `${picked} of ${total}`); // chance alone would give about a quarter
});

test('a second show avoids jokes you have heard', async () => {
  const seen = new Set();
  const a = await play(() => 'still', { seen });
  const b = await play(() => 'still', { seen, seed: 5 });
  assert.ok(!b.told.some((x) => a.told.some((y) => y.joke === x.joke)));
  assert.ok(chooseJoke({ told: [], seen: new Set(JOKES), random: seeded(2) }), 'still works when all were heard');
});

// --- Reading the face ---
function feed(reader, from, to, happy, turn) {
  for (let t = from; t < to; t += 33) { reader.addFrame(t); if (happy !== null) reader.addHappy(t, happy); if (turn !== null) reader.addTurn(t, turn); }
}

test('calibration learns a camera that is not straight ahead', async () => {
  const reader = createReader();
  let t = 0;
  let stepNow = 'relax';
  const set = await calibrate({
    reader, now: () => t, ask: (s) => { stepNow = s; },
    wait: async (ms) => { feed(reader, t, t + ms, stepNow === 'relax' ? 2 : 40, 0.3); t += ms; },
  });
  assert.ok(set.measured);
  assert.ok(Math.abs(set.straight - 0.3) < 0.01);
  assert.ok(set.smileAt >= 8 && set.smileAt <= 12);
  reader.use(set);
  feed(reader, t, t + 1000, 2, 0.3);
  assert.strictEqual(reader.mood(t + 990), 'still');
});

test('calibration gives up politely when it cannot see a smile', async () => {
  const reader = createReader();
  let t = 0;
  const set = await calibrate({ reader, now: () => t, ask: () => {}, wait: async (ms) => { feed(reader, t, t + ms, 1, 0); t += ms; } });
  assert.strictEqual(set.measured, false);
  assert.ok(t < 30000);
});

test('a big posed smile does not make normal smiles too hard', () => {
  // Sound checks so far: posed smiles of 24, 46, 71 and 92 on a relaxed face near 0.
  for (const grin of [24, 46, 71, 92]) {
    const { smileAt, laughAt } = thresholds(0, grin, 0, 0.5);
    assert.ok(laughAt >= 85 && laughAt <= 88, `${grin}: laugh from ${laughAt}`);
    assert.ok(smileAt >= 8 && smileAt <= 10, `${grin}: ${smileAt}`);
  }
  // A real show: relaxed 8.3 with peaks to 15, listening up to 15, small real smiles from 18, a laugh at 89.
  const real = thresholds(8.3, 92, 0, 15);
  assert.ok(real.smileAt > 15 && real.smileAt < 19, `smile from ${real.smileAt}`);
  assert.ok(real.laughAt <= 88);
  assert.ok(thresholds(12, 92, 0, 40).smileAt <= 22, 'one jumpy reading must not raise the bar much');
});

test('each mood is recognised', () => {
  const at = (happy, turn) => { const r = createReader(thresholds(0, 46, -0.09)); feed(r, 0, 1000, happy, turn); return r.mood(1000); };
  assert.strictEqual(at(0, -0.09), 'still');
  assert.strictEqual(at(46, -0.09), 'smile');
  assert.strictEqual(at(99, -0.09), 'laugh');
  assert.strictEqual(at(0, 0.45), 'away');
  const r = createReader();
  feed(r, 0, 1000, 99, 0);
  feed(r, 1000, 3000, null, null); // the camera still works, but nobody is there
  assert.strictEqual(r.mood(3000), 'gone');
});

test('a frozen picture or a Presage restart is never read as leaving', () => {
  const r = createReader();
  feed(r, 0, 1000, 0, 0);
  assert.strictEqual(r.mood(1000), 'still');
  for (let t = 1700; t < 9000; t += 100) assert.strictEqual(r.mood(t), 'paused'); // no frames at all
  feed(r, 9000, 9800, null, null);
  assert.strictEqual(r.mood(9800), 'paused'); // frames are back, first reading is on its way
  feed(r, 9800, 10200, 0, 0);
  assert.strictEqual(r.mood(10200), 'still');
  r.hold(10200);
  feed(r, 10200, 14000, null, null);
  assert.strictEqual(r.mood(14000), 'paused'); // Presage is restarting
  feed(r, 14000, 14300, 0, 0);
  assert.strictEqual(r.mood(14300), 'still');
});

test('a quick glance is not looking away', () => {
  const r = createReader();
  feed(r, 0, 1000, 0, 0);
  feed(r, 1000, 1500, 0, 0.5);
  assert.strictEqual(r.mood(1500), 'still');
  feed(r, 1500, 2000, 0, 0.5);
  assert.strictEqual(r.mood(2000), 'away');
});

test('a frozen picture pauses the show and counts nothing against you', async () => {
  const r = await play(({ t }) => (t > 15000 && t < 24000 ? 'paused' : 'still'), { length: 4 });
  assert.strictEqual(r.told.length, 4);
  assert.strictEqual(r.stats.left + r.stats.lookedAway, 0);
  assert.strictEqual(buildReview(r).attention, 100);
  for (let from = 9000; from < 30000; from += 700) { // whatever Gus was doing at that moment
    const x = await play(({ t }) => (t > from && t < from + 9000 ? 'paused' : 'still'), { length: 4 });
    assert.strictEqual(x.stats.left + x.stats.lookedAway, 0);
    assert.strictEqual(x.told.length, 4);
    assert.ok(x.said.filter((s) => LINES.paused.includes(s)).length <= 2);
  }
  await assert.rejects(play(({ t }) => (t > 15000 ? 'paused' : 'still')), /stopped for too long/);
});

// Replays a real saved scan when there is one on this computer. Scans stay out of the public repo.
const dir = path.join(__dirname, '..', 'signal-logs');
const scan = 'signal-2026-12-26T10-18-14-201Z.json';
test('a real scan is read correctly', { skip: !fs.existsSync(path.join(dir, scan)) }, () => {
  const { raw } = JSON.parse(fs.readFileSync(path.join(dir, scan), 'utf8'));
  const reader = createReader(thresholds(0.03, 46, -0.088));
  const events = [...raw.happy.map((s) => ({ ...s, k: 'addHappy' })), ...raw.turn.map((s) => ({ ...s, k: 'addTurn' })), ...raw.frames.map((s) => ({ ...s, k: 'addFrame' }))].sort((a, b) => a.t - b.t);
  const want = { neutral1: 'still', smile1: 'smile', neutral2: 'still', laugh: 'laugh', neutral3: 'still', talk: 'still', quiet: 'still', away: 'away', back1: 'still', gone: 'gone' };
  let i = 0;
  for (const [id, w] of Object.entries(raw.windows)) {
    if (!want[id]) continue;
    let right = 0;
    let all = 0;
    for (let t = w.start + 1500; t < w.end; t += 50) {
      while (i < events.length && events[i].t <= t) { reader[events[i].k](events[i].t, events[i].v); i++; }
      all++;
      if (reader.mood(t) === want[id]) right++;
    }
    console.log(`  ${id}: ${want[id]} ${Math.round((100 * right) / all)}%`);
    assert.ok(right / all >= 0.75, `${id}: ${right} of ${all}`);
  }
});
