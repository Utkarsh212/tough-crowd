// Records every line of game/script.js with Kokoro, a free AI voice (Apache 2.0) that runs on this computer.
// Needed only after changing the script. Lines that already have a sound file are skipped.
//
//   mkdir voice-tools && cd voice-tools
//   npm install kokoro-js@1.2.1 wasm-media-encoders@0.7.0
//   node <this folder>/make-voice.mjs            (downloads the 326 MB voice model the first time)
//   node <this folder>/make-voice.mjs 0 3        (optional: part 1 of 3, to run three at the same time)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const VOICE = 'am_puck';
const RATE = 24000;
const LOUDNESS = 0.11;
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'lines');
const game = createRequire(import.meta.url);
// Packages come from the folder you run this in, not from the game.
const load = (file) => import(pathToFileURL(path.join(process.cwd(), 'node_modules', file)));
const { JOKES, LINES } = game('../game/script.js');
const voiceId = game('../game/voice-id.js');

const speeds = new Map();
const add = (lines, speed) => lines.flat().forEach((l) => speeds.set(l, speed));
for (const [name, value] of Object.entries(LINES)) {
  const speed = { panic: 1.08, meltdown: 1.08, gone: 1.12, away: 1.06, laugh: 1.08, late: 1.06, leftForGood: 0.95 }[name] || 1.02;
  add(Array.isArray(value) ? value : Object.values(value), speed);
}
for (const j of JOKES) { add([j.setup], 1); add([j.punch], 1); add([j.flop], 1.06); }

const [part = 0, parts = 1] = process.argv.slice(2).map(Number);
const todo = [...speeds].filter(([text], i) => i % parts === part && !fs.existsSync(path.join(out, `${voiceId(text)}.mp3`)));
if (part === 0) { // sounds of lines that no longer exist
  const wanted = new Set([...speeds.keys()].map((t) => `${voiceId(t)}.mp3`));
  for (const f of fs.readdirSync(out)) if (f.endsWith('.mp3') && !wanted.has(f)) fs.unlinkSync(path.join(out, f));
}
if (!todo.length) { console.log('nothing to record'); process.exit(0); }

const { KokoroTTS } = await load('kokoro-js/dist/kokoro.js');
const { env } = await load('@huggingface/transformers/dist/transformers.node.mjs');
const { createMp3Encoder } = await load('wasm-media-encoders/dist/es/index.mjs');
env.cacheDir = path.join(process.cwd(), 'models');
const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'cpu' });
const mp3 = await createMp3Encoder();

const limit = Number(process.env.LIMIT) || Infinity;
for (const [text, speed] of todo.slice(0, limit)) {
  const { audio } = await tts.generate(text, { voice: VOICE, speed });
  // Cut the silence at both ends: timing matters in comedy.
  let from = 0;
  let to = audio.length - 1;
  while (from < to && Math.abs(audio[from]) < 0.012) from++;
  while (to > from && Math.abs(audio[to]) < 0.012) to--;
  const clip = audio.slice(Math.max(0, from - RATE * 0.03), Math.min(audio.length, to + RATE * 0.12));
  let max = 0;
  let sum = 0;
  let loud = 0;
  for (const v of clip) { max = Math.max(max, Math.abs(v)); if (Math.abs(v) > 0.01) { sum += v * v; loud++; } }
  const gain = Math.min(0.95 / max, LOUDNESS / Math.sqrt(sum / loud));
  for (let i = 0; i < clip.length; i++) clip[i] *= gain;
  mp3.configure({ sampleRate: RATE, channels: 1, bitrate: 48 });
  const bytes = Buffer.concat([Buffer.from(mp3.encode([clip])), Buffer.from(mp3.finalize())]);
  fs.writeFileSync(path.join(out, `${voiceId(text)}.mp3`), bytes);
  const seconds = clip.length / RATE;
  console.log(`${voiceId(text)} ${seconds.toFixed(1)}s ${(1000 * seconds / text.length).toFixed(0)}ms/letter gain ${gain.toFixed(2)} ${text}`);
}
