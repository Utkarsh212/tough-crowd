'use strict';
// The file name of a spoken line: a short fingerprint of its text (FNV-1a), so a changed line never plays old sound.
module.exports = function voiceId(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
};
