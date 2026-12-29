'use strict';
/* The workshop cat: drawn from simple pixel-art PNG sprites with smooth movement. */
const pet = (() => {
  const U = 4; // screen pixels per art pixel, same as the scene
  const BEAT = 90; // step lengths below are counted in beats of this many ms
  const C = {
    k: '#14201d', o: '#e8923f', O: '#b9622a', w: '#fbeed0',
  };

  // Preload all cat, tool & FX PNG sprites (transparent backgrounds, crisp 1px dark outlines).
  const SPRITE_NAMES = [
    'head-open', 'head-shut', 'head-happy', 'head-wide', 'head-left', 'head-back',
    'long', 'upright-0', 'upright-1', 'upright-2', 'upright-3', 'upright-4',
    'sleep', 'sleep-breath', 'hat', 'shades',
    'arm-low', 'arm-mid', 'arm-up', 'arm-high', 'arm-high-r',
    'paw-sit', 'paw-tuck', 'paw-climb', 'paw-groom',
    'hammerUp', 'hammerMid', 'hammerDown',
    'wrenchUp', 'wrenchMid', 'wrenchDown',
    'broom', 'camera', 'folder', 'crate', 'plug', 'glass', 'phone', 'pencil', 'paper', 'chip',
    'yarn', 'yarn2', 'heart', 'star', 'spark', 'huh', 'bang', 'drop', 'puff', 'zed', 'flash',
    'part-shell', 'part-battery', 'part-board', 'part-wires', 'part-screen', 'part-camera',
    'wip-1', 'wip-2', 'wip-3', 'wip-4', 'wip-5', 'wip-6',
    'mouse', 'ball', 'box', 'note',
  ];
  const IMGS = {};
  for (const name of SPRITE_NAMES) {
    const img = new Image();
    img.src = `sprites/cat/${name}.png`;
    IMGS[name] = img;
  }

  // Known inner fill widths/heights (excluding 1px baked outline) for exact anchor alignment.
  const SIZE = {
    hammerUp: [5, 6], hammerMid: [6, 5], hammerDown: [6, 5],
    wrenchUp: [3, 7], wrenchMid: [6, 5], wrenchDown: [7, 3],
    broom: [7, 10], camera: [7, 6], folder: [8, 6], crate: [8, 6],
    plug: [4, 5], glass: [6, 7], phone: [5, 7], pencil: [5, 5],
    paper: [6, 7], chip: [5, 5], yarn: [5, 5], yarn2: [5, 5],
    heart: [5, 5], star: [5, 5], spark: [3, 3], huh: [4, 5],
    bang: [2, 5], drop: [3, 3], puff: [4, 3], zed: [3, 5], flash: [9, 7],
    long: [13, 5], sleep: [15, 5], hat: [9, 4], shades: [9, 2],
    'arm-low': [4, 2], 'arm-mid': [4, 2], 'arm-up': [4, 3], 'arm-high': [4, 4], 'arm-high-r': [4, 4],
    'paw-sit': [3, 1], 'paw-tuck': [2, 1], 'paw-climb': [2, 2], 'paw-groom': [2, 4],
    'head-open': [9, 8], 'head-shut': [9, 8], 'head-happy': [9, 8], 'head-wide': [9, 8], 'head-left': [9, 8], 'head-back': [9, 8],
    'part-shell': [6, 8], 'part-battery': [4, 6], 'part-board': [6, 6], 'part-wires': [6, 5], 'part-screen': [6, 7], 'part-camera': [5, 5],
    'wip-1': [8, 9], 'wip-2': [8, 9], 'wip-3': [8, 9], 'wip-4': [8, 9], 'wip-5': [8, 9], 'wip-6': [8, 9],
    mouse: [7, 5], ball: [5, 5], box: [10, 6], note: [4, 5],
  };

  // Where the paw holds each tool. Anything else is held by the middle of its right side.
  const GRIP = {
    hammerUp: [2, 5], hammerMid: [5, 4], hammerDown: [5, 2],
    wrenchUp: [1, 6], wrenchMid: [5, 4], wrenchDown: [6, 1],
    broom: [3, 5], pencil: [3, 1], glass: [5, 6],
  };
  const ARMS = {
    low: { img: 'arm-low', x: -8, y: -4, paw: [-8, -3] },
    mid: { img: 'arm-mid', x: -8, y: -7, paw: [-8, -6] },
    up: { img: 'arm-up', x: -9, y: -10, paw: [-9, -10] },
    high: { img: 'arm-high', x: -10, y: -13, paw: [-9, -13] },
  };

  const root = document.getElementById('pet');
  const [air, body] = root.querySelectorAll('canvas'); // effects, then the cat itself
  const bubble = root.querySelector('p');
  const fxCtx = air.getContext('2d');
  const W = 72;
  const OX = 36;
  const OY = 54; // the cat's feet inside its own canvas
  body.width = W; body.height = 60;
  body.style.width = `${W * U}px`; body.style.height = `${60 * U}px`;
  const ctx = body.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  let now = 0;
  let x = 60;
  let v = 0; // walking speed, art pixels per second
  let stride = 0; // walk cycle position, driven by distance so feet don't slide
  let lift = 0; // height above the surface
  let face = -1; // -1 left, 1 right
  let turn = 0; // ms left in a turn
  let settle = 0; // ms left easing from a walk into a pose
  let queue = [];
  let step = null;
  let playing = '';
  let on = null; // what the cat is standing on
  let move = null; // climbing onto a dialog, or dropping back to the bench
  let fx = [];
  let bubbleTimer = 0;
  let touched = 0;
  let world = { building: false, booting: null, running: false, selected: null };
  let wip = 0; // 0 = hidden, 1..6 = phone assembly stage drawn beside the cat
  let wipX = null; // world x where the WIP phone rests on the bench
  let petCount = 0;
  let mode = 'talk';
  try { mode = localStorage.getItem('cat') || 'talk'; } catch { /* default */ }

  /* ---- Drawing ---- */
  function drawImg(c, name, ox, oy, { flip = false, pad = 1 } = {}) {
    const img = IMGS[name];
    if (!img?.complete || !img.naturalWidth) return;
    c.imageSmoothingEnabled = false;
    const dx = Math.round(ox) - pad;
    const dy = Math.round(oy) - pad;
    if (flip) {
      c.save();
      c.translate(dx + img.naturalWidth, dy);
      c.scale(-1, 1);
      c.drawImage(img, 0, 0);
      c.restore();
    } else {
      c.drawImage(img, dx, dy);
    }
  }

  /** Draw a PNG sprite relative to the cat's feet, mirrored when facing right. */
  function part(name, dx, dy, { outline = true } = {}) {
    const w = SIZE[name]?.[0] || (IMGS[name]?.naturalWidth - (outline ? 2 : 0)) || 0;
    const flip = face > 0;
    drawImg(ctx, name, OX + (flip ? -dx - w : dx), OY + dy, { flip, pad: outline ? 1 : 0 });
  }

  /** Draw small procedural rows (used for dynamic moving tail & bending legs). */
  function stamp(c, rows, ox, oy, { flip = false, outline = true } = {}) {
    const w = Math.max(...rows.map((r) => r.length));
    const at = (i, j) => { const p = rows[j]?.[flip ? w - 1 - i : i]; return p && p !== '.' ? p : null; };
    if (outline) {
      c.fillStyle = C.k;
      for (let j = -1; j <= rows.length; j++) {
        for (let i = -1; i <= w; i++) {
          if (!at(i, j) && (at(i - 1, j) || at(i + 1, j) || at(i, j - 1) || at(i, j + 1))) {
            c.fillRect(ox + i, oy + j, 1, 1);
          }
        }
      }
    }
    for (let j = 0; j < rows.length; j++) {
      for (let i = 0; i < w; i++) {
        const p = at(i, j);
        if (p) { c.fillStyle = C[p]; c.fillRect(ox + i, oy + j, 1, 1); }
      }
    }
  }
  function procPart(rows, dx, dy, opt) {
    const w = Math.max(...rows.map((r) => r.length));
    const flip = face > 0;
    stamp(ctx, rows, OX + (flip ? -dx - w : dx), OY + dy, { flip, ...opt });
  }

  const head = (eyes, dx, dy) => part(`head-${eyes}`, dx, dy);
  const blinking = () => now % 3700 < 130 || (now % 9100 > 260 && now % 9100 < 390);
  const wave = (ms, phase = 0) => Math.sin((now / ms) * Math.PI * 2 + phase);

  /** A tail that ripples from its base to its tip. */
  function tail(dx, dy, { rows = 7, amp = 1.6, ms = 1500 } = {}) {
    const out = [];
    for (let j = 0; j < rows; j++) {
      const k = 1 - j / (rows - 1);
      const at = Math.round(3 - k + Math.sin((now / ms) * Math.PI * 2 - k * 2.2) * amp * k + k * k * 2);
      out.push('.'.repeat(Math.max(0, at)) + 'oo');
    }
    out.push('.ooo');
    procPart(out, dx, dy - rows);
  }

  function hold(tool, paw, shift = 0) {
    const [w, h] = SIZE[tool] || [6, 6];
    const [gx, gy] = GRIP[tool] || [w - 1, h >> 1];
    if (tool === 'broom') {
      const img = IMGS[tool];
      if (!img?.complete || !img.naturalWidth) return;
      const flip = face > 0;
      const ax = OX + (flip ? -paw[0] : paw[0]);
      const ay = OY + paw[1];
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate((flip ? 1 : -1) * shift * 0.08);
      if (flip) ctx.scale(-1, 1);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, -gx - 1, -gy - 1);
      ctx.restore();
    } else {
      part(tool, paw[0] - gx, paw[1] - gy);
    }
  }

  /** One leg, drawn row by row from hip to paw so planted paws never slide. */
  function leg(hip, cycle, { gait, bend, far, drop }) {
    const c = ((cycle % 1) + 1) % 1;
    const planted = c < gait.duty;
    const k = planted ? c / gait.duty : (c - gait.duty) / (1 - gait.duty);
    const ease = k * k * (3 - 2 * k);
    const reach = planted ? (k - 0.5) * gait.step : (0.5 - ease) * gait.step;
    const up = planted ? 0 : Math.sin(k * Math.PI) * gait.high;
    const len = Math.max(3, Math.round(6 - drop - up));
    const color = far ? 'O' : 'o';
    const width = 12;
    const rows = [];
    for (let r = 0; r < len; r++) {
      const q = r / (len - 1);
      const at = Math.round(width / 2 + reach * q + Math.sin(q * Math.PI) * bend * (0.4 + up));
      rows.push(`${'.'.repeat(Math.max(0, at))}${(r === len - 1 ? (far ? 'O' : 'w') : color).repeat(2)}`);
    }
    procPart(rows, hip - width / 2, -6 + drop);
  }
  const GAITS = {
    walk: { duty: 0.62, step: 5.6, high: 1.7, feet: [0.25, 0, 0.75, 0.5] },
    run: { duty: 0.42, step: 7.2, high: 2.6, feet: [0.5, 0, 0, 0.5] },
  };
  const cycleLength = (g) => g.step / g.duty;

  function drawWalk(tool, run) {
    const gait = GAITS[run ? 'run' : 'walk'];
    const [nearFront, nearBack, farFront, farBack] = gait.feet.map((f) => stride + f);
    const bob = Math.round((Math.sin(stride * Math.PI * 4 - 0.6) + 1) / 2);
    const nod = Math.round((Math.sin(stride * Math.PI * 4 - 1.5) + 1) / 2);
    tail(5, -9 + bob, { rows: run ? 6 : 7, amp: 1.2, ms: run ? 520 : 950 });
    const o = { gait, drop: bob };
    leg(-3, farFront, { ...o, bend: -0.5, far: true });
    leg(4, farBack, { ...o, bend: 0.7, far: true });
    leg(-5, nearFront, { ...o, bend: -0.5 });
    leg(2, nearBack, { ...o, bend: 0.7 });
    part('long', -7, -11 + bob);
    if (tool) {
      const [tw, th] = SIZE[tool] || [6, 6];
      part(tool, -13 - Math.min(6, tw - 2), -11 - (th >> 1) + nod + (tool === 'broom' ? 2 : 0));
    }
    head(blinking() ? 'shut' : 'open', -13, -18 + nod);
  }

  /** Sitting up. `low` squashes the body, from 0 to 4 pixels. */
  function drawUpright({ tool, eyes = 'open', arm, low = 0, hat, shades, shift, both, tuck, noTail, paw = 0 } = {}) {
    if (!noTail) tail(3, -1, { amp: 1.8 });
    const sq = Math.max(0, Math.min(4, low));
    part(`upright-${sq}`, -4, -10 + sq);
    if (tuck) { part('paw-tuck', -4, -1); part('paw-tuck', 1, -1); }
    else { part('paw-sit', -5, -2); part('paw-sit', 0, -2); }
    const e = eyes === 'open' && blinking() ? 'shut' : eyes;
    const a = arm && ARMS[arm];
    head(e, -6, -18 + sq);
    if (hat) part('hat', -6, -20 + sq);
    if (shades) part('shades', -6, -14 + sq, { outline: false });
    if (both) part('arm-high-r', 4, -13 + sq);
    if (a) {
      if (tool) hold(tool, [a.paw[0] + paw, a.paw[1] + sq], shift);
      part(a.img, a.x + paw, a.y + sq);
    }
  }

  let was = 0; // step time on the previous frame
  const beat = (p, period, at = 0) => Math.floor((p - at) / period) !== Math.floor((was - at) / period);

  /** Each pose is drawn from the ms it has been playing. */
  const POSES = {
    sit: (p, s) => drawUpright({ eyes: s.eyes, low: wave(2800) > 0.3 ? 1 : 0 }),
    hold: (p, s) => drawUpright({ tool: s.tool, eyes: s.eyes, arm: 'mid', low: wave(1400) > 0.2 ? 1 : 0 }),
    hammer: (p) => {
      const q = p % 560;
      if (q < 220) drawUpright({ tool: 'hammerUp', arm: 'high', hat: true, eyes: 'left' });
      else if (q < 265) drawUpright({ tool: 'hammerMid', arm: 'up', hat: true, eyes: 'left' });
      else if (q < 410) drawUpright({ tool: 'hammerDown', arm: 'mid', hat: true, eyes: 'shut', low: q < 330 ? 2 : 1 });
      else if (q < 490) drawUpright({ tool: 'hammerMid', arm: 'up', hat: true, eyes: 'left', low: 1 });
      else drawUpright({ tool: 'hammerUp', arm: 'high', hat: true, eyes: 'left' });
      if (beat(p, 560, 265)) { emit('spark', -16, 8, { vx: -0.5, vy: -0.9, life: 4 }); emit('spark', -14, 8, { vx: 0.6, vy: -1.1, life: 5 }); }
    },
    wrench: (p) => {
      const q = p % 900;
      const [tool, arm] = q < 260 ? ['wrenchUp', 'up'] : q < 340 ? ['wrenchMid', 'up'] : q < 640 ? ['wrenchDown', 'mid'] : q < 740 ? ['wrenchMid', 'up'] : ['wrenchUp', 'up'];
      drawUpright({ tool, arm, eyes: 'left', low: tool === 'wrenchDown' ? 1 : 0 });
      if (beat(p, 900, 340)) emit('spark', -15, 8, { vy: -0.6, life: 5 });
    },
    sweep: (p) => {
      const q = Math.sin((p / 760) * Math.PI * 2);
      drawUpright({ tool: 'broom', arm: 'mid', eyes: 'left', shift: q * 3.4, low: Math.abs(q) < 0.5 ? 1 : 0 });
      if (beat(p, 760, 570)) emit('puff', -17, 3, { vx: face * 0.9, vy: -0.25, life: 6 });
    },
    tap: (p) => { const q = p % 520; drawUpright({ arm: q < 170 ? 'up' : 'mid', eyes: 'left', low: q >= 170 && q < 270 ? 1 : 0 }); },
    scribble: (p) => { const q = Math.floor(p / 110) % 4; drawUpright({ tool: 'pencil', arm: 'mid', paw: [0, 1, 0, -1][q], eyes: 'left' }); },
    wave: (p) => { const q = Math.floor(p / 150) % 4; drawUpright({ arm: 'high', paw: [0, 1, 0, -1][q], eyes: 'happy' }); },
    groom: (p) => {
      const q = p % 640;
      drawUpright({ eyes: 'shut', low: 1 });
      part('paw-groom', -5, q < 320 ? -11 : -10);
    },
    shades: () => drawUpright({ shades: true, low: wave(700) > 0 ? 1 : 0 }),
    cheer: (p) => {
      const q = p % 560;
      if (q < 90 || q > 470) { drawUpright({ eyes: 'happy', low: q > 470 && q < 520 ? 3 : 2 }); return; }
      const k = (q - 90) / 380;
      lift = 4 * 8 * k * (1 - k);
      drawUpright({ arm: 'high', both: true, eyes: 'happy', tuck: true });
    },
    spin: (p) => {
      const q = Math.floor(p / 110) % 4;
      const k = (p % 440) / 440;
      lift = 4 * 4 * k * (1 - k);
      const keep = face;
      if (q === 2) face = -face;
      drawUpright({ noTail: q === 1, eyes: q === 3 ? 'back' : 'happy', tuck: true });
      face = keep;
    },
    sad: (p) => { drawUpright({ eyes: 'shut', low: p < 160 ? 1 : 3 }); if (beat(p, 760, 300)) emit('drop', 6, 13, { vy: 0.5, life: 6 }); },
    yarn: (p) => {
      const k = (p % 1100) / 1100;
      let dist = 0;
      let arm = 'low';
      let paw = 0;
      let low = 1;
      if (k < 0.16) {
        // Paw pushes flush into the yarn ball at x = -13!
        dist = 0;
        arm = 'low';
        paw = -1;
        low = 1;
      } else if (k < 0.6) {
        // Rolls smoothly away with deceleration
        const t = (k - 0.16) / 0.44;
        dist = (1 - (1 - t) * (1 - t)) * 7;
        arm = t < 0.35 ? 'mid' : undefined;
        low = 0;
      } else {
        // Rolls back smoothly right into the cat's waiting paw
        const t = (k - 0.6) / 0.4;
        dist = (1 - t * t) * 7;
        arm = t > 0.65 ? 'low' : 'mid';
        paw = t > 0.85 ? -1 : 0;
        low = t > 0.75 ? 1 : 0;
      }
      drawUpright({ arm, paw, eyes: 'left', low });
      part(Math.floor(p / 150) % 2 ? 'yarn' : 'yarn2', -13 - Math.round(dist), -5);
    },
    stretch: (p, s) => {
      const k = Math.min(1, Math.sin(Math.min(1, p / (s.n * BEAT)) * Math.PI) * 1.5);
      const d = Math.round(k * 4);
      tail(5, -8, { rows: 7, amp: 0.8 });
      procPart(['oo', 'oo', 'oo', 'ww'], 3, -4);
      procPart(['oo', 'oo', 'oo', 'ww'], 5, -4);
      procPart([`w${'o'.repeat(4 + d)}`, `w${'o'.repeat(4 + d)}`], -7 - d, -2);
      part('long', -7, -9 + (d >> 1));
      head(k > 0.5 ? 'shut' : 'open', -13, -16 + d + (d >> 1));
    },
    sleep: (p) => {
      const b = wave(3400) > 0 ? 1 : 0;
      part('sleep', -5, -7);
      if (b) part('sleep-breath', 0, -8, { outline: false });
      head('shut', -11, -10);
      if (beat(p, 2300, 700)) emit('zed', -9, 13, { vx: -0.25, vy: -0.42, life: 22 });
    },
    grab: (p) => {
      const q = p % 360;
      drawUpright({ arm: q < 180 ? 'high' : 'up', eyes: 'wide', low: q < 120 ? 1 : 0 });
    },
    wire: (p) => {
      const q = Math.floor(p / 110) % 4;
      drawUpright({ tool: 'part-wires', arm: 'mid', paw: [0, 1, 0, -1][q], eyes: 'left', low: q % 2 ? 1 : 0 });
      if (beat(p, 380, 180)) {
        emit('spark', -15, 7, { vx: -0.4, vy: -0.8, life: 4 });
        emit('spark', -12, 8, { vx: 0.4, vy: -0.6, life: 4 });
      }
    },
    chase: (p) => {
      const k = (p % 880) / 880;
      let dist = 0;
      let arm = 'low';
      let paw = 0;
      let low = 2;
      if (k < 0.2) {
        // Swats right onto the mouse at x = -15 (right edge -8 touches paw!)
        dist = 0;
        arm = 'low';
        paw = -1;
        low = 2;
      } else if (k < 0.62) {
        // Mouse scurries out
        const t = (k - 0.2) / 0.42;
        dist = Math.sin(t * Math.PI * 0.5) * 8;
        arm = t < 0.4 ? 'mid' : 'up';
        low = 1;
      } else {
        // Mouse darts back under the waiting paw
        const t = (k - 0.62) / 0.38;
        dist = (1 - t) * 8;
        arm = t > 0.7 ? 'low' : 'mid';
        paw = t > 0.85 ? -1 : 0;
        low = t > 0.75 ? 2 : 1;
      }
      drawUpright({ arm, eyes: 'wide', low, paw });
      part('mouse', -15 - Math.round(dist), -5);
      if (beat(p, 880, 175)) emit('puff', -12, 2, { vx: face * -0.45, vy: -0.15, life: 5 });
    },
    ball: (p) => {
      const k = (p % 940) / 940;
      let dist = 0;
      let bounce = 0;
      let arm = 'low';
      let paw = 0;
      let low = 0;
      if (k < 0.16) {
        // Paw strikes the ball flush at x = -13, y = -5!
        dist = 0;
        bounce = 0;
        arm = 'low';
        paw = -1;
        low = 1;
      } else if (k < 0.6) {
        // Ball bounces away in a clean arc
        const t = (k - 0.16) / 0.44;
        dist = (1 - (1 - t) * (1 - t)) * 9;
        bounce = Math.round(Math.abs(Math.sin(t * Math.PI * 2)) * (1 - t * 0.35) * 7);
        arm = t < 0.35 ? 'up' : 'mid';
      } else {
        // Ball rolls & hops back right to x = -13 into the paw
        const t = (k - 0.6) / 0.4;
        dist = (1 - t) * 9;
        bounce = Math.round(Math.sin(t * Math.PI) * 3);
        arm = t > 0.72 ? 'low' : 'mid';
        paw = t > 0.88 ? -1 : 0;
        low = t > 0.82 ? 1 : 0;
      }
      drawUpright({ arm, paw, eyes: 'happy', low });
      part('ball', -13 - Math.round(dist), -5 - bounce);
    },
    box: (p) => {
      const peek = wave(1600) > 0.2 ? 0 : 2;
      tail(4, -2, { rows: 6, amp: 1.4, ms: 900 });
      head(blinking() ? 'shut' : 'happy', -5, -13 + peek);
      part('box', -5, -6);
      part('paw-climb', -4, -7);
      part('paw-climb', 2, -7);
    },
    pounce: (p) => {
      const q = p % 860;
      if (q < 360) {
        // Classic cat wiggle crouch!
        const wig = Math.floor(q / 60) % 2;
        drawUpright({ low: 3, eyes: 'wide', paw: wig ? 1 : -1 });
      } else if (q < 680) {
        const k = (q - 360) / 320;
        lift = 4 * 9 * k * (1 - k);
        drawUpright({ arm: 'high', both: true, eyes: 'happy', tuck: true });
      } else {
        drawUpright({ low: 2, eyes: 'happy' });
      }
    },
    purr: (p) => {
      const b = wave(420) > 0 ? 1 : 0;
      drawUpright({ eyes: 'shut', low: b });
      if (beat(p, 900, 300)) emit('note', -9, 16, { vx: -0.2, vy: -0.45, life: 16 });
      if (beat(p, 1500, 800)) emit('heart', 4, 15, { vx: 0.15, vy: -0.4, life: 14 });
    },
    dance: (p) => {
      const q = Math.floor(p / 210) % 4;
      const arm = q % 2 === 0 ? 'high' : 'up';
      drawUpright({ arm, both: q === 0 || q === 2, paw: q < 2 ? 1 : -1, eyes: 'happy', low: q % 2 ? 1 : 0 });
      if (beat(p, 840, 210)) emit('note', -11, 18, { vx: -0.25, vy: -0.45, life: 15 });
    },
    curious: (p) => {
      const q = Math.floor(p / 450) % 2;
      drawUpright({ arm: q ? 'mid' : undefined, eyes: q ? 'left' : 'wide', low: q });
      if (beat(p, 1800, 200)) emit('huh', -11, 19, { vy: -0.2, life: 12 });
    },
  };

  /** Dropping: legs reaching for the ground, tail up. */
  function drawFall() {
    tail(5, -10, { rows: 8, amp: 0.6, ms: 400 });
    for (const [dx, far] of [[-3, 1], [5, 1], [-6, 0], [3, 0]]) procPart(far ? ['OO', 'OO', 'OO', 'OO', 'OO'] : ['oo', 'oo', 'oo', 'oo', 'ww'], dx, -5);
    part('long', -7, -11);
    head('wide', -13, -18);
  }
  /** Coming up from behind a dialog's top edge. k runs from 0 to 1. */
  function drawClimb(k) {
    const rise = k < 0.3 ? 5 * (k / 0.3) : k < 0.45 ? 5 : 5 + 15 * (1 - (1 - (k - 0.45) / 0.55) ** 3);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, OY); ctx.clip();
    ctx.translate(0, Math.round(20 - rise));
    drawUpright({ eyes: k < 0.45 ? 'open' : 'happy', noTail: k < 0.7 });
    ctx.restore();
    if (k > 0.12 && k < 0.92) { part('paw-climb', -7, -1); part('paw-climb', 4, -1); }
  }

  function emit(name, dx, up, { vx = 0, vy = -0.5, life = 14 } = {}) {
    if (still.matches) return;
    fx.push({ name, x: x + (face > 0 ? -dx : dx), y: floor() - lift - up, vx, vy, life });
  }

  /* ---- Where the cat can stand ---- */
  function surface() {
    const dialogs = [...document.querySelectorAll('dialog[open]')];
    const d = dialogs[dialogs.length - 1];
    if (d) {
      const r = d.getBoundingClientRect();
      const base = r.top > 92 ? r.top : d.querySelector('h2').getBoundingClientRect().bottom - U;
      return { id: d.id, floor: Math.round(base / U), min: r.left / U + 18, max: r.right / U - 14 };
    }
    const r = document.querySelector('.stage').getBoundingClientRect();
    return { id: 'bench', floor: Math.round((r.top + (art.floor || 0) * U) / U), min: 18, max: r.right / U - 14 };
  }
  const floor = () => on?.floor || 0;
  const clamp = (val) => Math.max(on.min, Math.min(on.max, val));
  const home = () => (on.id === 'bench' ? art.home : on.max - 8);

  /** A spot beside a phone: its right side if there is room, otherwise its left. */
  function beside(id) {
    const n = id && document.querySelector(`.phone[data-id="${CSS.escape(id)}"] .body`);
    if (!n || on.id !== 'bench') return { x: on.max - 24, face: -1 };
    const r = n.getBoundingClientRect();
    const right = r.right / U + 11;
    return right < on.max ? { x: right, face: -1 } : { x: r.left / U - 11, face: 1 };
  }

  /* ---- Steps ---- */
  const go = (to, opt = {}) => ({ kind: 'go', to, ...opt });
  const act = (pose, n, opt = {}) => ({ kind: 'act', pose, n, ...opt });
  const visit = (opt) => go(() => beside(world.selected), { run: true, ...opt });

  /** Build a new phone from parts suddenly pegged on the green pegboard! */
  const buildSteps = () => {
    const spotX = () => {
      if (wipX == null) wipX = Math.max(on.min + 14, Math.min(on.max - 22, Math.round(x - 10)));
      return { x: wipX + 10, face: -1 };
    };
    const grabPart = (name, stage, installPose, installN, installBurst) => [
      go(() => ({ x: art.partSpot(name), face: -1 }), { run: true }),
      act('grab', 6, { onStart: () => art.takePart(name) }),
      go(spotX, { tool: `part-${name}`, run: false }),
      act(installPose, installN, { onStart: () => { wip = stage; }, burst: installBurst }),
    ];
    return [
      act('curious', 8, {
        onStart: () => {
          wip = 0;
          wipX = Math.max(on.min + 14, Math.min(on.max - 22, Math.round(home() - 28)));
          art.showParts(['shell', 'battery', 'board', 'wires', 'camera', 'screen']);
        },
        burst: 'bang',
      }),
      ...grabPart('shell', 1, 'tap', 8),
      ...grabPart('battery', 2, 'tap', 10, 'spark'),
      ...grabPart('board', 3, 'wrench', 14, 'spark'),
      ...grabPart('wires', 4, 'wire', 18, 'spark'),
      ...grabPart('camera', 5, 'tap', 10, 'flash'),
      ...grabPart('screen', 6, 'hammer', 14, 'star'),
      act('cheer', 24, { burst: 'heart' }),
      act('sit', 18, { eyes: 'happy', onStart: () => { wip = 0; wipX = null; art.clearParts(); } }),
    ];
  };

  /** What each thing you do looks like. */
  const SHOWS = {
    hello: () => [act('stretch', 12), act('wave', 22)],
    help: () => [act('wave', 40)],
    pet: () => {
      const pick = ['cheer', 'purr', 'dance', 'box', 'ball', 'chase', 'spin'][petCount++ % 7];
      return [act(pick, pick === 'cheer' ? 18 : 28, { burst: pick === 'purr' || pick === 'cheer' ? 'heart' : pick === 'dance' ? 'note' : undefined }), act('sit', 14, { eyes: 'happy' })];
    },
    visit: () => [visit(), act('sit', 34)],
    start: () => [visit(), act('tap', 16)],
    stop: () => [visit(), act('tap', 8), act('wave', 14)],
    ready: () => [visit(), act('cheer', 22, { burst: 'star' })],
    win: () => [visit(), act('dance', 26, { burst: 'note' }), act('cheer', 24, { burst: 'heart' })],
    fail: () => [act('sad', 40, { burst: 'bang' })],
    folder: () => [visit({ tool: 'folder' }), act('hold', 20, { tool: 'folder', eyes: 'happy', burst: 'star' })],
    plug: () => [visit({ tool: 'plug' }), act('wire', 16, { burst: 'spark' }), act('cheer', 18, { burst: 'spark' })],
    camera: () => [visit({ tool: 'camera' }), act('hold', 10, { tool: 'camera', eyes: 'left' }), act('hold', 14, { tool: 'camera', eyes: 'happy', burst: 'flash' })],
    crate: () => [visit({ tool: 'crate' }), act('hold', 12, { tool: 'crate' }), act('cheer', 16, { burst: 'star' })],
    deliver: () => buildSteps(),
    assemble: () => buildSteps(),
    play: () => [act(pickOne(['yarn', 'chase', 'ball', 'box', 'pounce', 'dance']), 40)],
    zoomies: () => [
      go(() => ({ x: on.min + 8 }), { run: true }),
      go(() => ({ x: on.max - 10 }), { run: true }),
      go(() => ({ x: on.min + 12 }), { run: true }),
      act('pounce', 16),
    ],
    spin: () => [visit(), act('spin', 22)],
    shades: () => [visit(), act('shades', 44, { burst: 'star' })],
    sweep: () => [visit({ tool: 'broom' }), act('sweep', 34), act('sit', 12, { eyes: 'happy' })],
    tidy: () => [act('sweep', 30)],
    tune: () => [visit({ tool: 'wrenchDown' }), act('wrench', 26), act('sit', 12, { eyes: 'happy' })],
    wrench: () => [act('wrench', 24), act('sit', 12, { eyes: 'happy' })],
    phone: () => [act('hold', 26, { tool: 'phone', eyes: 'happy' })],
    chip: () => [act('hold', 24, { tool: 'chip', eyes: 'happy', burst: 'spark' })],
    write: () => [act('scribble', 14)],
    search: () => [act('hold', 18, { tool: 'glass', eyes: 'left' })],
    think: () => [act('hold', 2000, { tool: 'paper', eyes: 'left', burst: 'huh' })],
    answer: () => [act('scribble', 2000)],
    done: () => [act('wave', 18), act('sit', 20, { eyes: 'happy' })],
    read: () => [act('hold', 300, { tool: 'paper', eyes: 'left' })],
    worry: () => [act('hold', 200, { tool: 'broom', eyes: 'wide', burst: 'huh' })],
  };

  let download = null;
  const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

  // Friendly tips of advice the cat shares randomly in 'talk' mode.
  const TIPS = [
    'Tip: Click More to switch dark mode, rotate, take screenshots, or install an APK.',
    'Tip: The pegboard holes are 1 cm apart so phones are drawn to real-world scale!',
    'Tip: Click me anytime if you want a quick hint or to watch me play.',
    'Tip: Use "Add to Android Studio" to launch apps straight onto Phonebench.',
    'Tip: Press "Ask the cat" below the bench for help or to explain a build error.',
    'Tip: You can filter the Log box below by typing a keyword like "error" or "apk".',
    'Tip: If a phone acts weird, More > "Start without saved state" gives a clean boot.',
    'Tip: Build and run will automatically start the selected phone if it is off.',
    'Tip: Prefer a quiet workshop? Change my mood in Settings under Cat.',
    'Tip: You can customize every sprite in ui/sprites/ because they are plain PNGs!',
    'Tip: Running two phones? Click any phone on the bench to switch which one I watch.',
    'Tip: Double-check the Variant box (usually debug) if a build cannot find your APK.',
  ];

  // Shuffle helper so cycles feel natural without back-to-back repeats.
  function makeDeck(items) {
    let bag = [];
    let last = -1;
    return () => {
      if (!bag.length) {
        bag = items.map((_, i) => i);
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
        if (bag.length > 1 && bag[0] === last) {
          [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
        }
      }
      last = bag.shift();
      return items[last];
    };
  }

  const nextTip = makeDeck(TIPS);
  let tipAt = performance.now() + 28000; // first spontaneous tip after ~28s

  const IDLE_CYCLE = [
    () => [act('groom', 28), act('sit', 34)],
    () => [act('stretch', 14), act('sit', 30)],
    () => [act('yarn', 40), act('sit', 20)],
    () => [go(() => ({ x: on.min + Math.random() * (on.max - on.min) })), act('sit', 40)],
    () => [act('chase', 38), act('sit', 20)],
    () => [act('ball', 36), act('sit', 20)],
    () => [act('box', 44), act('sit', 18)],
    () => [act('pounce', 22), act('sit', 22)],
    () => [act('purr', 36)],
    () => [act('dance', 28), act('sit', 20)],
    () => [act('curious', 28)],
    () => [go(() => ({ x: on.min + 10 }), { run: true }), go(() => ({ x: on.max - 14 }), { run: true }), act('sit', 24)],
  ];
  const nextIdle = makeDeck(IDLE_CYCLE);

  /** What to do when nothing was asked for. */
  function idle() {
    if (mode === 'nap') return [go(() => ({ x: home() })), act('sleep', 40)];
    if (on.id !== 'bench') {
      if (on.id === 'busy' && download != null) return [go(() => ({ x: on.min + (on.max - on.min) * download, face: 1 }), { tool: 'crate' }), act('hold', 6, { tool: 'crate' })];
      return [go(() => ({ x: on.max - 8, face: -1 })), act('sit', 40)];
    }
    if (world.building) return [visit(), act('hammer', 24)];
    if (world.booting) return [go(() => beside(world.booting), { run: true }), act(pickOne(['tap', 'sit']), 22, { eyes: 'left' })];
    const quiet = Date.now() - touched;
    if (still.matches) return [act(world.running ? 'sit' : 'sleep', 40)];
    if (!world.running && quiet > 120000) return [go(() => ({ x: home(), face: -1 })), act('sleep', 55)];
    return nextIdle()();
  }

  /** Occasionally drop a friendly random tip when idle and in talk mode. */
  function maybeTip() {
    if (mode !== 'talk' || !bubble.hidden || !on || on.id !== 'bench') return;
    if (playing || world.building || move || wip > 0) return;
    if (step?.pose === 'sleep') return;
    if (now < tipAt) return;
    tipAt = now + 34000 + Math.random() * 24000;
    const pose = pickOne(['wave', 'curious', 'purr']);
    say(nextTip(), 6500);
    queue = [act(pose, 24), act('sit', 22, { eyes: 'happy' })];
    step = null;
  }

  function next() {
    if (!queue.length) { playing = ''; queue = idle(); }
    const walked = step?.kind === 'go' && step.moved;
    step = queue.shift();
    step.p = 0;
    was = 0;
    lift = 0;
    if (step.onStart) step.onStart();
    if (step.kind === 'go') {
      const g = step.to();
      step.x = Math.round(clamp(g.x));
      step.face = g.face;
      if (still.matches) x = step.x;
    } else if (walked) settle = 150;
    if (step.burst) {
      const one = ['flash', 'bang', 'huh'].includes(step.burst);
      for (let i = 0; i < (one ? 1 : 4); i++) emit(step.burst, one ? -13 : -13 + i * 7, 17 + (i % 2) * 4, { vx: one ? 0 : (i - 1.5) * 0.22, life: step.burst === 'flash' ? 3 : 15 + i * 2 });
    }
  }
  function look(dir) { if (dir && dir !== face) { face = dir; turn = still.matches ? 0 : 110; } }

  function change(to) {
    const drop = to.floor - (on.floor - lift);
    on = to;
    step = null; v = 0; lift = 0; turn = 0; settle = 0; fx = [];
    x = Math.round(clamp(to.id === 'bench' ? x : to.max - 8));
    if (still.matches) return;
    if (to.id !== 'bench') { face = -1; move = { kind: 'climb', p: 0, ms: 620 }; } else {
      const h = Math.max(14, drop);
      move = { kind: 'fall', p: 0, h, ms: Math.min(460, 90 * Math.sqrt(h / 4)) };
    }
  }

  function update(dt) {
    const to = surface();
    if (!on) { on = to; x = Math.round(clamp(home())); }
    if (to.id !== on.id) change(to); else on = to;

    fx = fx.filter((p) => { const k = dt / BEAT; p.x += p.vx * k; p.y += p.vy * k; p.life -= k; return p.life > 0; });
    if (move) {
      move.p += dt;
      if (move.kind === 'fall') {
        const k = Math.min(1, move.p / move.ms);
        lift = move.h * (1 - k * k);
        if (k >= 1 && !move.down) { move.down = true; emit('puff', -8, 3, { vx: -0.7, vy: -0.1, life: 5 }); emit('puff', 8, 3, { vx: 0.7, vy: -0.1, life: 5 }); }
        if (move.p > move.ms + 220) move = null;
      } else if (move.p > move.ms) { move = null; settle = 150; }
      return;
    }
    if (turn > 0) { turn -= dt; return; }
    maybeTip();
    if (!step) next();
    was = step.p;
    step.p += dt;
    settle = Math.max(0, settle - dt);
    if (step.kind === 'go') {
      const gap = step.x - x;
      const dir = Math.sign(gap);
      if (Math.abs(gap) < 0.6) { x = step.x; v = 0; look(step.face); next(); return; }
      if (dir !== face) { look(dir); v = 0; return; }
      const top = step.run ? 52 : step.tool ? 30 : 20;
      v = Math.min(top, v + dt * 0.16, Math.sqrt(2 * 130 * Math.abs(gap)) + 4);
      const d = Math.min(Math.abs(gap), (v * dt) / 1000);
      x += dir * d;
      stride += d / cycleLength(GAITS[step.run && v > 26 ? 'run' : 'walk']);
      step.moved = true;
    } else if (step.p >= step.n * BEAT) next();
    x = clamp(x);
  }

  function draw() {
    const w = Math.ceil(innerWidth / U);
    const h = Math.ceil(innerHeight / U);
    if (air.width !== w || air.height !== h) {
      air.width = w; air.height = h;
      air.style.width = `${w * U}px`; air.style.height = `${h * U}px`;
    } else fxCtx.clearRect(0, 0, w, h);
    for (const p of fx) {
      const pw = SIZE[p.name]?.[0] || 4;
      drawImg(fxCtx, p.name, Math.round(p.x) - (pw >> 1), Math.round(p.y));
    }
    // Draw the WIP phone being built on the bench beside the cat!
    if (wip >= 1 && wip <= 6 && wipX != null) {
      drawImg(fxCtx, `wip-${wip}`, Math.round(wipX) - 4, Math.round(floor() - 9));
    }

    ctx.clearRect(0, 0, W, 60);
    if (move?.kind === 'climb') drawClimb(Math.min(1, move.p / move.ms));
    else if (move) { if (!move.down) drawFall(); else drawUpright({ low: move.p < move.ms + 110 ? 4 : 2, eyes: 'shut' }); }
    else if (turn > 0) drawUpright({ noTail: true, low: 1 });
    else if (step.kind === 'go') drawWalk(step.tool, step.run && v > 26);
    else if (settle > 0) drawUpright({ low: settle > 75 ? 3 : 1, tool: step.pose === 'hold' ? step.tool : undefined, arm: step.pose === 'hold' ? 'mid' : undefined });
    else POSES[step.pose](step.p, step);
    body.style.transform = `translate(${Math.round((x - OX) * U)}px, ${Math.round((floor() - lift - OY) * U)}px)`;

    if (!bubble.hidden) {
      const half = bubble.offsetWidth / 2;
      const left = Math.round(Math.max(8, Math.min(document.querySelector('.mat').clientWidth - half * 2 - 8, x * U - half)));
      bubble.style.left = `${left}px`;
      bubble.style.top = `${(floor() - 25) * U - bubble.offsetHeight}px`;
      bubble.style.setProperty('--tail', `${Math.round(Math.max(12, Math.min(half * 2 - 24, x * U - left - 6)))}px`);
    }
  }

  function say(text, ms = 4200) {
    if (mode !== 'talk' || !text) return;
    clearTimeout(bubbleTimer);
    bubble.textContent = text;
    bubble.hidden = false;
    bubbleTimer = setTimeout(() => { bubble.hidden = true; }, ms);
  }

  function show(name, text, ms) {
    touched = Date.now();
    if (mode === 'nap') { if (name === 'pet') emit('heart', -8, 15); return; }
    if (playing === name && !text && step?.kind === 'act') { step.p %= 1800; return; }
    if (name !== 'assemble' && name !== 'deliver') { wip = 0; wipX = null; art.clearParts(); }
    bubble.hidden = true;
    say(text, ms);
    if (text) tipAt = now + 36000 + Math.random() * 24000;
    queue = SHOWS[name]();
    playing = name;
    lift = 0;
    if (step?.kind !== 'go') step = null; else next();
  }

  const raise = () => { root.hidePopover(); root.showPopover(); };
  const watch = new MutationObserver(() => {
    raise();
    bubble.hidden = true;
    const top = surface().id;
    if (top === 'license') show('read'); else if (top === 'ask') show('worry');
    else { queue = []; step = null; wip = 0; wipX = null; art.clearParts(); touched = Date.now(); }
  });
  document.querySelectorAll('dialog').forEach((d) => watch.observe(d, { attributes: true, attributeFilter: ['open'] }));

  const hit = (e) => on?.id === 'bench' && Math.abs(e.clientX / U - x) < 11 && e.clientY / U < floor() + 1 && e.clientY / U > floor() - 19;
  let onPet = () => {};
  addEventListener('click', (e) => {
    if (e.detail === 0 || !e.target.closest('.stage') || !hit(e)) return;
    e.stopPropagation();
    e.preventDefault();
    onPet();
  }, true);
  addEventListener('mousemove', (e) => { document.querySelector('.stage').classList.toggle('on-cat', !!e.target.closest?.('.stage') && hit(e)); });

  root.showPopover();
  let last = performance.now();
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = ts - last;
    const busy = move || turn > 0 || settle > 0 || fx.length || step?.kind === 'go' || !['sit', 'sleep'].includes(step?.pose);
    if (dt < (busy ? 15 : 30)) return;
    last = ts;
    now = ts;
    update(Math.min(dt, 100));
    if (!step && !move && turn <= 0) next();
    if (step || move || turn > 0) draw();
  }
  requestAnimationFrame(frame);

  return {
    show, say,
    set world(w) { const was = world; world = w; if (was.building !== w.building || (!was.booting && w.booting)) { touched = Date.now(); if (!queue.length) step = null; } },
    set download(f) { download = f; },
    set onPet(f) { onPet = f; },
    get mode() { return mode; },
    set mode(m) { mode = m; bubble.hidden = true; queue = []; step = null; try { localStorage.setItem('cat', m); } catch { /* not saved */ } },
  };
})();
