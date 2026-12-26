'use strict';
// Gus's voice (recorded lines, see voice/make-voice.mjs) and a few sounds made in code. Never uses the microphone.
const voiceId = require('./voice-id');

speechSynthesis.getVoices(); // starts loading the list early, so Gus has a voice for his first line

const BREATH_MS = 180; // a short breath after each recorded line

// getLine(id) resolves with the bytes of a recorded line, or null.
function createSound({ onSpeaking = () => {}, getLine = async () => null } = {}) {
  const ctx = new AudioContext();
  const out = ctx.createGain();
  out.gain.value = 0.5;
  out.connect(ctx.destination);
  let voiceOn = true;
  let current = null;

  // Only voices that run on this computer: some others send the text to an online service.
  const voice = () => {
    const local = speechSynthesis.getVoices().filter((v) => v.localService && v.lang.startsWith('en'));
    return local.find((v) => /david|mark|george|daniel|alex/i.test(v.name)) || local[0] || null;
  };

  async function recording(text) {
    const bytes = await getLine(voiceId(text));
    if (!bytes) throw new Error('not recorded');
    return ctx.decodeAudioData(bytes);
  }

  const readingMs = (text) => 700 + text.length * 58;

  // Recorded lines go through a meter, so Gus's mouth can follow the sound.
  const meter = ctx.createAnalyser();
  meter.fftSize = 512;
  meter.connect(ctx.destination);
  const samples = new Float32Array(meter.fftSize);

  function hush() {
    const c = current;
    current = null;
    speechSynthesis.cancel();
    if (c) c.finish();
  }

  // 0 (silent) to 1 (loud) for a recorded line, or null when there is nothing to measure.
  function loudness() {
    if (!current || !current.source) return null;
    meter.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const v of samples) sum += v * v;
    return Math.min(1, Math.sqrt(sum / samples.length) * 6);
  }

  // Resolves when the line has been spoken, or when hush() cuts it off.
  function say(text, { tone = 'normal', confidence = 50 } = {}) {
    hush();
    return new Promise((resolve) => {
      let timer = null;
      const me = current = {
        source: null,
        finish: () => {
          clearTimeout(timer);
          if (me.source) { me.source.onended = null; me.source.stop(); }
          onSpeaking(false);
          resolve();
        },
      };
      const done = () => { if (current === me) { current = null; me.finish(); } };
      const later = (ms) => { clearTimeout(timer); timer = setTimeout(done, ms); };
      const nerves = (50 - confidence) / 50; // -1 calm, 1 terrified
      onSpeaking(true);
      if (!voiceOn) { later(readingMs(text)); return; }
      later(readingMs(text) * 2 + 3000); // in case a voice never reports its end

      recording(text).then((buffer) => {
        if (current !== me) return;
        me.source = ctx.createBufferSource();
        me.source.buffer = buffer;
        // A little faster and higher when he is nervous.
        const rate = 1 + nerves * 0.04 + (tone === 'panic' ? 0.03 : 0) + (tone === 'happy' ? 0.02 : 0) - (tone === 'sad' ? 0.05 : 0);
        me.source.playbackRate.value = Math.max(0.93, Math.min(1.08, rate));
        me.source.connect(meter);
        me.source.onended = () => later(BREATH_MS);
        me.source.start();
      }).catch(() => { if (current === me) speakWithComputer(text, tone, nerves, done, later); });
    });
  }

  // For lines without a recording, for example after changing the script.
  function speakWithComputer(text, tone, nerves, done, later) {
    const v = voice();
    if (!v) { later(readingMs(text)); return; }
    const began = performance.now();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = v;
    u.rate = Math.max(0.9, Math.min(1.35, 1.08 + nerves * 0.1 + (tone === 'panic' ? 0.12 : 0) - (tone === 'sad' ? 0.15 : 0)));
    u.pitch = Math.max(0.7, Math.min(1.7, 1.15 + nerves * 0.2 + (tone === 'panic' ? 0.25 : 0) + (tone === 'happy' ? 0.15 : 0) - (tone === 'sad' ? 0.3 : 0)));
    const mine = current;
    // If the voice fails, the caption still stays up long enough to read.
    u.onend = u.onerror = () => { if (current === mine) later(Math.max(0, began + text.length * 40 - performance.now())); };
    speechSynthesis.speak(u);
  }

  function noise(at, length, { type = 'highpass', freq = 6000, gain = 0.3 } = {}) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp((-4 * i) / data.length);
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    src.buffer = buffer;
    filter.type = type;
    filter.frequency.value = freq;
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(out);
    src.start(at);
  }
  function tone(at, length, from, to, { gain = 0.4, type = 'sine' } = {}) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + length);
    osc.connect(g).connect(out);
    osc.start(at);
    osc.stop(at + length);
  }
  return {
    say,
    hush,
    loudness,
    setVoice: (on) => { voiceOn = on; if (!on) hush(); },
    hasVoice: () => Boolean(voice()),
    rimshot() {
      const t = ctx.currentTime + 0.02;
      tone(t, 0.14, 210, 120); noise(t, 0.1, { freq: 1800 });
      tone(t + 0.17, 0.16, 150, 80); noise(t + 0.17, 0.1, { freq: 1400 });
      noise(t + 0.42, 0.9, { freq: 7000, gain: 0.35 });
    },
    crickets() {
      const t = ctx.currentTime + 0.05;
      for (let c = 0; c < 4; c++) for (let i = 0; i < 3; i++) tone(t + c * 0.55 + i * 0.07, 0.05, 4300, 4200, { gain: 0.07, type: 'triangle' });
    },
    ding() { tone(ctx.currentTime + 0.01, 0.5, 880, 1320, { gain: 0.18 }); },
    applause(strength = 1) {
      const t = ctx.currentTime;
      for (let i = 0; i < 160 * strength; i++) noise(t + Math.random() * 3, 0.03, { type: 'bandpass', freq: 900 + Math.random() * 1600, gain: 0.25 });
    },
    close() { hush(); ctx.close(); },
  };
}

module.exports = { createSound };
