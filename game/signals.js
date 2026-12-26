'use strict';
// Turns raw face readings into what the comedian notices: laugh, smile, still, away or gone.
// "paused" means we cannot know: the picture froze or Presage is restarting. That is never the player's fault.
// Pure code: times are passed in, so it can be tested without a camera.

const AWAY_TURN = 0.27; // head turn away from the player's own straight-ahead value
const AWAY_HOLD_MS = 600; // ignore odd readings and quick glances
const GONE_MS = 1000; // no face reading for this long (normal gaps are under 0.5 s)
const FROZEN_MS = 600; // no camera frame reached Presage for this long: the picture is frozen
const HOLD_MS = 15000; // after a restart, time for the first face reading
const KEEP_MS = 12000;

const DEFAULTS = { rest: 0, grin: 46, straight: 0, smileAt: 12, laughAt: 85, measured: false };

function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// A smile starts just above the player's own relaxed face. In real shows, listening read 4 to 15 and small real
// smiles 18 to 28, while a posed smile read about 90. So the posed smile must not set this bar.
function smileBar(rest, restHigh = rest) {
  return Math.max(8, rest + Math.min(10, Math.max(7, restHigh - rest + 3)));
}

function thresholds(rest, grin, straight, restHigh = rest) {
  return { rest, grin, straight, smileAt: smileBar(rest, restHigh), laughAt: Math.min(88, Math.max(85, grin + (100 - grin) * 0.6)), measured: true };
}

function createReader(settings = DEFAULTS) {
  let set = { ...DEFAULTS, ...settings };
  let happy = [];
  let turns = [];
  let position = null;
  let awaySince = null;
  let lastFrame = -Infinity;
  let flowingSince = -Infinity;
  let heldUntil = -Infinity;
  let camera = () => true;

  const keep = (list, t) => { while (list.length && t - list[0].t > KEEP_MS) list.shift(); };
  const recent = (list, now, ms) => list.filter((s) => now - s.t <= ms).map((s) => s.v);

  return {
    addHappy(t, v) { happy.push({ t, v }); keep(happy, t); },
    addTurn(t, v, at) {
      turns.push({ t, v });
      keep(turns, t);
      heldUntil = -Infinity;
      if (at) position = at;
      const turned = Math.abs(v - set.straight) > AWAY_TURN;
      if (!turned) awaySince = null;
      else if (awaySince === null) awaySince = t;
    },
    // A camera frame reached Presage.
    addFrame(t) {
      if (t - lastFrame > FROZEN_MS) flowingSince = t;
      lastFrame = t;
    },
    hold(t) { heldUntil = t + HOLD_MS; awaySince = null; },
    watchCamera(fn) { camera = fn; },
    cameraAlive: (now) => camera(now),
    use(next) { set = { ...set, ...next }; awaySince = null; },
    settings: () => ({ ...set }),
    position: () => position,
    smile: (now) => median(recent(happy, now, 250)) ?? 0,
    mood(now) {
      const last = turns.length ? turns[turns.length - 1].t : -Infinity;
      if (now < heldUntil || now - lastFrame > FROZEN_MS) return 'paused';
      // Frames must have been arriving for a while before an empty picture means anything.
      if (now - last > GONE_MS) return now - flowingSince > GONE_MS + 500 ? 'gone' : 'paused';
      if (awaySince !== null && now - awaySince >= AWAY_HOLD_MS) return 'away';
      const s = median(recent(happy, now, 250)) ?? 0;
      if (s >= set.laughAt) return 'laugh';
      return s >= set.smileAt ? 'smile' : 'still';
    },
    // The last `ms` of readings, or null while there are too few.
    sample(now, ms) {
      const h = recent(happy, now, ms);
      const u = recent(turns, now, ms);
      if (h.length < 10 || u.length < 10) return null;
      return { happy: median(h), happyLow: Math.min(...h), happyHigh: Math.max(...h), turn: median(u), turnSpread: Math.max(...u) - Math.min(...u) };
    },
    clear() { happy = []; turns = []; position = null; awaySince = null; lastFrame = flowingSince = heldUntil = -Infinity; camera = () => true; },
  };
}

// Learns one player's face: first relaxed, then smiling. Moves on as soon as it has seen enough.
async function calibrate({ reader, now, wait, ask, check = () => {}, limitMs = 12000 }) {
  await ask('relax');
  let from = now();
  let rest = null;
  for (;;) {
    await wait(100);
    check();
    const s = now() - from >= 2000 ? reader.sample(now(), 1500) : null;
    if (s && s.turnSpread < 0.12 && s.happyHigh < 40) { rest = s; break; }
    if (now() - from > limitMs) { rest = s; break; }
  }
  if (!rest || rest.happy > 60) return { ...DEFAULTS, straight: rest ? rest.turn : 0 };
  await ask('smile');
  const bar = smileBar(rest.happy, rest.happyHigh);
  from = now();
  for (;;) {
    await wait(100);
    check();
    const s = now() - from >= 1000 ? reader.sample(now(), 900) : null;
    if (s && s.happyLow >= bar) return thresholds(rest.happy, s.happy, rest.turn, rest.happyHigh);
    // No clear smile: the relaxed face alone is enough to go on.
    if (now() - from > limitMs) return { ...DEFAULTS, rest: rest.happy, straight: rest.turn, smileAt: bar };
  }
}

module.exports = { createReader, calibrate, thresholds, median, DEFAULTS, AWAY_TURN, GONE_MS };
