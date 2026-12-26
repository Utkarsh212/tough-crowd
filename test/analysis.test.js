'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { STEPS, headTurn, analyse, longestGap } = require('../signal-test/analysis');

function windowsFromSteps() {
  const w = {};
  let t = 1000;
  for (const s of STEPS) {
    w[s.id] = { start: t, end: t + s.seconds * 1000 };
    t = w[s.id].end;
  }
  return w;
}

function fake({ smileWorks = true } = {}) {
  const w = windowsFromSteps();
  const rec = { happy: [], talking: [], turn: [], top: [], delay: [80, 90, 100], frames: [] };
  for (const [id, win] of Object.entries(w)) {
    for (let t = win.start; t < win.end; t += 33) {
      const reacted = t > win.start + 700;
      const smiling = smileWorks && reacted && (id === 'smile1' || id === 'laugh');
      rec.frames.push({ t });
      if (id === 'gone' && reacted) continue;
      rec.happy.push({ t, v: smiling ? 85 : 5 });
      rec.top.push({ t, v: smiling ? 'HAPPY' : 'NEUTRAL' });
      rec.talking.push({ t, v: id === 'talk' && reacted ? 1 : 0 });
      rec.turn.push({ t, v: id === 'away' && reacted ? -0.4 : 0.05 });
    }
  }
  return { rec, w };
}

test('clear signals are reported usable, with reaction time', () => {
  const { rec, w } = fake();
  const r = analyse(rec, w);
  assert.ok(r.smile.usable && r.talking.usable && r.lookAway.usable);
  assert.ok(Math.abs(r.smile.reactionMs.smile1 - 700) < 50);
  assert.ok(r.faceGapMs.gone > 5000);
  assert.ok(r.faceGapMs.neutral1 < 100);
  assert.ok(r.smileTopExpression.HAPPY > 0.99);
});

test('a smile that does not register is reported unusable', () => {
  const { rec, w } = fake({ smileWorks: false });
  assert.strictEqual(analyse(rec, w).smile.usable, false);
});

test('missing data does not crash', () => {
  const r = analyse({ happy: [], talking: [], turn: [], top: [], delay: [], frames: [] }, windowsFromSteps());
  assert.strictEqual(r.smile.usable, false);
  assert.strictEqual(r.sdkDelayMs.median, null);
});

test('headTurn is zero facing forward and rejects partial meshes', () => {
  const pts = Array.from({ length: 478 }, () => ({ x: 0, y: 0 }));
  pts[234] = { x: 100 };
  pts[454] = { x: 200 };
  pts[1] = { x: 150 };
  assert.strictEqual(headTurn(pts), 0);
  pts[1] = { x: 190 };
  assert.ok(Math.abs(headTurn(pts) - 0.4) < 1e-9);
  assert.strictEqual(headTurn(pts.slice(0, 68)), null);
});

test('longestGap counts silence at the end of a window', () => {
  assert.strictEqual(longestGap([10, 20], { start: 0, end: 500 }), 480);
});
