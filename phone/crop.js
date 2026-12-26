'use strict';
// Which part of the phone's picture is used, and where it goes in the 640x360 frame the face reader gets.
// Sideways phone: a wide strip. Upright phone: a square, placed in the middle. The face ends up about the same size.
const WIDTH = 640;
const HEIGHT = 360;
const EASY = 0.2; // the face may sit this far from the middle before the crop moves
const SPEED = 0.012; // share of the distance covered per frame: slow, so it never looks like head movement

// `pan` runs from 0 (top of the picture) to 1 (bottom).
function cropFor(w, h, pan = 0.5) {
  const upright = h > w;
  const sh = Math.min(h, upright ? w : (w * HEIGHT) / WIDTH);
  const sw = upright ? sh : Math.min(w, (sh * WIDTH) / HEIGHT);
  const dw = upright ? HEIGHT : WIDTH;
  return { upright, sx: (w - sw) / 2, sy: (h - sh) * pan, sw, sh, dx: (WIDTH - dw) / 2, dy: 0, dw, dh: HEIGHT };
}

// Moves the crop towards the face. faceY is the nose in the cropped frame: -1 top, 1 bottom, null if there is no face.
function nextPan(pan, faceY, w, h) {
  const { sh } = cropFor(w, h);
  const room = h - sh;
  if (faceY === null || room < 1 || Math.abs(faceY) < EASY) return pan;
  return Math.max(0, Math.min(1, pan + (faceY * (sh / 2) * SPEED) / room));
}

// The small preview is a 16:9 box filled by the phone's own picture (object-fit: cover). Returns the vertical
// object-position in % that puts the nose just below the middle. faceY is the nose in the cropped frame.
function previewPosition(faceY, w, h, pan) {
  const { sy, sh } = cropFor(w, h, pan);
  const nose = (sy + ((faceY + 1) / 2) * sh) / h;
  const tall = ((h / w) * WIDTH * 100) / HEIGHT; // height of the picture in % of the box
  if (tall <= 100) return 50;
  return Math.max(0, Math.min(100, (100 * (56 - nose * tall)) / (100 - tall)));
}

module.exports = { WIDTH, HEIGHT, cropFor, nextPan, previewPosition };
