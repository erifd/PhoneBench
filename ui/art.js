'use strict';
/* All pixel art in the app. Sprites are text maps; one letter is one pixel. */
const art = (() => {
  const U = 4; // screen pixels per art pixel
  const BENCH = 28; // bench height, art pixels
  const PAL = {
    k: '#14201d', o: '#e8923f', O: '#b9622a', w: '#fbeed0', p: '#e58a8a', g: '#6cb552', G: '#3c7f43', t: '#c4633f', T: '#8d3f2b',
    y: '#f6d24e', Y: '#c4932a', s: '#c3d0d3', S: '#7d9096', r: '#d2503f', R: '#8e2f2a', b: '#4b8fc9', B: '#2d5f94', l: '#fff6c2',
  };
  const SPRITES = {
    cushion: [
      '..kkkkkkkkkkkkkkkkkkkkkk..',
      '.kpppppppppppppppppppppRk.',
      'kpprrrrrrrrrrrrrrrrrrrrrRk',
      '.kRRRRRRRRRRRRRRRRRRRRRRk.',
      '..kkkkkkkkkkkkkkkkkkkkkk..',
    ],
    plant: [
      '.....kk.....kk..',
      '....kggk...kggk.',
      '.kk.kgGk..kggGk.',
      'kggkkgGk.kggGk..',
      'kgggkkgGkkgGk...',
      '.kgGgkgGkgGkkkk.',
      '..kgGkgGkGkkgggk',
      '...kGGkGGkkgGGk.',
      '....kGGGGkGGkk..',
      '.kkkkkkkkkkkkkk.',
      '.ktttttttttttTk.',
      '.kkkkkkkkkkkkkk.',
      '..kttttttttTTk..',
      '..kttttttttTTk..',
      '...kttttttTTk...',
      '...kttttttTTk...',
      '...kkkkkkkkkk...',
    ],
    lamp: [
      '......kkkk........',
      '....kkrrrrk.......',
      '...krrrrrrRk......',
      '..krrrrrrRRkk.....',
      '.krrrrrrRRkSSk....',
      '.krrrrrRRk.kSSk...',
      '.kkkkRRRk...kSSk..',
      '.k**kkkk.....kSSk.',
      '..kk.........kSSk.',
      '............kSSk..',
      '...........kSSk...',
      '..........kSSk....',
      '.........kSSk.....',
      '.........kSSk.....',
      '..........kSSk....',
      '...........kSSk...',
      '...........kSSk...',
      '.......kkkkkkkkkk.',
      '......krrrrrrrrRRk',
      '......kkkkkkkkkkkk',
    ],
    mug: [
      '.kkkkkkk...',
      'kbbbbbbBkkk',
      'kbbwbbbBk.k',
      'kbwwwbbBk.k',
      'kbbwbbbBkkk',
      'kbbbbbbBk..',
      '.kkkkkkk...',
    ],
    driver: ['.kkk.', 'kyyYk', 'kyyYk', 'kyyYk', 'kyyYk', 'kyyYk', '.kkk.', '.kSk.', '.kSk.', '.kSk.', '.kSk.', '.kSk.', '.kSk.', '.ksk.', '..k..'],
    wrench: ['.kk.kk.', 'ksk.ksk', 'ksk.kSk', 'kssksSk', '.kssSk.', '..ksk..', '..ksk..', '..ksk..', '..ksk..', '..ksk..', '..ksk..', '.kssSk.', 'kskkkSk', 'ksk.kSk', '.kk.kk.'],
    saw: ['..kkkkk...', '.kttttTk..', 'kttkkkttk.', 'kttk.kttk.', 'kttkkkttk.', '.kttttTTk.', '.kssssssk.', '.ksssssSkk', '.ksssssSk.', '.kssssSSkk', '.kssssSk..', '.ksssSSkk.', '.ksssSk...', '.kssSkk...', '.kkkkk....'],
  };
  const ICONS = {
    plus: ['...###...', '...###...', '...###...', '#########', '#########', '#########', '...###...', '...###...', '...###...'],
    gear: ['...###...', '.#.###.#.', '..#####..', '####.####', '###...###', '####.####', '..#####..', '.#.###.#.', '...###...'],
    play: ['.##......', '.####....', '.#####...', '.#######.', '.########', '.#######.', '.#####...', '.####....', '.##......'],
    stop: ['.........', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.........'],
    dots: ['.........', '.........', '.........', '##..##..##', '##..##..##', '.........', '.........', '.........', '.........'],
    folder: ['.........', '####.....', '#########', '#.......#', '#.......#', '#.......#', '#.......#', '#########', '.........'],
    hammer: ['.#####...', '#######..', '#######..', '...##....', '...##....', '...##....', '...##....', '...##....', '...##....'],
    plug: ['..#...#..', '..#...#..', '.#######.', '.#######.', '.#######.', '..#####..', '...###...', '....#....', '....###..'],
  };

  const url = {};
  for (const [name, rows] of Object.entries(ICONS)) {
    const c = document.createElement('canvas');
    c.width = 10; c.height = 9;
    const g = c.getContext('2d');
    rows.forEach((r, y) => [...r].forEach((p, x) => { if (p === '#') g.fillRect(x, y, 1, 1); }));
    url[name] = `url(${c.toDataURL()})`;
  }
  /** Point an <i> at an icon. It takes the color of the text beside it. */
  function icon(node, name) { node.className = 'icon'; node.style.maskImage = url[name]; }
  document.querySelectorAll('[data-icon]').forEach((n) => icon(n, n.dataset.icon));

  const canvas = document.getElementById('scene');
  const g = canvas.getContext('2d');
  const box = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  function sprite(name, x, y, extra = {}) {
    SPRITES[name].forEach((row, j) => [...row].forEach((ch, i) => {
      const c = extra[ch] || PAL[ch];
      if (c) box(c, x + i, y + j, 1, 1);
    }));
  }
  const size = (name) => [Math.max(...SPRITES[name].map((r) => r.length)), SPRITES[name].length];

  /** The window shows the real time of day. */
  function drawWindow(x, y, tick) {
    const hour = new Date().getHours();
    const W = 46;
    const H = 34;
    const night = hour < 6 || hour >= 20;
    const low = !night && (hour < 8 || hour >= 17);
    const sky = night ? ['#141c3a', '#1d2a52', '#2b3c6b'] : low ? ['#6a4c86', '#d8736a', '#f7b267'] : ['#5fb0e0', '#86c8ea', '#b6e0f0'];
    box(PAL.k, x, y, W, H);
    box('#a3683a', x + 1, y + 1, W - 2, H - 2);
    box('#c98a4e', x + 1, y + 1, W - 2, 1);
    box(PAL.k, x + 3, y + 3, W - 6, H - 6);
    sky.forEach((c, i) => box(c, x + 4, y + 4 + i * 9, W - 8, i === 2 ? 8 : 9));
    if (night) {
      [[7, 7], [14, 11], [19, 6], [11, 18], [26, 14], [38, 19]].forEach(([a, b], i) => { if ((tick + i) % 7) box('#f4f1d8', x + a, y + b, 1, 1); });
      box('#f4f1d8', x + 32, y + 6, 5, 7); box('#f4f1d8', x + 31, y + 7, 7, 5); box(sky[0], x + 31, y + 6, 4, 4);
    } else {
      const sy = low ? 17 : 7;
      box('#fff0a8', x + 30, y + sy, 6, 8); box('#fff0a8', x + 29, y + sy + 1, 8, 6);
      box('#fdf8ea', x + 8, y + 10, 11, 3); box('#fdf8ea', x + 11, y + 8, 5, 2);
    }
    const hill = night ? ['#16304a', '#102338'] : ['#4f9a5a', '#37754a'];
    for (let i = 0; i < W - 8; i++) {
      const a = Math.round(5 + 2 * Math.sin(i / 5));
      const b = Math.round(3 + 2 * Math.sin(i / 4 + 2));
      box(hill[0], x + 4 + i, y + H - 4 - a, 1, a);
      box(hill[1], x + 4 + i, y + H - 4 - b, 1, b);
    }
    box(PAL.k, x + W / 2 - 1, y + 3, 2, H - 6);
    box(PAL.k, x + 3, y + H / 2, W - 6, 1);
    box(PAL.k, x - 2, y + H, W + 4, 3);
    box('#c98a4e', x - 1, y + H, W + 2, 1);
    box('#a3683a', x - 1, y + H + 1, W + 2, 1);
  }

  const spot = { floor: 0, home: 40 }; // where the cat stands and sleeps
  let view = null;
  let tick = 0;

  function draw() {
    if (!view) return;
    const { w, h, cm, free, on } = view;
    const top = h - BENCH;
    box('#28605a', 0, 0, w, h);
    box('#235650', 0, 0, w, 3);

    // Lamp light, dithered so it stays pixel art.
    const items = [];
    let right = w - 5;
    const place = (name, gap) => {
      const [sw, sh] = size(name);
      if (right - sw < free) return;
      right -= sw;
      items.push([name, right, sh]);
      right -= gap;
    };
    place('lamp', 3); place('cushion', 5); place('plant', 5); place('mug', 5);
    const lamp = items.find((i) => i[0] === 'lamp');
    const bed = items.find((i) => i[0] === 'cushion');
    spot.floor = top + (bed ? 2 : 3);
    spot.home = bed ? bed[1] + 14 : w - 20;
    if (on && lamp) {
      const ly = top + 3 - lamp[2] + 8;
      for (let y = ly; y < top; y++) {
        const half = 3 + (y - ly);
        for (let x = lamp[1] + 3 - half; x < lamp[1] + 3 + half; x++) if ((x + y) % 2) box('#4d8568', x, y, 1, 1);
      }
    }

    // Pegboard: one hole per centimetre, measured up from the bench.
    for (let y = top + 2 - cm; y > 1; y -= cm) {
      for (let x = 2; x < w; x += cm) { box('#17403b', x, y, 1, 1); box('#2f6a63', x, y + 1, 1, 1); }
    }

    if (w - 54 > free) {
      drawWindow(w - 52, 7, tick);
      let x = w - 60;
      for (const t of ['saw', 'wrench', 'driver']) {
        x -= size(t)[0] + 4;
        if (x < free) break;
        box(PAL.k, x + (size(t)[0] >> 1) - 1, 8, 3, 2);
        sprite(t, x, 10);
      }
    }

    // Bench
    box(PAL.k, 0, top - 1, w, 1);
    box('#d39a5c', 0, top, w, 5);
    box('#e6b577', 0, top, w, 1);
    for (let x = 9; x < w; x += 31) box('#b97f46', x, top + 2 + (x % 2), 12, 1);
    box(PAL.k, 0, top + 5, w, 1);
    box('#8c5630', 0, top + 6, w, BENCH - 6);
    box('#a3683a', 0, top + 6, w, 1);
    box('#6d4025', 0, top + 16, w, 1);
    for (let x = 14; x < w; x += 47) {
      box('#6d4025', x, top + 7, 1, 9); box('#6d4025', x + 21, top + 17, 1, BENCH - 17);
      box('#7a4a29', x + 6, top + 11, 9, 1); box('#7a4a29', x + 28, top + 21, 11, 1);
    }

    for (const [name, x, sh] of items) {
      const y = top + 3 - sh;
      box('#b97f46', x + 1, top + 3, size(name)[0] - 2, 1);
      sprite(name, x, y, { '*': on ? PAL.l : PAL.S });
    }
  }

  /** free: first art pixel column to the right of the phones. */
  function scene(next) {
    view = next;
    if (canvas.width !== next.w || canvas.height !== next.h) {
      canvas.width = next.w; canvas.height = next.h;
      canvas.style.width = `${next.w * U}px`; canvas.style.height = `${next.h * U}px`;
    }
    draw();
  }
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  setInterval(() => { if (!still.matches && !document.hidden) { tick++; draw(); } }, 600);

  return { scene, icon, U, BENCH, get floor() { return spot.floor; }, get home() { return spot.home; } };
})();
