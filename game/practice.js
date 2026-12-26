'use strict';
// Play without a camera: hold a key or a button to laugh, smile, look away or leave.
// The made-up readings go through the same reader as real ones.
const VALUES = {
  still: { happy: 1, turn: 0, x: 0 },
  smile: { happy: 50, turn: 0, x: 0 },
  laugh: { happy: 99, turn: 0, x: 0 },
  away: { happy: 1, turn: 0.5, x: 0.8 },
  gone: null,
};
const KEYS = { 1: 'laugh', 2: 'smile', 3: 'away', 4: 'gone' };

function startPractice({ reader, buttons }) {
  let mood = 'still';
  const set = (m) => {
    mood = m;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.mood === m));
  };
  const abort = new AbortController();
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: abort.signal });
  on(window, 'keydown', (e) => { if (KEYS[e.key] && !e.repeat) set(KEYS[e.key]); });
  on(window, 'keyup', (e) => { if (KEYS[e.key] === mood) set('still'); });
  on(window, 'blur', () => set('still'));
  for (const b of buttons) {
    on(b, 'pointerdown', () => set(b.dataset.mood));
    for (const type of ['pointerup', 'pointerleave']) on(b, type, () => { if (mood === b.dataset.mood) set('still'); });
  }
  const timer = setInterval(() => {
    const v = VALUES[mood];
    const t = performance.now();
    reader.addFrame(t);
    if (!v) return;
    reader.addHappy(t, v.happy);
    reader.addTurn(t, v.turn, { x: v.x, y: 0 });
  }, 33);
  return { ready: Promise.resolve(), stop() { clearInterval(timer); abort.abort(); set('still'); } };
}

module.exports = { startPractice };
