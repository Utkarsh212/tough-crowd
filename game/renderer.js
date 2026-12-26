'use strict';
const { createComedian } = require('./comedian');
const { createSound } = require('./sound');
const { createReader, calibrate, DEFAULTS } = require('./signals');
const { runShow, buildReview } = require('./engine');
const { LINES } = require('./script');
const { startSession } = require('./session');
const { startPractice } = require('./practice');
const { createPhoneCamera } = require('../phone/receiver');

const PHONE = 'phone';
const FACE_TIMEOUT_MS = 40000; // the first run also downloads Presage's face model
const MAX_SHOW_MS = 10 * 60 * 1000; // never leave a paid session running
const MOODS = { still: 'Straight face', smile: 'Smiling', laugh: 'Laughing', away: 'Looking away', gone: 'Not here', paused: 'Picture frozen' };
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const gus = createComedian($('stage'), { calm });
const reader = createReader();
const seen = new Set();
let sound = null;
let practice = false;
let show = null; // { session, stream, stopped, failure }
let phoneStream = null;
let lastHint = '';

function screen(name) {
  document.body.dataset.screen = name;
  for (const id of ['welcome', 'consent', 'setup', 'review']) $(id).hidden = id !== name;
  const first = $(name) && $(name).querySelector('button, select');
  if (first) first.focus();
}

// --- On screen, many times a second ---
let floatAt = 0;
let placeNow = 50;
function live({ mood, confidence }) {
  gus.set({ mood: mood === 'paused' ? 'still' : mood, confidence, look: reader.position() || { x: 0, y: 0 } });
  $('conf').style.width = `${confidence}%`;
  $('conf').style.background = confidence < 30 ? '#ff7a6b' : confidence < 65 ? '#ffcf5c' : '#7df0a0';
  const faceY = mood === 'gone' || mood === 'paused' || !reader.position() ? null : reader.position().y;
  phone.follow(faceY);
  const place = show && show.usePhone ? phone.previewPosition() : null;
  if (place !== null && Math.abs(place - placeNow) > 4) { // ignore small movements, so the picture stays calm
    placeNow = place;
    $('preview').style.objectPosition = `50% ${place.toFixed(1)}%`;
  }
  const now = performance.now();
  const set = reader.settings();
  $('smile').style.width = `${mood === 'gone' || mood === 'paused' ? 0 : reader.smile(now)}%`;
  $('mark').style.left = `${set.smileAt}%`;
  if ($('you-mood').dataset.mood !== mood) {
    $('you-mood').dataset.mood = mood;
    $('mood-text').textContent = MOODS[mood];
  }
  if (mood === 'laugh' && now - floatAt > 260) {
    floatAt = now;
    const s = document.createElement('span');
    s.textContent = ['HA', 'HA!', 'HAHA'][Math.floor(Math.random() * 3)];
    s.style.right = `${60 + Math.random() * 140}px`;
    s.style.setProperty('--dx', `${-40 - Math.random() * 160}px`);
    s.style.setProperty('--rot', `${Math.random() * 50 - 25}deg`);
    s.addEventListener('animationend', () => s.remove());
    $('float').append(s);
  }
}

const stage = {
  async say(text, opts = {}) {
    $('line').textContent = text;
    $('line').dataset.tone = opts.tone || 'normal';
    gus.set({ tone: opts.tone || 'normal' });
    await sound.say(text, opts);
    gus.set({ tone: 'normal' });
  },
  hush() { sound.hush(); $('line').textContent = ''; },
  live,
  sting: () => sound.rimshot(),
  laughs(n) { $('laughs').textContent = `Laughs: ${n}`; },
  verdict(verdict, { told, length }) {
    $('counter').textContent = told < length ? `Joke ${told + 1} of ${length}` : 'Last words';
    if (verdict === 'still') { gus.tumbleweed(); sound.crickets(); $('line').textContent = ''; }
  },
};

// --- One show, from sitting down to the review ---
function endSession(s) {
  if (s.session) {
    s.session.stop();
    if (s.session.stats) report(s);
  }
  if (s.stream && s.stream !== phoneStream) s.stream.getTracks().forEach((t) => t.stop());
  s.session = s.stream = null;
  $('preview').srcObject = null;
  $('hint').textContent = '';
  reader.clear();
}

// One line in the terminal about how well the camera and Presage worked. Nothing is saved.
function report(s) {
  const seconds = (performance.now() - s.startedAt) / 1000;
  const { framesRead, ...rest } = s.session.stats;
  const link = s.usePhone ? { size: phone.size(), ...phone.quality() } : null;
  console.log('show:', JSON.stringify({ seconds: Math.round(seconds), readPerSecond: +(framesRead / seconds).toFixed(1), ...rest, phone: link }));
}

async function play() {
  if (show) return;
  const me = show = { session: null, stream: null, stopped: false, failure: null };
  const usePhone = !practice && $('camera').value === PHONE;
  const began = performance.now();
  const check = () => {
    if (me.stopped) throw new Error('stopped');
    if (me.failure) throw me.failure;
    if (performance.now() - began > MAX_SHOW_MS) throw new Error('The show was stopped after 10 minutes to save Presage credits.');
  };
  const length = Number(document.querySelector('input[name="length"]:checked').value);
  $('error').textContent = '';
  $('play').disabled = true;
  sound = createSound({ onSpeaking: (on) => gus.set({ speaking: on }), getLine: window.toughCrowd.getLine });
  gus.set({ mouth: sound.loudness });
  sound.setVoice($('voice').checked);
  reader.clear();
  reader.use(DEFAULTS);
  lastHint = '';
  try {
    if (practice) me.session = startPractice({ reader, buttons: [...document.querySelectorAll('#pads button')] });
    else {
      const { apiKey, error } = await window.toughCrowd.prepareSignals();
      if (error) throw new Error(error);
      check();
      const id = $('camera').value;
      me.stream = usePhone ? phoneStream : await navigator.mediaDevices.getUserMedia({
        video: { ...(id ? { deviceId: { exact: id } } : {}), width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 30 } } });
      if (!me.stream) throw new Error('Connect your phone first.');
      check();
      $('preview').srcObject = (usePhone && phone.preview()) || me.stream;
      $('preview').style.objectPosition = '';
      placeNow = 50;
      me.usePhone = usePhone;
      me.startedAt = performance.now();
      if (usePhone) { phone.resetQuality(); reader.watchCamera(() => phone.fps() > 5); }
      me.session = startSession({
        apiKey, stream: me.stream, reader,
        onHint: (text) => { if (text !== lastHint) { $('hint').textContent = lastHint = text; } },
        onError: (e) => { me.failure = e; },
      });
    }
    $('no-camera').hidden = !practice && $('show-me').checked;
    $('no-camera').textContent = practice ? 'Practice: no camera' : 'Video hidden';
    $('counter').textContent = 'Sound check';
    stage.laughs(0);
    $('line').textContent = practice ? '' : 'Gus is looking for you...';
    gus.set({ tone: 'normal', speaking: false });
    live({ mood: 'still', confidence: 40 });
    document.body.dataset.practice = practice ? 'yes' : 'no';
    screen('show');
    if (usePhone) phone.send({ type: 'cue', phase: 'wait', text: 'Look at the computer. The show is there.' });
    await me.session.ready;

    if (!practice) {
      const from = performance.now();
      while (!reader.sample(performance.now(), 1000)) {
        check();
        if (performance.now() - from > FACE_TIMEOUT_MS) throw new Error('Gus could not find your face. Check the light, and that your face is in the middle of the picture.');
        await wait(100);
      }
      const idle = setInterval(() => live({ mood: reader.mood(performance.now()), confidence: 40 }), 50);
      try {
        const settings = await calibrate({
          reader, wait, check, now: () => performance.now(),
          ask: async (step) => { await stage.say(LINES[step][0]); if (step === 'smile') sound.ding(); },
        });
        reader.use(settings);
        console.log('calibration', JSON.stringify(settings));
        await stage.say(LINES[settings.measured ? 'ready' : 'notMeasured'][0], { tone: 'relieved' });
      } finally { clearInterval(idle); }
    }
    check();
    $('counter').textContent = `Joke 1 of ${length}`;
    const result = await runShow({
      player: { mood: () => reader.mood(performance.now()), smile: () => reader.smile(performance.now()) },
      stage, wait, now: () => performance.now(), length, seen, check,
    });
    console.log('jokes:', result.told.map((t) => `${t.joke.setup} -> ${t.first}${t.first === t.verdict ? '' : `, then ${t.verdict}`} (highest smile ${Math.round(t.peak)})`).join(' | '));
    endSession(me); // the camera and the paid session stop before the review
    const review = buildReview(result);
    if (review.stars >= 3) sound.applause(review.stars / 5);
    showReview(review);
  } catch (e) {
    gus.set({ mood: 'still', tone: 'normal' });
    if (sound) sound.hush();
    if (e.message !== 'stopped') { console.log('show failed', e.message); $('error').textContent = e.message; }
    screen(practice ? 'welcome' : 'setup');
  } finally {
    endSession(me);
    if (usePhone) phone.send({ type: 'cue', phase: 'end', text: 'The show is over. Thank you!' });
    const s = sound;
    setTimeout(() => s.close(), 5000); // let the applause finish
    show = null;
    refreshPlay();
  }
}

function showReview(r) {
  $('headline').textContent = r.headline;
  $('stars').textContent = '★'.repeat(r.stars) + '☆'.repeat(5 - r.stars);
  $('stars').setAttribute('aria-label', `${r.stars} out of 5 stars`);
  $('best').textContent = r.best ? `Your favourite: “${r.best.setup} ${r.best.punch}”` : 'No joke was harmed by laughter during this show.';
  $('numbers').replaceChildren(...[['Laughs', r.laughs], ['Smiles', r.smiles], ['Silences', r.silences], ['Looked away or left', r.lookedAway + r.left]].map(([k, v]) => {
    const d = document.createElement('div');
    const dd = document.createElement('dd');
    const dt = document.createElement('dt');
    dd.textContent = v;
    dt.textContent = k;
    d.append(dd, dt);
    return d;
  }));
  $('verdict').textContent = `${r.favourite ? `Our critic says the audience prefers ${r.favourite}. ` : ''}The audience was watching ${r.attention}% of the time.`;
  gus.set({ mood: 'still', tone: r.stars >= 4 ? 'happy' : r.stars <= 2 ? 'sad' : 'normal', look: { x: -0.8, y: 0.2 } });
  screen('review');
}

// --- Choosing a camera ---
const phone = createPhoneCamera({
  api: window.toughCrowd.phone,
  onStream: (s) => {
    if (show && show.stream) show.failure = new Error('The phone connection was replaced, so the show stopped.');
    phoneStream = s;
    $('phone-how').hidden = true;
    refreshPlay();
  },
  onStatus: (state) => {
    if (state !== 'lost') return;
    if (show && show.stream && show.stream === phoneStream) show.failure = new Error('The phone disconnected, so the show stopped.');
    phoneStream = null;
    $('phone-how').hidden = false;
    $('phone-status').textContent = 'The phone disconnected. Tap Start camera on the phone to reconnect.';
    refreshPlay();
  },
});
function refreshPlay() { $('play').disabled = Boolean(show) || ($('camera').value === PHONE && !phoneStream); }
setInterval(() => {
  if (!phoneStream || show) return;
  const fps = phone.fps();
  $('phone-status').textContent = `Phone connected, ${fps.toFixed(0)} frames a second. ${fps >= 25 ? 'Good to go.' : 'Too slow: add light, or move closer to the router.'}`;
}, 500);

async function listCameras() {
  const chosen = $('camera').value;
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  $('camera').replaceChildren(...cams.map((d, i) => new Option(d.label || `Webcam ${i + 1}`, d.deviceId)), new Option('Use my phone (same Wi-Fi)', PHONE));
  if ([...$('camera').options].some((o) => o.value === chosen)) $('camera').value = chosen;
}
async function chooseCamera() {
  const usePhone = $('camera').value === PHONE;
  $('phone').hidden = $('phone-tip').hidden = !usePhone;
  $('error').textContent = '';
  phoneStream = null;
  refreshPlay();
  try {
    if (!usePhone) return await phone.stop();
    $('phone-how').hidden = false;
    $('phone-status').textContent = 'Preparing the link...';
    const { url, qr } = await phone.start();
    $('qr').src = qr;
    $('link').textContent = url;
    $('phone-status').textContent = 'Waiting for your phone...';
  } catch (e) { $('phone-status').textContent = ''; $('error').textContent = e.message; }
}

$('to-camera').onclick = () => { practice = false; screen('consent'); };
$('to-practice').onclick = () => { practice = true; play(); };
$('disagree').onclick = $('back').onclick = () => { if (!show) screen('welcome'); };
$('agree').onclick = async () => { screen('setup'); await listCameras(); if ($('camera').value !== PHONE || !phoneStream) chooseCamera(); };
$('camera').onchange = chooseCamera;
$('play').onclick = play;
$('end').onclick = () => { if (show) { show.stopped = true; if (sound) sound.hush(); } };
$('again').onclick = () => (practice ? play() : screen('setup'));
$('home').onclick = async () => { gus.set({ tone: 'normal', confidence: 40, look: { x: 0, y: 0 } }); screen('welcome'); await phone.stop(); phoneStream = null; };
window.addEventListener('beforeunload', () => { if (show) endSession(show); });
if (window.toughCrowd.simulated) {
  const p = document.createElement('p');
  p.textContent = 'SIMULATED: made-up scores, no Presage credits used';
  p.className = 'tag';
  p.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:5;font-size:13px';
  document.body.append(p);
}
screen('welcome');
