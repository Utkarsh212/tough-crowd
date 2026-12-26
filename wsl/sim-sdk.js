'use strict';
// SIMULATED signals for development. Never contacts Presage, never looks at the picture.
// Repeats a 12 s loop: neutral, smile, talk, look away (3 s each).
const { Metrics } = require('@smartspectra/node-sdk/messages');

// --sim-fail: after 20 s, fail once the way a lost internet connection does. For testing the restart.
let failAfterMs = process.argv.includes('--sim-fail') ? 20000 : Infinity;

class SmartSpectraSDK {
  constructor() { this.h = {}; this.on_ = false; }
  on(name, fn) { this.h[name] = fn; return this; }
  useCustomInput() { return this; }
  start() { this.on_ = true; this.t0 = Date.now(); this.h.processingStatus?.(1); }
  stopAsync() { this.on_ = false; return Promise.resolve(); }
  reset() { this.on_ = false; }
  destroy() { this.on_ = false; return Promise.resolve(); }
  requestInsight() { throw new Error('not simulated'); }
  sendFrame(buffer, width, height, stride, _format, ts) {
    if (this.failed) throw new Error('SmartSpectra is not in a valid state for this operation.');
    if (!this.on_) return;
    if (Date.now() - this.t0 > failAfterMs) {
      failAfterMs = Infinity;
      this.failed = true;
      this.h.error?.(5, 'simulated network error', true);
      return;
    }
    if (buffer.length !== stride * height) throw new Error(`bad frame: ${buffer.length} bytes for ${width}x${height}`);
    const phase = Math.floor((Date.now() - this.t0) / 3000) % 4;
    const points = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
    points[234] = { x: 0.3, y: 0.5 };
    points[454] = { x: 0.7, y: 0.5 };
    points[1] = { x: phase === 3 ? 0.62 : 0.5, y: 0.5 };
    const happy = (phase === 1 ? 85 : 4) + Math.random() * 5;
    const metrics = Metrics.encode(Metrics.fromObject({
      face: {
        expression: [{ timestamp: ts, scores: [{ type: 5, confidence: happy }, { type: 6, confidence: 95 - happy }] }],
        talking: [{ timestamp: ts, detected: phase === 2, stable: true }],
        landmarks: [{ timestamp: ts, value: points }],
      },
    })).finish();
    this.h.frameSentThrough?.(true, ts);
    this.h.metrics?.(Buffer.from(metrics), ts);
  }
}

module.exports = { SmartSpectraSDK, ProcessingStatus: {} };
