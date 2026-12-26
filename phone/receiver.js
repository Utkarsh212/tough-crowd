'use strict';
// Window side: receives the phone's video and turns it into a steady 640x360 stream, whatever size or
// rotation WebRTC delivers. Works with the same code as a normal webcam stream.
// Frames are read straight from the track, not from a <video>, so they keep coming if the window is hidden.
const { WIDTH, HEIGHT, cropFor, nextPan, previewPosition } = require('./crop');
const NO_FRAMES_MS = 8000; // longer than a Wi-Fi hiccup; closing the phone page is noticed at once in another way

function createPhoneCamera({ api, onStatus, onStream }) {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  let peer = null; // { pc, channel, reader, stream, preview, watchdog, lastFrame }
  let times = [];
  let size = '';
  let shape = null;
  let pan = 0.5;
  let faceY = null;
  let quality = { freezes: 0, longestFreezeMs: 0 };
  let network = {};

  function dropPeer() {
    const p = peer;
    peer = null;
    times = [];
    size = '';
    pan = 0.5;
    faceY = null;
    if (!p) return;
    clearInterval(p.watchdog);
    p.pc.ontrack = null;
    p.pc.onconnectionstatechange = null;
    p.pc.ondatachannel = null;
    if (p.channel) p.channel.onclose = null;
    if (p.reader) p.reader.cancel().catch(() => {});
    if (p.preview) p.preview.getTracks().forEach((t) => t.stop());
    if (p.stream) p.stream.getTracks().forEach((t) => t.stop());
    p.pc.close();
  }

  async function pump(p, track) {
    const generator = new MediaStreamTrackGenerator({ kind: 'video' });
    const writer = generator.writable.getWriter();
    p.reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
    try {
      while (peer === p) {
        const { done, value: frame } = await p.reader.read();
        if (done) break;
        const w = frame.displayWidth;
        const h = frame.displayHeight;
        let out = frame;
        if (w !== WIDTH || h !== HEIGHT || frame.codedWidth !== WIDTH || frame.codedHeight !== HEIGHT) {
          pan = nextPan(pan, faceY, w, h);
          const c = cropFor(w, h, pan);
          ctx.fillStyle = '#000';
          ctx.fillRect(0, 0, WIDTH, HEIGHT);
          ctx.drawImage(frame, c.sx, c.sy, c.sw, c.sh, c.dx, c.dy, c.dw, c.dh);
          out = new VideoFrame(canvas, { timestamp: frame.timestamp });
          frame.close();
        }
        if (peer !== p) { out.close(); break; }
        const now = performance.now();
        const gap = now - p.lastFrame;
        if (p.stream && gap > 500) {
          quality.freezes++;
          quality.longestFreezeMs = Math.max(quality.longestFreezeMs, Math.round(gap));
        }
        p.lastFrame = now;
        times.push(now);
        while (now - times[0] > 2000) times.shift();
        size = `${w}x${h}`;
        shape = { w, h };
        if (!p.stream) {
          p.stream = new MediaStream([generator]);
          onStream(p.stream);
        }
        await writer.write(out);
      }
    } catch (e) {
      if (peer === p) console.log('phone video stopped', e.message);
    }
  }

  // Network facts for the report at the end of a show.
  async function readNetwork(p) {
    const all = await p.pc.getStats().catch(() => []);
    if (peer !== p) return;
    all.forEach((s) => {
      if (s.type === 'inbound-rtp' && s.kind === 'video') network = { ...network, lost: s.packetsLost, received: s.packetsReceived, jitterMs: Math.round(s.jitter * 1000) };
      if (s.type === 'candidate-pair' && s.nominated && s.currentRoundTripTime !== undefined) network.maxRoundTripMs = Math.max(network.maxRoundTripMs || 0, Math.round(s.currentRoundTripTime * 1000));
    });
  }

  async function onOffer({ id, sdp }) {
    dropPeer(); // the newest phone wins
    const pc = new RTCPeerConnection();
    const p = peer = { pc, lastFrame: 0 };
    const lost = () => { if (peer === p) { dropPeer(); onStatus('lost'); } };
    try {
      pc.ontrack = (e) => {
        p.lastFrame = performance.now() + 5000; // extra time for the first frame
        p.watchdog = setInterval(() => { if (performance.now() - p.lastFrame > NO_FRAMES_MS) lost(); else readNetwork(p); }, 1000);
        p.preview = new MediaStream([e.track.clone()]);
        pump(p, e.track);
      };
      pc.ondatachannel = (e) => {
        p.channel = e.channel;
        p.channel.onclose = lost; // quickest sign that the phone stopped
      };
      pc.onconnectionstatechange = () => {
        if (['failed', 'closed'].includes(pc.connectionState)) lost();
      };
      await pc.setRemoteDescription({ type: 'offer', sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await new Promise((resolve) => {
        if (pc.iceGatheringState === 'complete') return resolve();
        const t = setTimeout(resolve, 2000);
        pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); resolve(); } };
      });
      api.answer({ id, sdp: pc.localDescription.sdp });
    } catch (e) {
      console.log('phone offer failed', e.message);
      api.answer({ id, sdp: null });
      lost();
    }
  }
  api.onOffer(onOffer);

  return {
    start: () => api.start(),
    stop: async () => { dropPeer(); await api.stop(); },
    // Measured over the last 2 seconds.
    fps: () => (times.length > 1 && performance.now() - times[times.length - 1] < 500
      ? (times.length - 1) / ((times[times.length - 1] - times[0]) / 1000) : 0),
    size: () => size,
    // The phone's own picture, sharper than the frame made for the face reader.
    preview: () => (peer ? peer.preview : null),
    previewPosition: () => (faceY === null || !shape ? null : previewPosition(faceY, shape.w, shape.h, pan)),
    // Where the face is in the frame, from -1 (top) to 1 (bottom), so the crop can follow it. null: no face.
    follow: (y) => { faceY = y; },
    resetQuality: () => { quality = { freezes: 0, longestFreezeMs: 0 }; network = {}; },
    quality: () => ({ ...quality, ...network }),
    // Shows a message on the phone. False if the phone cannot receive it.
    send: (message) => {
      const ch = peer && peer.channel;
      if (!ch || ch.readyState !== 'open') return false;
      try { ch.send(JSON.stringify(message)); return true; } catch { return false; }
    },
  };
}

module.exports = { createPhoneCamera };
