'use strict';
/* The workshop cat: walks the bench, climbs onto dialogs, uses tools, and gives directions. */
const pet = (() => {
  const U = 4; // screen pixels per art pixel, same as the scene
  const BEAT = 90; // step lengths below are counted in beats of this many ms
  const C = {
    k: '#14201d', o: '#e8923f', O: '#b9622a', w: '#fbeed0', p: '#e58a8a', g: '#6cb552', t: '#a3683a', T: '#6d4025', y: '#f6d24e', Y: '#c4932a',
    s: '#dbe4e4', S: '#8fa3a8', r: '#d2503f', R: '#8e2f2a', b: '#4b8fc9', B: '#a9d3ee',
  };

  /* Parts hold fills only. The dark outline is added when they are drawn. */
  const HEAD = ['.o.....o.', '.oo...oo.', '.oooOooo.', 'ooooooooo'];
  const EYES = {
    open: ['ookoookoo', 'ookoookoo'], shut: ['ooooooooo', 'okkoookko'], happy: ['ookoookoo', 'okokokoko'], wide: ['okkoookko', 'okkoookko'], left: ['okooookoo', 'okooookoo'], back: ['ooOoOoOoo', 'ooooooooo'],
  };
  const CHIN = ['owwwpwwwo', '.wwwwwww.'];
  const PART = {
    long: ['.ooOooOooOoo.', 'oooOooOooOooo', 'oooOooOooOooo', 'ooooooooooooo', '.wwwwwwwwwoo.'],
    upright: ['..oooo..', '.oooooo.', '.owwooOO', '.owwwooo', '.owwwoOO', 'oowwwooo', 'oowwwooo', 'oooooooo'],
    sleep: ['.....oooooo....', '...oOooOooOoo..', '..ooOooOooOooo.', 'oooooooooooooo.', 'oooooooooooooo.'],
    hat: ['...yyy...', '.yyyYyyy.', '.yyyYyyy.', 'YYYYYYYYY'],
    shades: ['kkkkkkkkk', '.kBk.kBk.'],
    hammerUp: ['SSSSS', 'SSSSS', '..t..', '..t..', '..t..', '..t..'],
    hammerMid: ['.SS...', 'SSSS..', 'SSStt.', '.S.ttt', '....tt'],
    hammerDown: ['SS....', 'SS....', 'SStttt', 'SS....', 'SS....'],
    wrenchUp: ['s.s', 's.s', 'sss', '.s.', '.s.', '.s.', '.s.'],
    wrenchMid: ['.s....', 'ss....', '.sss..', '...ss.', '....ss'],
    wrenchDown: ['ss.....', '..sssss', 'ss.....'],
    broom: ['...t...', '...t...', '...t...', '...t...', '...t...', '...t...', '..rrr..', '.yyyyy.', 'yyYyYyy', 'yYyYyYy'],
    camera: ['.SS....', 'SSSSSSS', 'SSBBBSS', 'SSBbBSS', 'SSBBBSS', 'SSSSSSS'],
    folder: ['yyy.....', 'yyyyyyyy', 'YYYYYYYY', 'yyyyyyyy', 'yyyyyyyy', 'yyyyyyyy'],
    crate: ['tttyyttt', 'tTTyyTTt', 'tttyyttt', 'tttttttt', 'tTTTTTTt', 'tttttttt'],
    plug: ['s.s.', 's.s.', 'rrrr', 'rrrr', '.rr.'],
    glass: ['.sss..', 'sBBBs.', 'sBBBs.', 'sBBBs.', '.sss..', '....t.', '.....t'],
    phone: ['SSSSS', 'SBBBS', 'SBbBS', 'SBBBS', 'SBBBS', 'SbBBS', 'SSSSS'],
    pencil: ['...pp', '..yyp', '.yyy.', 'wyy..', 'kw...'],
    paper: ['wwwwww', 'wSSSSw', 'wwwwww', 'wSSSSw', 'wwwwww', 'wSSSww', 'wwwwww'],
    chip: ['ggggg', 'gyyyg', 'gyyyg', 'gyyyg', 'ggggg'],
    yarn: ['.ppp.', 'pwppp', 'ppwpp', 'pppwp', '.ppp.'],
    yarn2: ['.ppp.', 'pppwp', 'ppwpp', 'pwppp', '.ppp.'],
    heart: ['rr.rr', 'rprrr', 'rrrrr', '.rrr.', '..r..'],
    star: ['..y..', '..y..', 'yywyy', '..y..', '..y..'],
    spark: ['y.y', '.w.', 'y.y'],
    huh: ['.yy.', 'y..y', '..y.', '....', '..y.'],
    bang: ['rr', 'rr', 'rr', '..', 'rr'],
    drop: ['.b.', 'bBb', 'bbb'],
    puff: ['.ss.', 'ssss', '.ss.'],
    zed: ['www', '..w', '.w.', 'w..', 'www'],
    flash: ['..w...w..', 'w..www..w', '..wwwww..', '.wwwwwww.', '..wwwww..', 'w..www..w', '..w...w..'],
  };

  // Where the paw holds each tool. Anything else is held by the middle of its right side.
  const GRIP = { hammerUp: [2, 5], hammerMid: [5, 4], hammerDown: [5, 2], wrenchUp: [1, 6], wrenchMid: [5, 4], wrenchDown: [6, 1], broom: [3, 5], pencil: [3, 1], glass: [5, 6] };
  const ARMS = {
    low: { rows: ['oooo', 'wwoo'], x: -8, y: -4, paw: [-8, -3] },
    mid: { rows: ['oooo', 'wwoo'], x: -8, y: -7, paw: [-8, -6] },
    up: { rows: ['ww..', 'oooo', '.ooo'], x: -9, y: -10, paw: [-9, -10] },
    high: { rows: ['ww..', 'ooo.', '.ooo', '..oo'], x: -10, y: -13, paw: [-9, -13] },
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
  let ctx = body.getContext('2d');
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
  let mode = 'talk';
  try { mode = localStorage.getItem('cat') || 'talk'; } catch { /* default */ }

  /* ---- Drawing ---- */
  function stamp(c, rows, ox, oy, { flip = false, outline = true } = {}) {
    const w = Math.max(...rows.map((r) => r.length));
    const at = (i, j) => { const p = rows[j]?.[flip ? w - 1 - i : i]; return p && p !== '.' ? p : null; };
    if (outline) {
      c.fillStyle = C.k;
      for (let j = -1; j <= rows.length; j++) {
        for (let i = -1; i <= w; i++) if (!at(i, j) && (at(i - 1, j) || at(i + 1, j) || at(i, j - 1) || at(i, j + 1))) c.fillRect(ox + i, oy + j, 1, 1);
      }
    }
    for (let j = 0; j < rows.length; j++) for (let i = 0; i < w; i++) { const p = at(i, j); if (p) { c.fillStyle = C[p]; c.fillRect(ox + i, oy + j, 1, 1); } }
  }
  /** Draw relative to the cat's feet, mirrored when it faces right. */
  function part(rows, dx, dy, opt) {
    const w = Math.max(...rows.map((r) => r.length));
    const flip = face > 0;
    stamp(ctx, rows, OX + (flip ? -dx - w : dx), OY + dy, { flip, ...opt });
  }
  const head = (eyes, dx, dy) => part(eyes === 'back' ? [...HEAD, ...EYES.back, 'ooooooooo', '.ooooooo.'] : [...HEAD, ...EYES[eyes], ...CHIN], dx, dy);
  const blinking = () => now % 3700 < 130 || (now % 9100 > 260 && now % 9100 < 390);
  const wave = (ms, phase = 0) => Math.sin((now / ms) * Math.PI * 2 + phase);

  /** A tail that ripples from its base to its tip. */
  function tail(dx, dy, { rows = 7, amp = 1.6, ms = 1500 } = {}) {
    const out = [];
    for (let j = 0; j < rows; j++) {
      const k = 1 - j / (rows - 1); // 1 at the tip
      const at = Math.round(3 - k + Math.sin((now / ms) * Math.PI * 2 - k * 2.2) * amp * k + k * k * 2);
      out.push('.'.repeat(Math.max(0, at)) + 'oo');
    }
    out.push('.ooo');
    part(out, dx, dy - rows);
  }

  /** Lean a tool sideways from its top. */
  const lean = (rows, by) => rows.map((r, j) => { const d = Math.round((by * j) / (rows.length - 1)) + 3; return '.'.repeat(d) + r; });

  function hold(tool, paw, shift = 0) {
    const rows = PART[tool];
    const w = Math.max(...rows.map((r) => r.length));
    const [gx, gy] = GRIP[tool] || [w - 1, rows.length >> 1];
    if (tool === 'broom') part(lean(rows, shift), paw[0] - gx - 3, paw[1] - gy);
    else part(rows, paw[0] - gx, paw[1] - gy);
  }

  /**
   * One leg, drawn row by row from hip to paw. The paw is planted for the first part of
   * its cycle, moving back exactly as fast as the cat moves forward, then lifts and swings.
   */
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
      // Knees fold forward and hocks fold back, most in the middle of the swing.
      const at = Math.round(width / 2 + reach * q + Math.sin(q * Math.PI) * bend * (0.4 + up));
      rows.push(`${'.'.repeat(Math.max(0, at))}${(r === len - 1 ? (far ? 'O' : 'w') : color).repeat(2)}`);
    }
    part(rows, hip - width / 2, -6 + drop);
  }
  const GAITS = {
    walk: { duty: 0.62, step: 5.6, high: 1.7, feet: [0.25, 0, 0.75, 0.5] }, // one paw at a time
    run: { duty: 0.42, step: 7.2, high: 2.6, feet: [0.5, 0, 0, 0.5] }, // opposite pairs
  };
  /** Distance covered by one full cycle, so planted paws never slide. */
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
    part(PART.long, -7, -11 + bob);
    if (tool) part(PART[tool], -13 - Math.min(6, PART[tool][0].length - 2), -11 - (PART[tool].length >> 1) + nod + (tool === 'broom' ? 2 : 0));
    head(blinking() ? 'shut' : 'open', -13, -18 + nod);
  }

  /** Sitting up. `low` squashes the body, from 0 to 4 pixels. */
  function drawUpright({ tool, eyes = 'open', arm, low = 0, hat, shades, shift, both, tuck, noTail, paw = 0 } = {}) {
    if (!noTail) tail(3, -1, { amp: 1.8 });
    part(PART.upright.slice(low), -4, -10 + low);
    if (tuck) { part(['ww'], -4, -1); part(['ww'], 1, -1); } else { part(['www'], -5, -2); part(['www'], 0, -2); }
    const e = eyes === 'open' && blinking() ? 'shut' : eyes;
    const a = arm && ARMS[arm];
    head(e, -6, -18 + low);
    if (hat) part(PART.hat, -6, -20 + low);
    if (shades) part(PART.shades, -6, -14 + low, { outline: false });
    if (both) part(ARMS.high.rows.map((r) => [...r].reverse().join('')), 4, -13 + low);
    if (a) {
      if (tool) hold(tool, [a.paw[0] + paw, a.paw[1] + low], shift);
      part(a.rows, a.x + paw, a.y + low);
    }
  }

  let was = 0; // step time on the previous frame
  /** True on the one frame where a repeating action reaches `at` ms. */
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
      part(['ww', 'oo', 'oo', 'oo'], -5, q < 320 ? -11 : -10);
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
      const q = Math.sin((p / 900) * Math.PI * 2);
      drawUpright({ arm: q > 0.55 ? 'low' : q > -0.2 ? 'mid' : undefined, eyes: 'left', low: 1 });
      part(PART[Math.floor(p / 170) % 2 ? 'yarn' : 'yarn2'], -18 - Math.round((1 - q) * 3), -5);
    },
    stretch: (p, s) => {
      // Front end dips, back end stays up, then it eases back.
      const k = Math.min(1, Math.sin(Math.min(1, p / (s.n * BEAT)) * Math.PI) * 1.5);
      const d = Math.round(k * 4);
      tail(5, -8, { rows: 7, amp: 0.8 });
      part(['oo', 'oo', 'oo', 'ww'], 3, -4); part(['oo', 'oo', 'oo', 'ww'], 5, -4);
      part([`${'w'}${'o'.repeat(4 + d)}`, `${'w'}${'o'.repeat(4 + d)}`], -7 - d, -2);
      const w = PART.long[1].length;
      const rows = Array.from({ length: 5 + d }, (_, j) => Array.from({ length: w }, (_, i) => PART.long[j - Math.round(d * (1 - i / (w - 1)))]?.[i] || '.').join(''));
      part(rows, -7, -9);
      head(k > 0.5 ? 'shut' : 'open', -13, -16 + d + (d >> 1));
    },
    sleep: (p) => {
      const b = wave(3400) > 0 ? 1 : 0;
      part(PART.sleep, -5, -7);
      if (b) { part(['oOooOo'], 0, -8, { outline: true }); part(['oOooOooO'], 0, -7, { outline: false }); }
      head('shut', -11, -10);
      if (beat(p, 2300, 700)) emit('zed', -9, 13, { vx: -0.25, vy: -0.42, life: 22 });
    },
  };

  /** Dropping: legs reaching for the ground, tail up. */
  function drawFall() {
    tail(5, -10, { rows: 8, amp: 0.6, ms: 400 });
    for (const [dx, far] of [[-3, 1], [5, 1], [-6, 0], [3, 0]]) part(far ? ['OO', 'OO', 'OO', 'OO', 'OO'] : ['oo', 'oo', 'oo', 'oo', 'ww'], dx, -5);
    part(PART.long, -7, -11);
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
    if (k > 0.12 && k < 0.92) { part(['oo', 'ww'], -7, -1); part(['oo', 'ww'], 4, -1); }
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
      // On top of the dialog, or on its title bar when the window is too short for that.
      const base = r.top > 92 ? r.top : d.querySelector('h2').getBoundingClientRect().bottom - U;
      return { id: d.id, floor: Math.round(base / U), min: r.left / U + 18, max: r.right / U - 14 };
    }
    const r = document.querySelector('.stage').getBoundingClientRect();
    return { id: 'bench', floor: Math.round((r.top + (art.floor || 0) * U) / U), min: 18, max: r.right / U - 14 };
  }
  const floor = () => on?.floor || 0;
  const clamp = (v) => Math.max(on.min, Math.min(on.max, v));
  const home = () => (on.id === 'bench' ? art.home : on.max - 8);

  /** A spot beside a phone: its right side if there is room, otherwise its left. */
  function beside(id) {
    const n = id && document.querySelector(`.phone[data-id="${CSS.escape(id)}"] .body`);
    if (!n || on.id !== 'bench') return { x: on.max - 24, face: -1 };
    const r = n.getBoundingClientRect();
    const right = r.right / U + 15;
    return right < on.max ? { x: right, face: -1 } : { x: r.left / U - 15, face: 1 };
  }

  /* ---- Steps ---- */
  const go = (to, opt = {}) => ({ kind: 'go', to, ...opt });
  const act = (pose, n, opt = {}) => ({ kind: 'act', pose, n, ...opt });
  const visit = (opt) => go(() => beside(world.selected), { run: true, ...opt });

  /** What each thing you do looks like. */
  const SHOWS = {
    hello: () => [act('stretch', 12), act('wave', 22)],
    help: () => [act('wave', 40)],
    pet: () => [act('cheer', 18, { burst: 'heart' }), act('sit', 14, { eyes: 'happy' })],
    visit: () => [visit(), act('sit', 34)],
    start: () => [visit(), act('tap', 16)],
    stop: () => [visit(), act('tap', 8), act('wave', 14)],
    ready: () => [visit(), act('cheer', 22, { burst: 'star' })],
    win: () => [visit(), act('cheer', 34, { burst: 'heart' }), act('wave', 14)],
    fail: () => [act('sad', 40, { burst: 'bang' })],
    folder: () => [visit({ tool: 'folder' }), act('hold', 20, { tool: 'folder', eyes: 'happy', burst: 'star' })],
    plug: () => [visit({ tool: 'plug' }), act('hold', 10, { tool: 'plug', eyes: 'left' }), act('cheer', 18, { burst: 'spark' })],
    camera: () => [visit({ tool: 'camera' }), act('hold', 10, { tool: 'camera', eyes: 'left' }), act('hold', 14, { tool: 'camera', eyes: 'happy', burst: 'flash' })],
    crate: () => [visit({ tool: 'crate' }), act('hold', 12, { tool: 'crate' }), act('cheer', 16, { burst: 'star' })],
    deliver: () => [go(() => ({ x: on.max }), { run: true }), visit({ tool: 'phone', run: false }), act('cheer', 24, { burst: 'star' })],
    spin: () => [visit(), act('spin', 22)],
    shades: () => [visit(), act('shades', 44, { burst: 'star' })],
    sweep: () => [visit({ tool: 'broom' }), act('sweep', 34), act('sit', 12, { eyes: 'happy' })],
    tidy: () => [act('sweep', 30)],
    tune: () => [visit({ tool: 'wrenchDown' }), act('wrench', 26), act('sit', 12, { eyes: 'happy' })],
    // On top of dialogs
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
    if (!world.running && quiet > 25000) return [go(() => ({ x: home(), face: -1 })), act('sleep', 60)];
    return pickOne([
      () => [act('sit', 70)], () => [act('sit', 90)], () => [act('sit', 80)],
      () => [act('groom', 28), act('sit', 40)],
      () => [act('stretch', 14), act('sit', 60)],
      () => [go(() => ({ x: on.min + Math.random() * (on.max - on.min) })), act('sit', 70)],
      () => [act('yarn', 40), act('sit', 30)],
    ])();
  }

  function next() {
    if (!queue.length) { playing = ''; queue = idle(); }
    const walked = step?.kind === 'go' && step.moved;
    step = queue.shift();
    step.p = 0;
    was = 0;
    lift = 0;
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

  /** Step onto a new surface: up from behind a dialog, or down onto the bench. */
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
    if (air.width !== w || air.height !== h) { air.width = w; air.height = h; air.style.width = `${w * U}px`; air.style.height = `${h * U}px`; } else fxCtx.clearRect(0, 0, w, h);
    for (const p of fx) stamp(fxCtx, PART[p.name], Math.round(p.x) - (PART[p.name][0].length >> 1), Math.round(p.y));

    ctx.clearRect(0, 0, W, 60);
    if (move?.kind === 'climb') drawClimb(Math.min(1, move.p / move.ms));
    else if (move) { if (!move.down) drawFall(); else drawUpright({ low: move.p < move.ms + 110 ? 4 : 2, eyes: 'shut' }); }
    else if (turn > 0) drawUpright({ noTail: true, low: 1 });
    else if (step.kind === 'go') drawWalk(step.tool, step.run && v > 26);
    else if (settle > 0) drawUpright({ low: settle > 75 ? 3 : 1, tool: step.pose === 'hold' ? step.tool : undefined, arm: step.pose === 'hold' ? 'mid' : undefined });
    else POSES[step.pose](step.p, step);
    // Whole screen pixels keep it sharp while still moving smoothly.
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

  /** Play a reaction now, dropping whatever the cat was doing. */
  function show(name, text, ms) {
    touched = Date.now();
    if (mode === 'nap') { if (name === 'pet') emit('heart', -8, 15); return; }
    // Typing or clicking through options keeps the same action going instead of restarting it.
    if (playing === name && !text && step?.kind === 'act') { step.p %= 1800; return; }
    bubble.hidden = true;
    say(text, ms);
    queue = SHOWS[name]();
    playing = name;
    lift = 0;
    if (step?.kind !== 'go') step = null; else next();
  }

  // Dialogs open above everything, so lift the cat back over them.
  const raise = () => { root.hidePopover(); root.showPopover(); };
  const watch = new MutationObserver(() => {
    raise();
    bubble.hidden = true;
    const top = surface().id;
    if (top === 'license') show('read'); else if (top === 'ask') show('worry');
    else { queue = []; step = null; touched = Date.now(); }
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
  /** Full speed while something moves, slower while it only breathes. */
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = ts - last;
    const busy = move || turn > 0 || settle > 0 || fx.length || step?.kind === 'go' || ['cheer', 'spin', 'hammer'].includes(step?.pose);
    if (dt < (busy ? 15 : 60)) return;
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
