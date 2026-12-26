'use strict';
const { SmartSpectraSDK, ProcessingStatus, ValidationCode, faceMetrics } = require('@smartspectra/node-sdk/renderer');
const { decodeMetrics } = require('@smartspectra/node-sdk/messages');
const { createPhoneCamera } = require('../phone/receiver');
const { STEPS, headTurn, analyse } = require('./analysis');

const EXPRESSIONS = ['UNSPECIFIED', 'ANGRY', 'CONTEMPT', 'DISGUST', 'FEAR', 'HAPPY', 'NEUTRAL', 'SAD', 'SURPRISE'];
const HAPPY = 5;
const FIRST_FACE_TIMEOUT_MS = 30000;
const GET_READY_S = 5; // time to walk from Start to the camera, before any credits are used
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let sdk = null;
let stream = null;
let rec = null;
let runId = 0;
let running = false;
let phoneStream = null;
let phoneLost = false;
let practice = false;

function emptyRecording() {
  return { happy: [], talking: [], turn: [], top: [], delay: [], frames: [], validation: {}, errors: [] };
}

function meter(name, fraction, text) {
  $(`b-${name}`).style.width = `${Math.max(0, Math.min(1, fraction)) * 100}%`;
  $(`v-${name}`).textContent = text;
}

function onMetrics(buf) {
  const t = performance.now();
  const face = decodeMetrics(buf).face;
  if (!face || !rec) return;
  for (const e of face.expression || []) {
    const scores = (e.scores || []).map((s) => ({ type: Number(s.type), v: s.confidence }));
    if (!scores.length) continue;
    const happy = scores.find((s) => s.type === HAPPY)?.v ?? 0;
    const top = scores.reduce((a, b) => (b.v > a.v ? b : a));
    rec.happy.push({ t, v: happy });
    rec.top.push({ t, v: EXPRESSIONS[top.type] || String(top.type) });
    const delay = Date.now() - Number(e.timestamp) / 1000;
    if (delay > -50 && delay < 10000) rec.delay.push(delay); // skipped if the SDK uses another clock
    meter('happy', happy / 100, happy.toFixed(0));
    $('v-top').textContent = EXPRESSIONS[top.type] || top.type;
  }
  for (const s of face.talking || []) {
    rec.talking.push({ t, v: s.detected ? 1 : 0 });
    meter('talk', s.detected ? 1 : 0, s.detected ? 'yes' : 'no');
  }
  for (const l of face.landmarks || []) {
    const v = headTurn(l.value);
    if (v === null) continue;
    rec.turn.push({ t, v });
    meter('turn', Math.abs(v) * 2, v.toFixed(2));
  }
}

// Shows an instruction here and on the phone. phase: wait, ready, now or end.
function cue(phase, text, { left = 0, say = '', step = '' } = {}) {
  $('cue').textContent = phase === 'ready' ? `Get ready: ${text}` : text;
  $('count').textContent = left ? String(left) : '';
  return phone.send({ type: 'cue', phase, text, left, say, step, practice });
}

function beep(audio) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  gain.gain.value = 0.15;
  osc.frequency.value = 660;
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + 0.18);
}

async function closeSession() {
  const s = sdk;
  const cam = stream;
  sdk = null;
  stream = null;
  if (cam && cam !== phoneStream) cam.getTracks().forEach((track) => track.stop()); // camera light off first
  $('preview').srcObject = phoneStream;
  if (s) s.destroy();
}

async function run() {
  const id = ++runId;
  const usePhone = $('camera').value === PHONE;
  running = true;
  phoneLost = false;
  $('camera').disabled = true;
  const live = () => {
    if (id !== runId) throw new Error('stopped');
    if (usePhone && phoneLost) throw new Error('The phone disconnected, so the test stopped.');
  };
  $('start').disabled = true;
  $('stop').disabled = false;
  $('error').textContent = '';
  $('result').hidden = true;
  rec = emptyRecording();
  const audio = new AudioContext();
  const windows = {};
  let saved = false;
  try {
    const apiKey = await window.toughCrowd.getApiKey();
    if (!apiKey) throw new Error('No API key found. Copy .env.example to .env, paste your key after PRESAGE_API_KEY=, then restart.');

    practice = apiKey === 'simulated';

    // 640x360 because other builders reported larger frames fell under the SDK's frame-rate minimum.
    const deviceId = $('camera').value;
    const cam = usePhone ? phoneStream : await navigator.mediaDevices.getUserMedia({
      video: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 30 } },
    });
    if (!cam) throw new Error('Connect your phone first.');
    if (id !== runId) {
      if (!usePhone) cam.getTracks().forEach((track) => track.stop());
      live();
    }
    stream = cam;
    $('preview').srcObject = cam;

    for (let left = GET_READY_S; left > 0; left--) {
      live();
      const shown = cue('wait', usePhone ? 'Look at the phone. Starting soon' : 'Look at the screen. Starting soon',
        { left, say: left === GET_READY_S ? 'Starting soon. Look at the phone.' : '' });
      if (usePhone && !shown) throw new Error('The phone cannot show the steps. Reload the page on the phone and tap Start camera again.');
      await wait(1000);
    }
    live();

    // Face signals only: no pulse, breathing or HRV is requested.
    sdk = new SmartSpectraSDK({ apiKey, requestedMetrics: [...faceMetrics], enableTelemetry: false });
    let failure = null;
    let lastHint = '';
    sdk.on('metrics', onMetrics);
    sdk.on('frameSentThrough', (sent) => sent && rec.frames.push({ t: performance.now() }));
    sdk.on('processingStatus', (s) => {
      console.log('status', Object.keys(ProcessingStatus).find((k) => ProcessingStatus[k] === s));
    });
    sdk.on('validationStatus', (code, _ts, hint) => {
      const name = Object.keys(ValidationCode).find((k) => ValidationCode[k] === code) || String(code);
      rec.validation[name] = (rec.validation[name] || 0) + 1;
      const text = name === 'kOk' ? '' : hint || name.slice(1);
      $('hint').textContent = text || 'Your face is clear.';
      if (text !== lastHint) phone.send({ type: 'hint', text });
      lastHint = text;
    });
    sdk.on('error', (code, message, retryable) => {
      console.log('sdk error', code, message);
      rec.errors.push({ code, message, retryable });
      if (!retryable) failure = new Error(`SDK error ${code}: ${message}`);
      $('error').textContent = `SDK error ${code}: ${message}`;
    });
    sdk.useMediaStream(cam);
    cue('wait', 'Starting...');
    await sdk.start();

    const began = performance.now();
    cue('wait', 'Looking for your face...');
    while (!rec.happy.length || !rec.turn.length) {
      live();
      if (failure) throw failure;
      if (performance.now() - began > FIRST_FACE_TIMEOUT_MS) throw new Error('No face readings after 30 seconds. Check the light and that your face is centred.');
      await wait(100);
    }
    const firstReadingMs = Math.round(performance.now() - began);

    const hold = async (phase, step, seconds, say) => {
      const start = performance.now();
      const end = start + seconds * 1000;
      let shown = 0;
      while (performance.now() < end) {
        live();
        if (failure) throw failure;
        const left = Math.ceil((end - performance.now()) / 1000);
        if (left !== shown) cue(phase, step.label, { left, say: shown ? '' : say, step: `${STEPS.indexOf(step) + 1} of ${STEPS.length}` });
        shown = left;
        await wait(50);
      }
      return { start, end };
    };
    for (const step of STEPS) {
      if (step.prep) await hold('ready', step, step.prep, `Next: ${step.label}`);
      beep(audio);
      windows[step.id] = await hold('now', step, step.seconds, step.say);
    }
    beep(audio);

    const settings = cam.getVideoTracks()[0].getSettings();
    const report = {
      sdk: SmartSpectraSDK.version,
      camera: usePhone ? { phone: phone.size(), measuredFps: +phone.fps().toFixed(1) }
        : { width: settings.width, height: settings.height, frameRate: settings.frameRate },
      firstReadingMs,
      ...analyse(rec, windows),
      validation: rec.validation,
      errors: rec.errors,
    };
    // Scans cost credits, so keep the samples: thresholds can be retuned and the scan replayed without another one.
    const file = await window.toughCrowd.saveSignalLog({ ...report, raw: { windows, ...rec } });
    saved = true;
    cue('end', 'Done, thank you!', { say: 'Done, thank you' });
    $('result').textContent = `Saved to ${file}\n\n${JSON.stringify(report, null, 2)}`;
    $('result').hidden = false;
  } catch (err) {
    if (!saved && rec.turn.length) await window.toughCrowd.saveSignalLog({ incomplete: err.message, raw: { windows, ...rec } }).catch(() => {});
    if (err.message !== 'stopped') {
      console.log('run failed', err.code || '', err.message);
      $('error').textContent = err.message;
    }
    cue('end', 'Test stopped', { say: 'Test stopped' });
  } finally {
    audio.close();
    if (id === runId) {
      await closeSession();
      idle();
    }
  }
}

function idle() {
  running = false;
  $('camera').disabled = false;
  $('start').disabled = $('camera').value === PHONE && !phoneStream;
  $('stop').disabled = true;
}

// --- Camera choice: a webcam, or a phone on the same Wi-Fi ---
const PHONE = 'phone';
const phone = createPhoneCamera({
  api: window.toughCrowd.phone,
  onStream: (s) => {
    if (running) phoneLost = true; // the scan was using the previous connection
    phoneStream = s;
    $('preview').srcObject = s;
    $('phone-how').hidden = true;
    if (!running) idle();
  },
  onStatus: (state) => {
    if (state !== 'lost') return;
    phoneStream = null;
    phoneLost = true;
    if ($('camera').value === PHONE) {
      $('preview').srcObject = null;
      $('phone-how').hidden = false;
      $('phone-status').textContent = 'The phone disconnected. Tap Start camera on the phone to reconnect.';
    }
    if (!running) idle();
  },
});

setInterval(() => {
  if (!phoneStream) return;
  const fps = phone.fps();
  $('phone-status').textContent = `Phone connected: ${phone.size() || '...'}, ${fps.toFixed(0)} frames a second. `
    + (fps >= 25 ? 'Good to go. Press Start, then watch the phone: it shows every step.' : 'Too slow for a scan (needs 25 or more). Add light, or move closer to the router.');
}, 500);

async function listCameras() {
  const chosen = $('camera').value;
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  $('camera').replaceChildren(
    ...cams.map((d, i) => new Option(d.label || `Webcam ${i + 1}`, d.deviceId)),
    new Option('Use my phone as the camera (same Wi-Fi)', PHONE),
  );
  if ([...$('camera').options].some((o) => o.value === chosen)) $('camera').value = chosen;
}

async function chooseCamera() {
  $('error').textContent = '';
  const usePhone = $('camera').value === PHONE;
  $('phone').hidden = !usePhone;
  phoneStream = null;
  $('preview').srcObject = null;
  idle();
  try {
    if (!usePhone) return await phone.stop();
    $('phone-how').hidden = false;
    $('phone-status').textContent = 'Preparing the link...';
    const { url, qr } = await phone.start();
    $('qr').src = qr;
    $('link').textContent = url;
    $('phone-status').textContent = 'Waiting for your phone...';
  } catch (e) {
    $('phone-status').textContent = '';
    $('error').textContent = e.message;
  }
}
$('camera').addEventListener('change', chooseCamera);
navigator.mediaDevices.addEventListener('devicechange', () => { if (!running) listCameras(); });

$('start').addEventListener('click', run);
$('stop').addEventListener('click', async () => {
  runId++;
  await closeSession();
  idle();
});
window.addEventListener('beforeunload', closeSession);
listCameras().then(() => {
  if (location.hash === '#autostart') run();
  else if ($('camera').value === PHONE) chooseCamera(); // no webcam at all
});
