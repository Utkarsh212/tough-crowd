'use strict';
// The show itself: which joke, how Gus reacts, and the review. No screen, camera or clock in here,
// so tests can play a full set in no time.
const { STYLES, JOKES, LINES } = require('./script');

const TICK_MS = 50;
const REACT_MS = 3000; // time to react after the punchline
const LAUGH_MS = 300; // this much laughing counts as a laugh
const LAUGH_GAP_MS = 1000; // a shorter break is still the same laugh
const SMILE_MS = 450;
const LEFT_MS = 22000; // the show ends if the player stays away this long
const PAUSE_MS = 1500; // shorter camera hiccups pass without a word
const LOST_MS = 30000;
const START_CONFIDENCE = 40;
const EFFECT = { laugh: 16, smile: 8, still: -11, missed: -5, unseen: 0 };
const POINTS = { laugh: 2, smile: 1, still: 0, missed: 0, unseen: 0 }; // unseen: the picture froze, so nobody knows

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Hands out lines without repeating one until all have been used.
function createPicker(random) {
  const used = new Map();
  return (list) => {
    let left = used.get(list);
    if (!left || !left.length) left = list.map((_l, i) => i);
    const [i] = left.splice(Math.floor(random() * left.length), 1);
    used.set(list, left);
    return list[i];
  };
}

// Some players laugh at Gus falling apart more than at his jokes. He notices.
const lateLaughs = (told) => told.filter((t) => t.late).length;
function enjoysPanic(told) {
  const late = lateLaughs(told);
  return late > 0 && late >= told.filter((t) => t.first === 'laugh').length;
}

// First one joke of each style, then mostly the style this player enjoyed.
function chooseJoke({ told, seen, random, jokes = JOKES }) {
  const fresh = jokes.filter((j) => !told.some((t) => t.joke === j));
  const unseen = fresh.filter((j) => !seen.has(j));
  const pool = unseen.length ? unseen : fresh;
  const triedStyles = new Set(told.map((t) => t.joke.style));
  const pick = (list) => list[Math.floor(random() * list.length)];
  const untried = pool.filter((j) => !triedStyles.has(j.style));
  const best = favouriteStyle(told);
  if (untried.length && triedStyles.size < 3) return pick(untried);
  if (best && random() < 0.75) {
    const more = pool.filter((j) => j.style === best);
    if (more.length) return pick(more);
  }
  const notDisliked = pool.filter((j) => !dislikes(told, j.style));
  return pick(notDisliked.length ? notDisliked : pool);
}

function styleScore(told, style) {
  const mine = told.filter((t) => t.joke.style === style && t.verdict !== 'missed' && t.verdict !== 'unseen');
  return mine.length ? mine.reduce((sum, t) => sum + POINTS[t.verdict], 0) / mine.length : null;
}
const dislikes = (told, style) => styleScore(told, style) === 0;
function favouriteStyle(told) {
  let best = null;
  let top = 0;
  // Newest first, so a tie goes to the style of the latest joke.
  for (const style of new Set([...told].reverse().map((t) => t.joke.style))) {
    const s = styleScore(told, style);
    if (s !== null && s > top) { top = s; best = style; }
  }
  return best;
}

async function runShow({ player, stage, wait, now, random = Math.random, length = 8, seen = new Set(), check = () => {} }) {
  const pick = createPicker(random);
  const told = [];
  const stats = { laughs: 0, lookedAway: 0, left: 0, attentionMs: 0, totalMs: 0 };
  let confidence = START_CONFIDENCE;
  let heard = null; // what the player did since the punchline began
  let current = null; // the joke being told. It keeps listening until the next one starts.
  let laugh = null; // the laugh going on now: { ms, last, joke, counted }
  let lastTick = now();
  let awayMs = 0;
  let pausedMs = 0;
  let over = false;
  let quiet = 0;
  let announced = false;
  let earlyDone = false;
  const dropped = new Set();

  function tick() {
    check();
    const t = now();
    const dt = Math.min(250, t - lastTick);
    lastTick = t;
    const mood = player.mood();
    if (mood === 'paused') { // the camera's fault, so nothing is counted
      pausedMs += dt;
      if (pausedMs > LOST_MS) throw new Error('The camera picture stopped for too long, so the show ended. Check the Wi-Fi and try again.');
      stage.live({ mood, confidence });
      return mood;
    }
    pausedMs = 0;
    stats.totalMs += dt;
    if (mood !== 'away' && mood !== 'gone') { stats.attentionMs += dt; awayMs = 0; } else awayMs += dt;
    // Every laugh counts, whenever it comes, and belongs to the joke during which it began.
    if (mood === 'laugh') {
      if (!laugh || t - laugh.last > LAUGH_GAP_MS) laugh = { ms: 0, joke: current, counted: false };
      laugh.ms += dt;
      laugh.last = t;
      if (!laugh.counted && laugh.ms >= LAUGH_MS) {
        laugh.counted = true;
        stats.laughs++;
        if (laugh.joke) laugh.joke.laughed = true;
        else feel(EFFECT.smile); // before or after the jokes
        stage.laughs(stats.laughs);
      }
    }
    if (heard) {
      heard[mood] = (heard[mood] || 0) + dt;
      heard.peak = Math.max(heard.peak, mood === 'laugh' || mood === 'smile' ? player.smile() : 0);
    }
    stage.live({ mood, confidence });
    return mood;
  }
  const pause = async (ms) => { const end = now() + ms; while (now() < end) { await wait(TICK_MS); tick(); } };
  const feel = (change) => { confidence = clamp(confidence + change, 0, 100); };

  // Says a line. With `guard`, stops if the player looks away or leaves, and returns false.
  async function say(text, { tone = 'normal', guard = false } = {}) {
    let done = false;
    let failure = null;
    Promise.resolve(stage.say(text, { tone, confidence })).then(() => { done = true; }, (e) => { failure = e; });
    while (!done) {
      await wait(TICK_MS);
      if (failure) throw failure;
      const mood = tick();
      if (guard && (pausedMs > PAUSE_MS || mood === 'gone' || (mood === 'away' && awayMs > 700))) {
        stage.hush();
        return false;
      }
    }
    return true;
  }

  // The picture froze: say so, wait for it, and carry on.
  async function waitForPicture() {
    await say(pick(LINES.paused), { tone: 'nervous' });
    while (tick() === 'paused') await wait(TICK_MS);
    await say(LINES.resumed[0], { tone: 'relieved' });
  }

  // Gus tries to get the player's attention back. Returns when they are back, or ends the show.
  async function winBack() {
    let mood = tick();
    if (mood === 'paused') return waitForPicture();
    if (mood !== 'gone' && mood !== 'away') return;
    const wasGone = mood === 'gone';
    if (!wasGone) stats.lookedAway++;
    let left = false;
    let started = now();
    let step = 0;
    for (;;) {
      mood = tick();
      while (mood === 'paused') { await wait(TICK_MS); mood = tick(); started += TICK_MS; }
      if (mood !== 'gone' && mood !== 'away') break;
      if (mood === 'gone' && !left) { left = true; stats.left++; step = 0; }
      if (now() - started > LEFT_MS) {
        over = true;
        await say(LINES.leftForGood[0], { tone: 'sad' });
        return;
      }
      feel(-3);
      const line = left ? LINES.gone[Math.min(step, LINES.gone.length - 1)] : pick(LINES.away);
      if (step < 3) await say(line, { tone: 'panic' });
      step++;
      for (let i = 0; i < 50; i++) { await wait(TICK_MS); mood = tick(); if (mood !== 'gone' && mood !== 'away') break; }
    }
    feel(4);
    await say(pick(left ? LINES.returned : LINES.back), { tone: 'relieved' });
  }

  // Laughed or smiled at Gus's reply instead of the joke? That counts too.
  async function catchLate(result) {
    const better = current.laughed ? 'laugh' : result.verdict === 'still' && (heard.smile || 0) >= SMILE_MS ? 'smile' : null;
    if (!better || result.verdict === 'laugh' || result.verdict === better) return;
    feel(EFFECT[better] - EFFECT[result.verdict]);
    result.verdict = better;
    result.peak = Math.max(result.peak, heard.peak);
    quiet = 0;
    if (better === 'laugh') result.late = true;
    if (better === 'laugh') await say(pick(LINES.late), { tone: 'happy' });
  }

  async function tell(joke) {
    current = { laughed: false };
    for (let tries = 0; tries < 3; tries++) {
      heard = { peak: 0 };
      if (await say(joke.setup, { guard: tries < 2 })) break;
      await winBack();
      if (over) return null;
    }
    if (!earlyDone && current.laughed) {
      earlyDone = true;
      await say(LINES.early[0], { tone: 'happy' });
    }
    await pause(450);
    heard = { peak: 0 };
    await say(joke.punch, { tone: 'punch' });
    stage.sting();
    let end = now() + REACT_MS;
    let froze = false;
    while (now() < end) {
      await wait(TICK_MS);
      if (tick() === 'paused') end += TICK_MS; // a short freeze does not use up the time to react
      if (pausedMs > PAUSE_MS) { await waitForPicture(); froze = true; break; }
      if ((heard.laugh || 0) > 1100) break; // a clear laugh: react to it now
    }
    const good = (heard.laugh || 0) + (heard.smile || 0);
    let verdict = 'still';
    if (current.laughed) verdict = 'laugh';
    else if (good >= SMILE_MS) verdict = 'smile';
    else if (froze) verdict = 'unseen';
    else if ((heard.away || 0) + (heard.gone || 0) > REACT_MS / 2) verdict = 'missed';
    return { joke, verdict, first: verdict, peak: heard.peak };
  }

  await say(LINES.opening[0]);
  while (told.length < length && !over) {
    const joke = chooseJoke({ told, seen, random });
    const before = favouriteStyle(told);
    const result = await tell(joke);
    if (!result) break;
    told.push(result);
    seen.add(joke);
    const { verdict } = result;
    feel(EFFECT[verdict]);
    quiet = verdict === 'still' ? quiet + 1 : 0;
    stage.verdict(verdict, { confidence, told: told.length, length });
    if (verdict === 'laugh') { await say(pick(LINES.laugh), { tone: 'happy' }); }
    if (verdict === 'smile') { await say(pick(LINES.grin), { tone: 'relieved' }); }
    if (verdict === 'still') {
      await pause(700); // let the silence hurt
      const stage3 = (quiet - 1) % 3; // his own flop line, then a panic line, then a meltdown
      const lines = [[joke.flop], [pick(LINES.panic)], pick(LINES.meltdown)][stage3];
      if (stage3 < 2 && enjoysPanic(told)) lines.push(stage3 ? joke.flop : pick(LINES.panic)); // give them what they like
      for (const line of lines) {
        await say(line, { tone: stage3 === 2 ? 'panic' : 'nervous' });
        await pause(400);
      }
    }
    if (verdict === 'missed') { await winBack(); if (over) break; }
    await catchLate(result);
    if (told.length === length) break;
    const best = enjoysPanic(told) ? 'panic' : favouriteStyle(told);
    if (!announced && told.length >= 3 && best) {
      announced = true;
      await say(LINES.favourite[best], { tone: 'happy' });
    } else if (result.verdict === 'still' && !dropped.size && before && dislikes(told, joke.style)) {
      dropped.add(joke.style);
      await say(LINES.drop[joke.style], { tone: 'nervous' });
    }
    await pause(350);
    await catchLate(result);
  }
  current = heard = null;
  if (!over) {
    const level = enjoysPanic(told) ? 'panic' : confidence >= 70 ? 'high' : confidence >= 35 ? 'mid' : 'low';
    await say(LINES.closing[level][0], { tone: level === 'low' ? 'sad' : 'happy' });
  }
  return { told, stats, confidence, walkedOut: over };
}

function buildReview({ told, stats, confidence, walkedOut }) {
  const judged = told.filter((t) => t.verdict !== 'unseen');
  const n = judged.length;
  const share = n ? judged.reduce((s, t) => s + POINTS[t.verdict], 0) / (2 * n) : 0;
  const stars = walkedOut ? 1 : clamp(Math.round(1 + share * 4), 1, 5);
  const headlines = {
    5: 'COMEDIAN FOUND CRYING WITH JOY',
    4: 'LOCAL MAN ACTUALLY FUNNY',
    3: 'SHOW HAPPENED, SOME SMILING REPORTED',
    2: 'AUDIENCE REMAINS CALM',
    1: 'SILENCE WINS THE NIGHT',
  };
  const best = told.reduce((a, b) => {
    const value = (t) => POINTS[t.verdict] * 1000 + t.peak;
    return value(b) > (a ? value(a) : 0) ? b : a;
  }, null);
  return {
    stars,
    headline: walkedOut ? 'AUDIENCE LEAVES, CHAIR STAYS TO THE END' : headlines[stars],
    best: best && POINTS[best.verdict] ? { setup: best.joke.setup, punch: best.joke.punch, verdict: best.verdict } : null,
    favourite: enjoysPanic(told) ? 'watching Gus panic' : STYLES[favouriteStyle(told)] || null,
    jokes: told.length,
    laughs: stats.laughs,
    smiles: told.filter((t) => t.verdict === 'smile').length,
    silences: told.filter((t) => t.verdict === 'still').length,
    lookedAway: stats.lookedAway,
    left: stats.left,
    attention: stats.totalMs ? Math.round((100 * stats.attentionMs) / stats.totalMs) : 0,
    confidence: Math.round(confidence),
  };
}

module.exports = { runShow, buildReview, enjoysPanic, chooseJoke, favouriteStyle, createPicker };
