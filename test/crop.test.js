'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { cropFor, nextPan, previewPosition, WIDTH, HEIGHT } = require('../phone/crop');

test('nothing is stretched, and the crop stays inside the picture', () => {
  for (const [w, h] of [[480, 640], [360, 640], [240, 320], [640, 480], [640, 360], [1280, 720], [480, 480]]) {
    for (const pan of [0, 0.5, 1]) {
      const c = cropFor(w, h, pan);
      assert.ok(Math.abs(c.dw / c.sw - c.dh / c.sh) < 0.01, `${w}x${h} is stretched`);
      assert.ok(c.sx >= 0 && c.sy >= 0 && c.sx + c.sw <= w + 0.01 && c.sy + c.sh <= h + 0.01);
      assert.ok(c.dx >= 0 && c.dx + c.dw <= WIDTH && c.dh === HEIGHT);
    }
  }
});

test('an upright phone gives a face of about the same size as a sideways one', () => {
  const upright = cropFor(480, 640);
  const sideways = cropFor(640, 480);
  assert.strictEqual(upright.sw, 480); // the full width of the picture is kept
  // Both pictures use the same lens, so a face is equally large in both before the crop.
  const ratio = (upright.dh / upright.sh) / (sideways.dh / sideways.sh);
  assert.ok(ratio >= 0.7 && ratio <= 1, `ratio ${ratio}`);
});

test('the crop follows a face near the top, then rests', () => {
  const [w, h] = [480, 640];
  const nose = 150; // in the phone's picture
  let pan = 0.5;
  const seen = [];
  for (let i = 0; i < 600; i++) {
    const { sy, sh } = cropFor(w, h, pan);
    const before = pan;
    pan = nextPan(pan, ((nose - sy) / sh) * 2 - 1, w, h);
    assert.ok(Math.abs(pan - before) * (h - sh) < 4, 'moves only a few pixels a frame');
    seen.push(pan);
  }
  const { sy, sh } = cropFor(w, h, pan);
  assert.ok(Math.abs(((nose - sy) / sh) * 2 - 1) < 0.4);
  assert.strictEqual(seen[598], seen[599]);
  assert.strictEqual(nextPan(0.3, null, w, h), 0.3, 'stays put without a face');
});

test('the preview fills its box and keeps the nose in view', () => {
  for (const [w, h] of [[480, 640], [360, 640], [640, 480]]) {
    for (const pan of [0, 0.5, 1]) {
      for (let y = -1; y <= 1; y += 0.1) {
        const pos = previewPosition(y, w, h, pan);
        assert.ok(pos >= 0 && pos <= 100); // within 0 to 100 there is never an empty edge
        const { sy, sh } = cropFor(w, h, pan);
        const tall = ((h / w) * 1600) / 9;
        const nose = ((100 - tall) * pos) / 100 + ((sy + ((y + 1) / 2) * sh) / h) * tall;
        if (pos > 0 && pos < 100) assert.ok(Math.abs(nose - 56) < 0.01, `nose at ${nose}`);
      }
    }
  }
  assert.strictEqual(previewPosition(0, 640, 360, 0.5), 50); // already the right shape
});
