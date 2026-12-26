'use strict';
// Draws the club and Gus as SVG, and moves him every frame. Every pose comes from a few numbers
// (how scared, how happy, talking, where to look), so he can react to a face smoothly.

const bricks = () => {
  let out = '';
  for (let row = 0; row < 13; row++) {
    for (let col = -1; col < 15; col++) {
      const x = col * 92 + (row % 2 ? 46 : 0);
      const shade = ['#5a2f3f', '#54293a', '#603345', '#4f2737'][(row * 7 + col * 3 + 40) % 4];
      out += `<rect x="${x + 3}" y="${row * 42 + 3}" width="86" height="36" rx="4" fill="${shade}"/>`;
    }
  }
  return out;
};
const curtain = (flip) => `<g ${flip ? 'transform="translate(1280 0) scale(-1 1)"' : ''}>
  <path d="M0 0 H190 C200 170 176 330 128 470 C116 540 112 610 118 640 H0 Z" fill="#a3203a"/>
  <path d="M40 0 C48 200 40 420 30 640 H56 C64 420 74 200 70 0 Z" fill="#7d1530"/>
  <path d="M112 0 C118 180 104 360 84 500 C78 560 78 610 80 640 H98 C98 560 104 500 118 440 C140 300 146 150 140 0 Z" fill="#7d1530"/>
  <path d="M96 462 C120 474 136 470 146 456 L138 486 C124 494 108 494 92 484 Z" fill="#f2c14e"/></g>`;

const SCENE = `
<defs>
  <radialGradient id="pool"><stop offset="0" stop-color="#ffe9b0" stop-opacity=".75"/><stop offset="1" stop-color="#ffe9b0" stop-opacity="0"/></radialGradient>
  <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4d0" stop-opacity=".5"/><stop offset="1" stop-color="#fff4d0" stop-opacity=".06"/></linearGradient>
  <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a4a2b"/><stop offset="1" stop-color="#4a2a1a"/></linearGradient>
  <radialGradient id="dark" cx=".5" cy=".45" r=".72"><stop offset=".35" stop-color="#0d0713" stop-opacity="0"/><stop offset="1" stop-color="#0d0713" stop-opacity=".88"/></radialGradient>
  <clipPath id="mouthClip"><path id="mouthClipPath"/></clipPath>
</defs>
<rect width="1280" height="720" fill="#3d1c2b"/>${bricks()}
<g transform="translate(640 92)" text-anchor="middle" font-family="Impact, 'Arial Black', sans-serif">
  <rect x="-232" y="-56" width="464" height="92" rx="14" fill="#1c1022" stroke="#f2c14e" stroke-width="5"/>
  <text id="sign" y="14" font-size="60" letter-spacing="4" fill="#ffcf5c">TOUGH CROWD</text></g>
<rect y="546" width="1280" height="174" fill="url(#floor)"/>
${[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => `<path d="M${640 + (i - 4) * 120} 546 L${640 + (i - 4) * 230} 720" stroke="#3b2013" stroke-width="3" opacity=".6"/>`).join('')}
<path id="beamShape" d="M600 0 H680 L930 640 H350 Z" fill="url(#beam)"/>
<ellipse id="poolShape" cx="640" cy="640" rx="330" ry="62" fill="url(#pool)"/>
<g id="stool" transform="translate(890 520)"><path d="M-34 0 L-48 128 M34 0 L48 128 M-42 78 H42" stroke="#2a1710" stroke-width="10" stroke-linecap="round"/>
  <ellipse rx="54" ry="13" fill="#a7683a"/><ellipse cy="-3" rx="54" ry="12" fill="#c98349"/>
  <g id="glass"><path d="M-14 -50 H14 L10 -6 H-10 Z" fill="#cfeaf5" opacity=".55"/><path d="M-12 -32 H12 L10 -7 H-10 Z" fill="#8fd3f0" opacity=".8"/></g></g>
<g id="weed" opacity="0"><g id="weedSpin" fill="none" stroke="#c79a5b" stroke-width="4"><circle r="30"/><ellipse rx="30" ry="13"/><ellipse rx="13" ry="30"/><path d="M-22 -20 Q8 4 22 20 M-20 22 Q0 -6 22 -20 M-30 2 Q0 16 28 -8"/></g></g>
<ellipse cx="640" cy="650" rx="112" ry="16" fill="#000" opacity=".35"/>
<g id="gus">
  <g id="legL"><path d="M612 520 L604 640" stroke="#27324f" stroke-width="38" stroke-linecap="round"/><path d="M618 652 H570 Q568 634 592 632 H614 Z" fill="#15101c"/></g>
  <g id="legR"><path d="M668 520 L676 640" stroke="#2d3a5c" stroke-width="38" stroke-linecap="round"/><path d="M662 652 H710 Q712 634 688 632 H666 Z" fill="#15101c"/></g>
  <g id="upper">
    <g id="armR"><path d="M706 388 Q748 430 752 486" stroke="#d8922f" stroke-width="36" stroke-linecap="round" fill="none"/>
      <g id="handR" transform="translate(753 500)"><circle r="19" fill="#f3bd94"/><path d="M8 -12 L22 -24 M14 -3 L31 -8 M13 7 L30 9" stroke="#f3bd94" stroke-width="9" stroke-linecap="round"/></g></g>
    <path d="M572 378 Q640 342 708 378 L722 530 Q640 552 558 530 Z" fill="#e8a33d"/>
    <path d="M612 362 L640 470 L668 362 Q640 350 612 362 Z" fill="#fbf4e6"/>
    <path d="M612 362 L596 404 L622 420 L640 476 L640 540 M668 362 L684 404 L658 420 L640 476" fill="none" stroke="#b9761f" stroke-width="5" stroke-linejoin="round"/>
    <ellipse id="pitL" cx="586" cy="430" rx="15" ry="26" fill="#a9661a" opacity="0"/><ellipse id="pitR" cx="694" cy="430" rx="15" ry="26" fill="#a9661a" opacity="0"/>
    <circle cx="640" cy="496" r="5" fill="#8a5413"/><circle cx="640" cy="520" r="5" fill="#8a5413"/>
    <g id="bow"><path d="M640 374 L606 356 V392 Z M640 374 L674 356 V392 Z" fill="#c9304a"/><circle cx="640" cy="374" r="9" fill="#96203a"/></g>
    <g id="head">
      <rect x="620" y="322" width="40" height="46" rx="16" fill="#e0a57c"/>
      <ellipse cx="556" cy="258" rx="17" ry="24" fill="#eeb389"/><ellipse cx="724" cy="258" rx="17" ry="24" fill="#eeb389"/>
      <path d="M560 238 Q556 150 640 148 Q724 150 720 238 Q722 344 640 348 Q558 344 560 238 Z" fill="#f6c6a0"/>
      <path d="M556 232 Q540 156 592 132 Q588 112 618 122 Q640 92 668 118 Q704 108 704 140 Q742 164 724 232 Q712 196 692 184 Q640 200 588 184 Q566 200 556 232 Z" fill="#6b3a24"/>
      <path d="M634 124 Q628 88 660 80 Q650 102 662 120 Z" fill="#6b3a24"/>
      <ellipse id="blushL" cx="584" cy="290" rx="20" ry="12" fill="#f0776a" opacity=".3"/><ellipse id="blushR" cx="696" cy="290" rx="20" ry="12" fill="#f0776a" opacity=".3"/>
      <g id="eyeL"><ellipse id="whiteL" cx="606" cy="246" rx="24" ry="27" fill="#fff"/><circle id="pupilL" cx="606" cy="246" r="9" fill="#1c1022"/></g>
      <g id="eyeR"><ellipse id="whiteR" cx="674" cy="246" rx="24" ry="27" fill="#fff"/><circle id="pupilR" cx="674" cy="246" r="9" fill="#1c1022"/></g>
      <g fill="none" stroke="#2b1a35" stroke-width="5"><circle cx="606" cy="246" r="32"/><circle cx="674" cy="246" r="32"/><path d="M638 244 H642 M574 242 L560 236 M706 242 L720 236"/></g>
      <path id="browL" stroke="#4d2817" stroke-width="10" stroke-linecap="round" fill="none"/><path id="browR" stroke="#4d2817" stroke-width="10" stroke-linecap="round" fill="none"/>
      <path d="M640 252 Q664 284 642 288 Q622 288 628 274" fill="#eeb082" stroke="#d1905f" stroke-width="3"/>
      <path id="mouth" fill="#5c1626" stroke="#8a3b34" stroke-width="4" stroke-linejoin="round"/>
      <g clip-path="url(#mouthClip)"><path id="teeth" fill="#fff"/><ellipse id="tongue" cx="640" rx="20" ry="11" fill="#e2616b"/></g>
      <g id="sweat" fill="#8fd3f0" stroke="#5fb1d4" stroke-width="2"><path class="drop" d="M0 -10 Q9 3 0 8 Q-9 3 0 -10 Z"/><path class="drop" d="M0 -10 Q9 3 0 8 Q-9 3 0 -10 Z"/><path class="drop" d="M0 -10 Q9 3 0 8 Q-9 3 0 -10 Z"/><path class="drop" d="M0 -10 Q9 3 0 8 Q-9 3 0 -10 Z"/></g>
    </g>
    <g id="armL"><path d="M576 390 Q534 432 572 444 L610 398" stroke="#e8a33d" stroke-width="35" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <g id="mic" transform="translate(618 378) rotate(24)"><rect x="-7" y="-10" width="14" height="62" rx="6" fill="#2a2433"/><circle cy="-20" r="17" fill="#8d8a99"/><path d="M-15 -24 H15 M-16 -16 H16 M-8 -34 V-6 M8 -34 V-6" stroke="#5c5968" stroke-width="2"/></g>
      <circle cx="612" cy="398" r="18" fill="#f3bd94"/></g>
  </g>
</g>
${curtain(false)}${curtain(true)}
<rect width="1280" height="26" fill="#7d1530"/><path d="M0 26 ${Array.from({ length: 16 }, (_v, i) => `q40 34 80 0`).join(' ')} V0 H0 Z" fill="#a3203a"/>
<rect id="vignette" width="1280" height="720" fill="url(#dark)"/>`;

function createComedian(svg, { calm = false } = {}) {
  svg.setAttribute('viewBox', '0 0 1280 720');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.innerHTML = SCENE;
  const el = (id) => svg.querySelector(`#${id}`);
  const attr = (id, values) => { const e = el(id); for (const k in values) e.setAttribute(k, values[k]); };
  const drops = [...svg.querySelectorAll('.drop')];

  const want = { confidence: 40, mood: 'still', tone: 'normal', speaking: false, mouth: () => null, look: { x: 0, y: 0 } };
  const cur = { fear: 0.4, joy: 0, open: 0, lx: 0, ly: 0, arm: 0, lean: 0, hop: 0, light: 0.6 };
  let level = 0; // how open the mouth is while talking
  let nextLevel = 0;
  let blinkAt = 2000;
  let weedAt = -1e9;
  let last = 0;

  function target() {
    const c = want.confidence / 100;
    const t = { fear: Math.max(0, 0.95 - c * 1.25), joy: c * 0.9 - 0.3, arm: 0, lean: 0, hop: 0, light: 0.35 + c * 0.65, lx: want.look.x, ly: want.look.y };
    if (want.mood === 'laugh') { t.joy = 1; t.fear *= 0.2; t.arm = 1; t.hop = 1; t.light = 1; }
    if (want.mood === 'smile') { t.joy = Math.max(t.joy, 0.65); t.fear *= 0.55; t.arm = 0.35; }
    if (want.mood === 'away') { t.fear = Math.max(t.fear, 0.6); t.joy = Math.min(t.joy, -0.3); t.lean = want.look.x < 0 ? -1 : 1; t.arm = 0.8; }
    if (want.mood === 'gone') { t.fear = 1; t.joy = -0.9; t.arm = 1; t.lx = Math.sin(last / 420); t.ly = -0.1; }
    if (want.tone === 'panic') { t.fear = Math.max(t.fear, 0.85); t.arm = 0.9; }
    if (want.tone === 'nervous') { t.fear = Math.max(t.fear, 0.55); t.joy = Math.min(t.joy, -0.1); }
    if (want.tone === 'sad') { t.joy = -0.9; t.arm = 0; t.ly = 0.6; }
    if (want.tone === 'happy') { t.joy = Math.max(t.joy, 0.85); t.arm = Math.max(t.arm, 0.7); }
    if (want.tone === 'punch') { t.arm = 1; t.joy = Math.max(t.joy, 0.4); }
    return t;
  }

  function draw(ms) {
    const dt = Math.min(0.05, (ms - last) / 1000 || 0.016);
    last = ms;
    const t = target();
    for (const k of Object.keys(t)) cur[k] += (t[k] - cur[k]) * (1 - Math.exp(-dt * (k === 'light' ? 3 : 8)));
    const heard = want.speaking ? want.mouth() : null;
    if (heard !== null) level = heard;
    else if (want.speaking && ms > nextLevel) { level = 0.25 + Math.random() * 0.75; nextLevel = ms + 70 + Math.random() * 70; }
    if (!want.speaking) level = 0;
    const grin = want.mood === 'laugh' && !want.speaking ? 0.7 : 0;
    cur.open += (Math.max(level, grin) - cur.open) * (1 - Math.exp(-dt * 22));

    const shake = calm ? 0 : Math.max(0, cur.fear - 0.45) * 5;
    const jx = Math.sin(ms / 23) * shake;
    const hop = calm ? 0 : Math.abs(Math.sin(ms / 130)) * 16 * Math.max(0, cur.hop);
    const breath = Math.sin(ms / 700) * 2.5;
    attr('gus', { transform: `translate(${(640 * 0.08 + jx).toFixed(2)} ${(652 * 0.08 - hop).toFixed(2)}) scale(.92)` });
    attr('upper', { transform: `translate(0 ${(breath + cur.fear * 9).toFixed(2)}) rotate(${(cur.lean * 7 + Math.sin(ms / 900) * 1.2).toFixed(2)} 640 530)` });
    const knock = calm ? 0 : Math.sin(ms / 48) * Math.max(0, cur.fear - 0.5) * 9;
    attr('legL', { transform: `rotate(${(-cur.fear * 5 + knock).toFixed(2)} 612 520)` });
    attr('legR', { transform: `rotate(${(cur.fear * 5 - knock).toFixed(2)} 668 520)` });
    attr('head', { transform: `translate(${(cur.lx * 7).toFixed(2)} ${(cur.ly * 5 - (want.speaking ? cur.open * 4 : 0)).toFixed(2)}) rotate(${(cur.lx * 4 + Math.sin(ms / 1100) * 1.5).toFixed(2)} 640 340)` });
    const wave = Math.sin(ms / 170) * 9 * cur.arm;
    attr('armR', { transform: `rotate(${(-cur.arm * 98 + wave - 4).toFixed(2)} 706 392)` });

    // Face
    if (ms > blinkAt + 130) blinkAt = ms + 1200 + Math.random() * 3200 * (1 - cur.fear * 0.6);
    const lid = ms > blinkAt ? 0.08 : 1 + cur.fear * 0.16 - Math.max(0, cur.joy) * 0.18;
    for (const [side, x] of [['L', 606], ['R', 674]]) {
      attr(`eye${side}`, { transform: `translate(0 ${246 * (1 - lid)}) scale(1 ${lid})` });
      attr(`pupil${side}`, { cx: (x + cur.lx * 11).toFixed(1), cy: (246 + cur.ly * 10).toFixed(1), r: (10.5 - cur.fear * 4).toFixed(1) });
      const s = side === 'L' ? 1 : -1; // inner ends go up when worried
      const y = 200 - cur.fear * 8 - Math.max(0, cur.joy) * 8;
      const inner = -cur.fear * 13 + Math.max(0, cur.joy) * 2;
      attr(`brow${side}`, { d: `M${x - s * 24} ${(y + cur.fear * 9).toFixed(1)} Q${x} ${(y - 9).toFixed(1)} ${x + s * 22} ${(y + inner).toFixed(1)}` });
      attr(`blush${side}`, { opacity: (0.18 + Math.max(0, cur.joy) * 0.4).toFixed(2) });
      attr(`pit${side}`, { opacity: (Math.max(0, cur.fear - 0.4) * 1.3).toFixed(2) });
    }
    const w = 25 + Math.max(0, cur.joy) * 15 - cur.fear * 3;
    const cy = 311 - cur.joy * 9;
    const low = 311 + cur.joy * 14;
    const wob = cur.fear > 0.6 && !want.speaking && !calm ? Math.sin(ms / 60) * 3 : 0;
    const top = low - 5 - cur.open * 7 + wob;
    const bottom = low + 5 + cur.open * 44 + wob;
    const mouth = `M${640 - w} ${cy.toFixed(1)} Q640 ${top.toFixed(1)} ${640 + w} ${cy.toFixed(1)} Q640 ${bottom.toFixed(1)} ${640 - w} ${cy.toFixed(1)} Z`;
    attr('mouth', { d: mouth });
    attr('mouthClipPath', { d: mouth });
    attr('teeth', { d: `M${640 - w} ${cy - 8} Q640 ${top} ${640 + w} ${cy - 8} V${cy + 3} Q640 ${top + 9} ${640 - w} ${cy + 3} Z`, opacity: cur.open > 0.12 ? 1 : 0 });
    attr('tongue', { cy: ((cy + bottom) / 2 + 11).toFixed(1) });

    // Sweat, light and tumbleweed
    drops.forEach((d, i) => {
      const p = ((ms / (1500 - cur.fear * 500) + i * 0.27) % 1);
      const x = [572, 708, 588, 694][i];
      const on = cur.fear > 0.38 + i * 0.13;
      d.setAttribute('transform', `translate(${x + (i % 2 ? 1 : -1) * p * 14} ${190 + p * 130})`);
      d.setAttribute('opacity', on ? (Math.sin(p * Math.PI) * 0.95).toFixed(2) : 0);
    });
    attr('beamShape', { opacity: cur.light.toFixed(2) });
    attr('poolShape', { opacity: cur.light.toFixed(2) });
    attr('vignette', { opacity: (1.15 - cur.light * 0.55).toFixed(2) });
    const q = (ms - weedAt) / 4200;
    attr('weed', { opacity: q > 0 && q < 1 ? 1 : 0, transform: `translate(${(-40 + q * 1360).toFixed(0)} ${(650 - Math.abs(Math.sin(q * 14)) * 34).toFixed(0)})` });
    attr('weedSpin', { transform: `rotate(${(q * 1500).toFixed(0)})` });
  }
  let running = true;
  const loop = (ms) => {
    if (!running) return;
    if (ms - last > 30) draw(ms); // 30 drawings a second are enough, and leave more time for the camera
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  return {
    set: (next) => Object.assign(want, next),
    tumbleweed: () => { if (!calm) weedAt = last; },
    draw,
    stop: () => { running = false; },
  };
}

module.exports = { createComedian };
