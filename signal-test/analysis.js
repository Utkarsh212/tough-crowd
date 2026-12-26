'use strict';
// Pure functions, so they can be tested without a camera.

// prep: seconds of "get ready" before the step. Not measured. Steps that end another pose start straight away.
// say: spoken by the phone when the step starts, for when the player cannot see a screen.
const STEPS = [
  { id: 'neutral1', label: 'Relax your face and look at the screen', say: 'Relax your face', seconds: 5, prep: 0 },
  { id: 'smile1', label: 'Smile', say: 'Smile now', seconds: 5, prep: 3 },
  { id: 'neutral2', label: 'Relax your face', say: 'Relax', seconds: 5, prep: 0 },
  { id: 'laugh', label: 'Laugh, a big one', say: 'Laugh now', seconds: 5, prep: 3 },
  { id: 'neutral3', label: 'Relax your face', say: 'Relax', seconds: 5, prep: 0 },
  { id: 'talk', label: 'Count out loud from one', say: 'Count now', seconds: 6, prep: 3 },
  { id: 'quiet', label: 'Stop talking, mouth closed', say: 'Stop talking', seconds: 5, prep: 0 },
  { id: 'away', label: 'Turn your head to the side', say: 'Turn your head now', seconds: 5, prep: 3 },
  { id: 'back1', label: 'Look back at the screen', say: 'Look back', seconds: 5, prep: 0 },
  { id: 'gone', label: 'Lean right out of view', say: 'Lean out now', seconds: 6, prep: 3 },
  { id: 'back2', label: 'Come back and look at the screen', say: 'Come back', seconds: 5, prep: 0 },
];

const SETTLE_MS = 1500; // ignored at the start of each step: people need time to react

function quantile(values, q) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
const median = (v) => quantile(v, 0.5);

// Sideways head turn: nose offset from the middle of the face, over face width.
// Indices follow the MediaPipe 478-point mesh (1 nose tip, 234 and 454 face edges).
function headTurn(points) {
  if (!points || points.length < 455) return null;
  const width = Math.abs(points[454].x - points[234].x);
  if (!width) return null;
  return (points[1].x - (points[234].x + points[454].x) / 2) / width;
}

// Samples: { t, v } with t in ms on the same clock as the step windows.
function inStep(samples, win, settle = SETTLE_MS) {
  return samples.filter((s) => s.t >= win.start + settle && s.t < win.end).map((s) => s.v);
}

// How well a signal separates "on" steps from "off" steps.
function compare(samples, windows, onIds, offIds) {
  const pick = (ids) => ids.flatMap((id) => (windows[id] ? inStep(samples, windows[id]) : []));
  const on = pick(onIds);
  const off = pick(offIds);
  if (on.length < 5 || off.length < 5) return { usable: false, reason: 'too few samples', on: on.length, off: off.length };
  const onMed = median(on);
  const offMed = median(off);
  const threshold = (onMed + offMed) / 2;
  const caught = on.filter((v) => v > threshold).length / on.length;
  const falseAlarm = off.filter((v) => v > threshold).length / off.length;
  const reactionMs = {};
  for (const id of onIds) {
    const w = windows[id];
    const hit = w && samples.find((s) => s.t >= w.start && s.t < w.end && s.v > threshold);
    reactionMs[id] = hit ? Math.round(hit.t - w.start) : null;
  }
  return { usable: onMed > offMed && caught >= 0.8 && falseAlarm <= 0.1, onMed, offMed, threshold, caught, falseAlarm, reactionMs };
}

function longestGap(times, win) {
  const t = times.filter((x) => x >= win.start && x < win.end);
  const edges = [win.start, ...t, win.end];
  let gap = 0;
  for (let i = 1; i < edges.length; i++) gap = Math.max(gap, edges[i] - edges[i - 1]);
  return Math.round(gap);
}

function analyse(rec, windows) {
  const total = Object.values(windows);
  const seconds = total.length ? (total[total.length - 1].end - total[0].start) / 1000 : 0;
  const rate = (list) => (seconds ? +(list.length / seconds).toFixed(1) : 0);
  const straight = median(inStep(rec.turn, windows.neutral1 || { start: 0, end: 0 })) ?? 0;
  const turnSize = rec.turn.map((s) => ({ t: s.t, v: Math.abs(s.v - straight) }));
  const faceTimes = rec.turn.map((s) => s.t);
  const neutral = ['neutral1', 'neutral2', 'neutral3'];
  return {
    perSecond: { expression: rate(rec.happy), talking: rate(rec.talking), face: rate(rec.turn), framesSent: rate(rec.frames) },
    sdkDelayMs: { median: median(rec.delay), p90: quantile(rec.delay, 0.9) },
    smile: compare(rec.happy, windows, ['smile1', 'laugh'], neutral),
    talking: compare(rec.talking, windows, ['talk'], ['quiet', ...neutral]),
    laughSeenAsTalking: windows.laugh ? share(inStep(rec.talking, windows.laugh)) : null,
    lookAway: compare(turnSize, windows, ['away'], [...neutral, 'back1']),
    faceGapMs: Object.fromEntries(['neutral1', 'away', 'gone'].filter((id) => windows[id]).map((id) => [id, longestGap(faceTimes, windows[id])])),
    neutralTopExpression: topShare(rec.top, windows, neutral),
    smileTopExpression: topShare(rec.top, windows, ['smile1', 'laugh']),
  };
}

function share(values) {
  return values.length ? values.filter(Boolean).length / values.length : null;
}

function topShare(samples, windows, ids) {
  const all = ids.flatMap((id) => (windows[id] ? inStep(samples, windows[id]) : []));
  const out = {};
  for (const name of all) out[name] = (out[name] || 0) + 1 / all.length;
  return out;
}

module.exports = { STEPS, headTurn, compare, analyse, longestGap, quantile };
