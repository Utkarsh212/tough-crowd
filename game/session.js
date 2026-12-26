'use strict';
// Reads a face with Presage: takes a camera stream and reports readings. Face metrics only, telemetry off.
// If Presage stops because of a connection hiccup, it is started again with the same camera.
const { SmartSpectraSDK, ValidationCode, ProcessingStatus, faceMetrics } = require('@smartspectra/node-sdk/renderer');
const { decodeMetrics } = require('@smartspectra/node-sdk/messages');
const { headTurn } = require('../signal-test/analysis');

const HAPPY = 5;
const MAX_RESTARTS = 4;
const RESTART_WAIT_MS = 700;
const SILENT_MS = 5000; // the camera delivers, but Presage takes no frames for this long: start again

function startSession({ apiKey, stream, reader, onHint, onError }) {
  const track = stream.getVideoTracks()[0];
  const { width = 640, height = 360 } = track.getSettings();
  const stats = { framesRead: 0, freezes: 0, longestFreezeMs: 0, restarts: 0, errors: [] };
  let sdk = null;
  let open = true;
  let restarting = false;
  let lastSent = 0;

  function fail(error) {
    if (!open) return;
    stop();
    onError(error);
  }

  function restart(why) {
    if (!open || restarting) return;
    console.log(`Presage stopped (${why}), starting it again`);
    if (stats.restarts >= MAX_RESTARTS) { fail(new Error(`The connection to Presage keeps failing (${why}). Check the internet connection and try again.`)); return; }
    stats.restarts++;
    restarting = true;
    reader.hold(performance.now());
    const old = sdk;
    sdk = null;
    if (old) old.destroy();
    setTimeout(() => {
      restarting = false;
      if (open) launch().catch((e) => { if (e.retryable === false && e.code) fail(e); else restart(e.message); });
    }, RESTART_WAIT_MS * stats.restarts);
  }

  function launch() {
    const me = sdk = new SmartSpectraSDK({ apiKey, requestedMetrics: [...faceMetrics], enableTelemetry: false });
    const on = (event, fn) => me.on(event, (...args) => { if (open && sdk === me) fn(...args); }); // ignore a replaced session
    lastSent = performance.now();
    on('metrics', (buf) => {
      const t = performance.now();
      const face = decodeMetrics(buf).face;
      if (!face) return;
      for (const e of face.expression || []) {
        if (!e.scores || !e.scores.length) continue;
        const happy = e.scores.find((s) => Number(s.type) === HAPPY);
        reader.addHappy(t, happy ? happy.confidence : 0);
      }
      for (const l of face.landmarks || []) {
        const turn = headTurn(l.value);
        if (turn === null) continue;
        // Where the nose is in the picture, -1 to 1, mirrored so it matches the player's own left and right.
        const nose = l.value[1];
        const pixels = l.value[454].x > 2;
        reader.addTurn(t, turn, { x: 1 - 2 * (pixels ? nose.x / width : nose.x), y: 2 * (pixels ? nose.y / height : nose.y) - 1 });
      }
    });
    on('frameSentThrough', (sent) => {
      if (!sent) return;
      const t = performance.now();
      if (stats.framesRead && t - lastSent > 500) {
        stats.freezes++;
        stats.longestFreezeMs = Math.max(stats.longestFreezeMs, Math.round(t - lastSent));
      }
      lastSent = t;
      stats.framesRead++;
      reader.addFrame(t);
    });
    on('validationStatus', (code, _ts, hint) => {
      const name = Object.keys(ValidationCode).find((k) => ValidationCode[k] === code) || '';
      onHint(name === 'kOk' ? '' : hint || name.slice(1));
    });
    on('processingStatus', (s) => { if (s === ProcessingStatus.kError) setTimeout(() => { if (sdk === me) restart('it reported an error'); }, 200); });
    on('error', (code, message, retryable) => {
      console.log('Presage error', code, message, retryable ? '(can be retried)' : '(final)');
      stats.errors.push(code);
      if (retryable) restart(message);
      else fail(new Error(`Presage error ${code}: ${message}`));
    });
    me.useMediaStream(stream);
    return me.start();
  }

  // Presage can also go quiet without an error. If the camera itself is frozen, a restart would not help.
  const watchdog = setInterval(() => {
    const now = performance.now();
    if (!restarting && stats.framesRead && now - lastSent > SILENT_MS && reader.cameraAlive(now)) restart('it went quiet');
  }, 500);

  function stop() {
    if (!open) return;
    open = false;
    clearInterval(watchdog);
    if (sdk) sdk.destroy(); // ends the paid session at once
    sdk = null;
  }
  return { ready: launch(), stop, stats };
}

module.exports = { startSession };
