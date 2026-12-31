'use strict';
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const gb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.ceil(b / 1e6)} MB`);

let info;
let cat;
let devices = [];
let selected = null;
let building = false;
let cancelled = false;
const shots = {};
const busyPower = new Set();
const current = () => devices.find((d) => d.id === selected);

/* ---- Log ---- */
let logs = [];
const matches = (l) => l.text.toLowerCase().includes($('filter').value.toLowerCase());
const lineEl = (l) => el('div', { textContent: l.text, className: l.level });
let queue = [];
function log(text, level = '') {
  if (!queue.length) requestAnimationFrame(flush);
  queue.push({ text, level });
}
function flush() {
  const box = $('lines');
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  logs.push(...queue);
  box.append(...queue.filter(matches).map(lineEl));
  queue = [];
  if (logs.length > 5000) logs = logs.slice(-4000);
  while (box.childElementCount > 5000) box.firstChild.remove();
  if (stick) box.scrollTop = box.scrollHeight;
}
$('filter').oninput = () => { $('lines').replaceChildren(...logs.filter(matches).map(lineEl)); };
$('clear').onclick = () => { logs = []; $('lines').replaceChildren(); pet.show('tidy'); };
$('filter').addEventListener('input', () => pet.show('search'));
bench.onLog((l) => {
  log(l.text, l.level);
  // Runs started from Android Studio only show up here.
  if (!building && l.level === 'good' && / is running on /.test(l.text)) pet.show('win', 'Your app is running!');
});
const guard = async (p, quiet) => { try { return await p; } catch (e) { log(e.message, 'error'); if (!quiet) pet.show('fail', 'That didn\'t work. The log says why.'); return undefined; } };

/* ---- Bench ---- */
function cmSize(d) {
  const phone = !d.ios && (info.phones.find((p) => p.width === d.width && p.height === d.height && d.name.startsWith(p.name.replace(/ \(.*/, '')))
    || info.phones.find((p) => p.width === d.width && p.height === d.height));
  const diag = (phone?.inches || Math.hypot(d.width, d.height) / d.density) * 2.54;
  const k = diag / Math.hypot(d.width, d.height);
  return [d.width * k, d.height * k];
}
const versionName = (d) => {
  const major = parseInt(d.api, 10);
  return cat?.images.find((i) => parseInt(i.api, 10) === major)?.android || (major >= 33 ? major - 20 : `API ${d.api}`);
};

function choose(id) { selected = id; if (id) bench.select(id); }

function setButton(id, icon, text) {
  art.icon($(id).querySelector('i'), icon);
  $(id).querySelector('span').textContent = text;
}

/** Ask before erasing anything. Resolves true only on the red button. */
async function ask(title, text, yes) {
  $('a-title').textContent = title;
  $('a-text').textContent = text;
  $('a-yes').textContent = yes;
  $('ask').returnValue = '';
  $('ask').showModal();
  await new Promise((r) => { $('ask').onclose = r; });
  return $('ask').returnValue === 'yes';
}

function render() {
  const shelf = $('shelf');
  const sizes = devices.map(cmSize);
  const { U, BENCH } = art;
  // Everything below is in art pixels, so phones line up with the pegboard behind them.
  const h = Math.floor(shelf.clientHeight / U);
  const cm = Math.max(2, Math.min(7, Math.floor((h - BENCH - 12) / Math.max(15.5, ...sizes.map((s) => s[1])))));
  if (!devices.length) {
    const b = el('button', { textContent: 'New device', className: 'primary', onclick: openCreate });
    shelf.replaceChildren(el('div', { className: 'empty' }, el('h2', { textContent: 'The bench is empty' }), el('p', { textContent: info.ios ? 'Pick an Android phone or an iPhone, and it runs here on your Mac.' : 'Pick a phone and an Android version, and it runs here on your computer.' }), b));
  } else {
    const focus = document.activeElement?.dataset?.id;
    const keep = shelf.scrollLeft;
    shelf.replaceChildren(...devices.map((d, i) => {
      const glass = el('div', { className: 'glass' });
      if (d.state === 'ready' && shots[d.id]) glass.append(el('img', { src: shots[d.id], alt: '' }));
      else if (d.state === 'booting') glass.append(el('span', { className: 'load', ariaLabel: 'Starting' }, el('b'), el('b'), el('b')));
      else glass.append(d.state === 'off' ? 'Off' : 'On');
      const body = el('div', { className: 'body' }, glass);
      body.style.width = `${(Math.round(sizes[i][0] * cm) + 4) * U}px`;
      body.style.height = `${(Math.round(sizes[i][1] * cm) + 4) * U}px`;
      const b = el('button', { className: `phone ${d.state}`, onclick: () => { choose(d.id); render(); pet.show('visit'); } }, body,
        el('div', { className: 'cap' }, el('span', {}, el('b', { textContent: d.name }), el('small', { textContent: d.ios ? `iOS ${d.api}` : /Android \d/.test(d.name) ? `API ${d.api}` : `Android ${versionName(d)}` }))));
      b.dataset.id = d.id;
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', d.id === selected);
      return b;
    }));
    shelf.scrollLeft = keep;
    if (focus) shelf.querySelector(`[data-id="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  }
  const lastPhone = shelf.querySelector('.phone:last-child');
  art.scene({
    w: Math.ceil(shelf.clientWidth / U), h, cm, on: devices.some((x) => x.state === 'ready'),
    free: lastPhone ? Math.ceil((lastPhone.getBoundingClientRect().right - shelf.getBoundingClientRect().left + shelf.scrollLeft) / U) + 3 : 0,
  });
  const d = current();
  $('dev').hidden = !d;
  if (d) {
    $('dev-name').textContent = d.name;
    $('dev-info').textContent = `${d.ios ? `iOS ${d.api}` : `Android ${versionName(d)} (API ${d.api})`}, ${d.width} × ${d.height}${d.ram ? `, ${+(d.ram / 1024).toFixed(1)} GB memory` : ''}`;
    setButton('power', d.state === 'off' ? 'play' : 'stop', d.state === 'off' ? 'Start' : 'Stop');
    $('power').className = d.state === 'off' ? 'primary' : 'danger';
    $('power').disabled = busyPower.has(d.id) && d.state === 'off';
    $('more').disabled = d.state === 'booting';
    for (const b of $('menu').children) b.hidden = !b.classList.contains(d.state === 'off' ? 'off' : 'on') || (b.dataset.os && b.dataset.os !== (d.ios ? 'ios' : 'android'));
  }
  tellCat();
  $('l-plain').disabled = !$('project').value;
  setButton('run', building ? 'stop' : 'hammer', building ? 'Cancel build' : 'Build and run');
  $('run').disabled = !building && (!d || !$('project').value);
}

let last = '';
async function refresh() {
  const list = await guard(bench.devices(), true);
  if (!list) return;
  for (const now of list) {
    if (now.state === 'ready' && devices.find((d) => d.id === now.id)?.state === 'booting' && !building) pet.show('ready', `${now.name} is ready!`);
  }
  devices = list;
  if (!current()) choose(devices[0]?.id || null);
  const sig = JSON.stringify([devices, selected]);
  if (sig !== last) { last = sig; render(); }
}
async function loop() {
  await refresh();
  if (document.visibilityState === 'visible') {
    for (const d of devices.filter((x) => x.state === 'ready')) {
      const s = await bench.screen(d.serial).catch(() => null);
      if (s && s !== shots[d.id]) { shots[d.id] = s; if (!$('menu').matches(':popover-open')) render(); }
    }
  }
  setTimeout(loop, 2000);
}
addEventListener('resize', render);

async function power(opts = {}) {
  const d = current();
  pet.show(opts.wipe ? 'sweep' : d.state === 'off' ? 'start' : 'stop', d.state === 'off' ? 'Waking it up. This can take a minute.' : 'Good night, phone.');
  if (d.state !== 'off') { await guard(bench.stop(d.id)); delete shots[d.id]; return refresh(); }
  busyPower.add(d.id);
  render();
  setTimeout(refresh, 400);
  await guard(bench.start({ id: d.id, ...opts }));
  busyPower.delete(d.id);
  return refresh();
}
$('power').onclick = () => power();
$('menu').onclick = async (e) => {
  const act = e.target.dataset.act;
  if (!act) return;
  $('menu').hidePopover();
  const d = current();
  if (act === 'cold') power({ cold: true });
  else if (act === 'wipe') { if (await ask(`Erase ${d.name}?`, 'Its apps, files and settings are erased, then it starts fresh. This cannot be undone.', 'Erase')) power({ wipe: true }); }
  else if (act === 'remove') {
    if (!await ask(`Delete ${d.name}?`, 'Its apps, files and settings are erased. This cannot be undone.', 'Delete')) return;
    pet.show('sweep', 'All cleaned up.');
    await guard(bench.remove(d.id));
    refresh();
  }
  else {
    pet.show({ rotate: 'spin', dark: 'shades', shot: 'camera', apk: 'crate', app: 'crate' }[act]);
    await guard(bench.action({ id: d.id, name: act }));
  }
};

/* ---- Project ---- */
function fillProjects(pick) {
  $('project').replaceChildren(...(info.projects.length ? info.projects.map((p) => el('option', { value: p.dir, textContent: p.name, title: p.dir })) : [el('option', { value: '', textContent: 'None chosen' })]));
  if (pick && info.projects.some((p) => p.dir === pick)) $('project').value = pick;
  fillModules();
}
function fillModules() {
  const p = info.projects.find((x) => x.dir === $('project').value);
  $('module').replaceChildren(...(p?.modules || []).map((m) => el('option', { value: m, textContent: m || '(root)' })));
  $('module-l').textContent = p?.ios ? 'Scheme' : 'Module';
  $('variant-l').textContent = p?.ios ? 'Configuration' : 'Variant';
  $('connect').querySelector('span').textContent = p?.ios ? 'Add to Xcode' : 'Add to Android Studio';
  $('connect-hint').textContent = p?.ios ? "Lets you run this app on your phone here with Xcode's Run button."
    : `Adds a Phonebench panel and Run button to Android Studio.${info.ios && !p ? ' For Xcode, choose an Xcode project first.' : ''}`;
  render();
}
$('project').onchange = () => { fillModules(); pet.show('folder'); };
$('module').onchange = () => pet.show('tune');
$('variant').oninput = () => pet.show('tune');
$('browse').onclick = async () => {
  const p = await guard(bench.pickProject());
  if (!p) return;
  info.projects = [p, ...info.projects.filter((x) => x.dir !== p.dir)];
  fillProjects(p.dir);
  pet.show('folder', `Got it: ${p.name}`);
  info.root = (await bench.init()).root;
};
/* Android Studio: the plugin, or the plain run entry for people who can't install it. */
async function showLink() {
  const s = await bench.studioState();
  $('l-file').textContent = s.file;
  $('l-state').textContent = s.connected ? 'Android Studio is connected.' : 'Not connected yet. This changes by itself once the plugin is running.';
  $('l-state').className = s.connected ? 'good' : '';
}
$('connect').onclick = async () => {
  const p = info.projects.find((x) => x.dir === $('project').value);
  if (!p?.ios) { showLink(); $('link').showModal(); return; }
  let ok = false;
  await guard(bench.connectXcode({ dir: p.dir, module: $('module').value }).then(() => { ok = true; }));
  if (!ok) return;
  $('x-err').textContent = '';
  $('xlink').showModal();
  pet.show('plug');
};
$('x-open').onclick = () => bench.editApp($('project').value).catch((e) => { $('x-err').textContent = e.message; });
$('l-show').onclick = () => { bench.showPlugin(); pet.show('folder'); };
$('l-plain').onclick = async () => {
  $('link').close();
  let ok = false;
  await guard(bench.connectStudio({ dir: $('project').value, module: $('module').value, variant: $('variant').value.trim() }).then(() => { ok = true; }));
  if (ok) pet.show('plug', 'Added! Pick Phonebench next to the Run button in Android Studio.', 7000);
};
bench.onStudio(() => { showLink(); pet.show('plug', 'Android Studio is connected!'); });
bench.onSelected((id) => { if (devices.some((d) => d.id === id)) { selected = id; render(); pet.show('visit'); } });
bench.onProjects(async () => { const keep = $('project').value; info.projects = (await bench.init()).projects; fillProjects(keep || info.projects[0]?.dir); });
$('run').onclick = async () => {
  if (building) { cancelled = true; bench.cancelBuild(); return; }
  // An iPhone app needs an iPhone, so switch to one that fits.
  const wantIos = !!info.projects.find((p) => p.dir === $('project').value)?.ios;
  if (!!current()?.ios !== wantIos) {
    const fit = devices.filter((d) => !!d.ios === wantIos);
    if (!fit.length) {
      pet.show('help', wantIos ? 'This is an iPhone app. Make an iPhone first.' : 'This is an Android app. Make an Android phone first.', 6500);
      if (info.ios) $('c-os').value = wantIos ? 'ios' : 'android';
      openCreate();
      return;
    }
    choose((fit.find((d) => d.state === 'ready') || fit[0]).id);
  }
  building = true;
  cancelled = false;
  render();
  pet.say('On it!');
  let ok = false;
  await guard(bench.runApp({ id: selected, dir: $('project').value, module: $('module').value, variant: $('variant').value.trim() }).then(() => { ok = true; }), true);
  building = false;
  render();
  if (ok) pet.show('win', 'Your app is running!');
  else if (cancelled) pet.show('tidy', 'Okay, stopped.');
  else pet.show('fail', 'The build broke. The red lines in the log say why.', 7000);
};

/* ---- New device ---- */
const KINDS = {
  google_apis: ['Google services', 'Best for development. Has Google Maps and sign-in APIs, and allows root access.'],
  google_apis_playstore: ['Google services and Play Store', 'Closest to a phone from a shop. No root access.'],
  default: ['Plain Android', 'Smallest and lightest. No Google services.'],
};
let autoName = true;
let plan = null;
let iphones = { types: [], versions: [] };
const makingIos = () => $('c-os').value === 'ios';
const phoneNow = () => {
  const v = document.querySelector('#phones input:checked')?.value;
  if (makingIos()) return iphones.types.find((t) => t.id === v) || { name: 'iPhone' };
  return v === 'custom' ? { name: 'Custom phone', width: +$('c-w').value, height: +$('c-h').value, density: +$('c-d').value } : info.phones[+v];
};
const imageNow = () => cat.images.find((i) => i.path === $('c-kind').value);

function buildPhoneList() {
  const box = $('phones');
  const row = (value, name, res) => el('label', {}, el('input', { type: 'radio', name: 'phone', value }), el('span', { textContent: name }), el('small', { textContent: res }));
  box.replaceChildren();
  if (makingIos()) {
    for (const f of ['iPhone', 'iPad']) {
      const some = iphones.types.filter((t) => t.family === f);
      if (some.length) box.append(el('h3', { textContent: f }), ...some.map((t) => row(t.id, t.name, '')));
    }
    if (box.querySelector('input')) box.querySelector('input').checked = true;
    $('custom').hidden = true;
    box.onchange = fillIos;
    return;
  }
  let brand = '';
  info.phones.forEach((p, i) => {
    if (p.brand !== brand) { brand = p.brand; box.append(el('h3', { textContent: brand })); }
    box.append(row(String(i), p.name, `${p.width} × ${p.height}`));
  });
  box.append(row('custom', 'Custom size', ''));
  box.querySelector('input').checked = true;
  box.onchange = () => { $('custom').hidden = document.querySelector('#phones input:checked').value !== 'custom'; suggest(); };
}
function suggest() {
  if (makingIos()) {
    if (autoName) $('c-name').value = phoneNow().name;
    return;
  }
  if (autoName && imageNow()) $('c-name').value = `${phoneNow().name.replace(/ \(open\)/, '')} Android ${imageNow().android}`;
}
$('c-name').oninput = () => { autoName = !$('c-name').value; };
/** The iOS versions this model runs, and what is still needed. */
function fillIos() {
  const fits = iphones.versions.filter((v) => v.types.includes(phoneNow().id));
  const keep = $('c-api').value;
  $('c-api').replaceChildren(...(fits.length ? fits.map((v) => el('option', { value: v.id, textContent: `iOS ${v.version}` })) : [el('option', { value: '', textContent: 'Newest iOS' })]));
  if (fits.some((v) => v.id === keep)) $('c-api').value = keep;
  $('c-plan').textContent = {
    noxcode: "iPhones run on Apple's own simulator, which is part of Xcode. It's free, but large. Open Xcode once after installing it, then come back here.",
    setup: `Open Xcode once and let it finish setting up, then come back here. Xcode said: ${iphones.why}`,
    slow: "Xcode's simulator isn't answering. Restart the Mac, open Xcode once, then try again.",
  }[iphones.state] || (fits.length ? 'Everything needed is already downloaded' : 'Downloads the newest iOS from Apple first. It is several GB.');
  $('c-xcode').hidden = iphones.state !== 'noxcode';
  $('c-go').disabled = iphones.state !== 'ready' || !iphones.types.length;
  suggest();
}
/** Switch the dialog between Android phones and iPhones. */
async function fillCreate() {
  const ios = makingIos();
  document.querySelectorAll('#create [data-android]').forEach((n) => { n.hidden = ios; });
  $('c-api-l').textContent = ios ? 'iOS version' : 'Android version';
  $('c-err').textContent = $('c-src').textContent = $('c-plan').textContent = '';
  $('c-xcode').hidden = true;
  $('c-go').disabled = true;
  if (ios) {
    $('c-api').replaceChildren(el('option', { value: '', textContent: 'Checking' }));
    document.getElementById('phones').replaceChildren();
    $('c-plan').textContent = 'Asking Xcode what it has. The first time can take a few minutes.';
    const got = await bench.iosInfo();
    if (!makingIos()) return;
    iphones = got;
    buildPhoneList();
    fillIos();
    return;
  }
  if (!document.querySelector('#phones input[value="0"]')) buildPhoneList();
  const got = await bench.catalog();
  if (makingIos()) return;
  cat = got;
  const keep = $('c-api').value;
  fillApis();
  if (cat.images.some((i) => i.api === keep)) { $('c-api').value = keep; fillKinds(); }
  $('c-src').textContent = cat.live ? '' : `Google's version list couldn't be reached, so this is the list from ${cat.asOf}.`;
}
$('c-os').onchange = () => { autoName = true; fillCreate().catch((e) => { $('c-err').textContent = e.message; }); };
$('c-xcode').onclick = () => bench.getXcode();
function fillApis() {
  const apis = [...new Set(cat.images.map((i) => i.api))].sort((a, b) => parseFloat(b) - parseFloat(a));
  $('c-api').replaceChildren(...apis.map((a) => {
    const i = cat.images.find((x) => x.api === a);
    const have = cat.images.some((x) => x.api === a && x.installed);
    return el('option', { value: a, textContent: `Android ${i.android} (API ${a.replace(/\.0$/, '')})${have ? ', downloaded' : ''}` });
  }));
  // The newest versions only come with 16 KB memory pages, which breaks some native libraries.
  $('c-api').value = apis.find((a) => cat.images.some((i) => i.api === a && !i.page16k));
  fillKinds();
}
function fillKinds() {
  const order = Object.keys(KINDS);
  const list = cat.images.filter((i) => i.api === $('c-api').value)
    .sort((a, b) => a.page16k - b.page16k || order.indexOf(a.kind) - order.indexOf(b.kind));
  $('c-kind').replaceChildren(...list.map((i) => el('option', { value: i.path, textContent: KINDS[i.kind][0] + (i.page16k ? ', 16 KB memory pages' : '') })));
  showPlan();
}
async function showPlan() {
  const img = imageNow();
  suggest();
  $('c-kind-hint').textContent = KINDS[img.kind][1] + (img.page16k ? ' Native libraries must be built for 16 KB pages.' : '');
  plan = null;
  $('c-go').disabled = true;
  try {
    const p = await bench.plan(img.path);
    if (makingIos() || imageNow() !== img) return;
    plan = p;
    $('c-go').disabled = false;
    $('c-plan').textContent = p.bytes ? `Downloads ${gb(p.bytes)} from Google first` : 'Everything needed is already downloaded';
  } catch (e) { $('c-err').textContent = e.message; }
}
$('c-api').onchange = () => (makingIos() ? fillIos() : fillKinds());
$('c-kind').onchange = showPlan;
async function openCreate() {
  $('c-err').textContent = '';
  autoName = true;
  $('create').showModal();
  try { await fillCreate(); } catch (e) { $('c-err').textContent = e.message; }
}
$('new').onclick = openCreate;
$('create-form').onsubmit = async (e) => {
  if (e.submitter?.value !== 'go') return;
  e.preventDefault();
  const p = phoneNow();
  if (makingIos()) {
    const version = $('c-api').value;
    return finishCreate(!version, () => bench.createIphone({ name: $('c-name').value, type: p.id, version }));
  }
  const need = plan;
  if (!need) return;
  const req = { name: $('c-name').value, phone: { width: p.width, height: p.height, density: p.density }, imagePath: $('c-kind').value, ram: +$('c-ram').value, storage: +$('c-disk').value, accepted: [] };
  for (const l of need.licenses) {
    $('lic-text').textContent = l.text;
    $('license').returnValue = '';
    $('license').showModal();
    $('lic-text').scrollTop = 0;
    await new Promise((r) => { $('license').onclose = r; });
    if ($('license').returnValue !== 'yes') { $('c-err').textContent = "The device can't be created without accepting the terms."; return; }
    req.accepted.push(l.id);
  }
  return finishCreate(need.bytes, () => bench.create(req));
};
async function finishCreate(downloads, make) {
  $('c-err').textContent = '';
  let created = false;
  $('c-go').disabled = true;
  if (downloads) { $('b-title').textContent = 'Getting ready'; $('b-info').textContent = ''; $('b-bar').removeAttribute('value'); $('busy').showModal(); }
  try {
    choose(await make());
    $('create').close();
    created = true;
    if (!makingIos()) { cat = await bench.catalog(); checkAccel(); }
  } catch (err) {
    if (makingIos()) await fillCreate().catch(() => {}); else showPlan();
    $('c-err').textContent = err.message;
  }
  pet.download = null;
  $('busy').close();
  await refresh();
  if (created) pet.show('assemble', 'Building your new phone! Watch the pegboard!', 7000);
}
bench.onProgress((p) => {
  pet.download = p.frac;
  $('b-title').textContent = `${p.stage} ${p.label}`;
  if (p.frac == null) { $('b-bar').removeAttribute('value'); $('b-info').textContent = 'This can take a few minutes.'; }
  else { $('b-bar').value = p.frac; $('b-info').textContent = !p.size ? `${Math.round(p.frac * 100)}%` : `${gb(p.frac * p.size)} of ${gb(p.size)}, file ${p.step} of ${p.steps}`; }
  $('b-cancel').disabled = p.frac == null && !!p.size;
  $('b-cancel').textContent = p.size ? 'Pause download' : 'Stop download';
});
$('b-cancel').onclick = () => bench.cancelInstall();
$('busy').oncancel = (e) => e.preventDefault();

/* ---- The cat ---- */
function tellCat() {
  pet.world = { building, booting: devices.find((d) => d.state === 'booting')?.id || null, running: devices.some((d) => d.state === 'ready'), selected };
}
/** The next useful thing to do, and the control that does it. */
function nextStep() {
  const d = current();
  if (!devices.length) return ['Click New device to get your first phone.', 'new'];
  if (building) return ['Building your app. Watch the log below.'];
  if (d.state === 'booting') return ['The phone is still starting. Hang on.'];
  if (!$('project').value) return ['Click Browse and pick your project folder.', 'browse'];
  if (d.state === 'off') return ["Press Build and run. I'll start the phone too.", 'run'];
  return ['Press Build and run to try your app. More has screenshots and dark mode.', 'run'];
}
function help(show = 'help') {
  if (pet.mode === 'nap') return;
  const [text, id] = nextStep();
  pet.show(show, text, 6500);
  document.querySelectorAll('.look').forEach((n) => n.classList.remove('look'));
  if (!id) return;
  $(id).classList.add('look');
  setTimeout(() => $(id).classList.remove('look'), 3700);
}
$('help').onclick = openChat;
pet.onPet = () => (pet.mode === 'nap' ? pet.show('pet') : help('pet'));
function setCat(m) { pet.mode = m; $('p-cat').value = m; }
$('p-cat').value = pet.mode;
$('p-cat').onchange = () => { setCat($('p-cat').value); pet.show('hello'); };
$('create').addEventListener('change', (e) => {
  pet.show(e.target.name === 'phone' ? 'phone' : ['c-ram', 'c-disk'].includes(e.target.id) ? 'chip' : ['c-api', 'c-kind'].includes(e.target.id) ? 'wrench' : 'write');
});
$('create').addEventListener('input', (e) => { if (e.target.matches('input:not([type=radio])')) pet.show('write'); });

/* ---- AI helper ---- */
let ai = { state: 'loading', models: [] };
let asking = 0; // id of the question being answered
let asked = 0;
let settingUp = false;
const chat = [];
const IDEAS = ['How do I run my app?', 'How do I connect Android Studio?', 'Why is my phone slow?'];

function bubble(text, kind = '') {
  const n = el('div', { className: kind, textContent: text });
  $('talk').append(n);
  $('talk').scrollTop = $('talk').scrollHeight;
  return n;
}
const docBox = (s) => { const n = bubble('', 'doc'); n.append(el('b', { textContent: s.title }), s.text); return n; };
const errorLines = () => logs.filter((l) => l.level === 'error').slice(-25).map((l) => l.text).join('\n');

function showAi() {
  const box = $('ai-setup');
  const [text, button] = [box.querySelector('p'), box.querySelector('button')];
  $('ai-pick').hidden = ai.state !== 'ready' || ai.models.length < 2;
  box.hidden = ai.state === 'ready' || ai.state === 'loading';
  $('ai-model').replaceChildren(...ai.models.map((m) => el('option', { value: m, textContent: m.replace(/:latest$/, '') })));
  if (ai.model) $('ai-model').value = ai.model;
  const size = `about ${ai.offer?.gb.toFixed(1)} GB`;
  if (!settingUp) {
    text.textContent = ai.state === 'missing'
      ? `For AI answers I need Ollama and its Llama model. Both are free, need no account and run on this computer. The download is ${size}. Until then I can look things up in the guide.`
      : `Ollama is ready but has no AI model yet. Llama is free, ${size} to download.`;
  }
  button.textContent = settingUp ? 'Pause' : ai.state === 'missing' ? 'Install Ollama and Llama' : 'Download Llama';
  button.hidden = ai.state === 'missing' && !ai.canInstall;
  $('ai-site').hidden = settingUp || ai.state !== 'missing';
  $('ai-send').textContent = asking ? 'Stop' : 'Ask';
  const ideas = asking || chat.length > 6 ? [] : [...(errorLines() ? ['Explain the last error'] : []), ...(chat.length ? [] : IDEAS)];
  $('chips').replaceChildren(...ideas.map((q) => el('button', { textContent: q, onclick: () => askAi(q) })));
}
async function checkAi() {
  try { ai = await bench.helpStatus(); } catch { ai = { state: 'missing', models: [], offer: ai.offer }; }
  showAi();
}
function openChat() {
  if (!$('talk').childElementCount) bubble('Hi! Ask me anything about Phonebench.');
  showAi();
  $('chat').showModal();
  $('ai-q').focus();
  checkAi();
}
async function askAi(question) {
  if (asking || !question) return;
  bubble(question, 'me');
  $('ai-q').value = '';
  const id = asking = ++asked;
  showAi();
  pet.show('think');
  const out = bubble('Thinking', 'wait');
  let text = '';
  onAnswer = (m) => {
    if (m.id !== id) return;
    if (!text) { out.className = ''; pet.show('answer'); }
    text += m.text;
    const box = $('talk');
    const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    out.textContent = text.replace(/\*\*|^#+ /gm, '').trimStart();
    if (stick) box.scrollTop = box.scrollHeight;
  };
  try {
    if (ai.state === 'loading') await checkAi();
    if (ai.state !== 'ready') {
      const [s] = await bench.helpGuide(question);
      out.remove();
      if (s) { bubble('Here is what the guide says:'); docBox(s); } else bubble("I couldn't find that in the guide. Try other words, or press Read the guide.");
      pet.show('done');
    } else {
      const d = current();
      const aboutError = /error|fail|broke|crash|wrong|log|why|install|explain/i.test(question);
      const finished = await bench.helpAsk({
        id, model: ai.model, question, history: chat,
        log: aboutError ? errorLines() : '',
        situation: `Phones on the bench: ${devices.length}. ${d ? `Selected phone: ${d.name}, which is ${{ off: 'off', booting: 'starting', ready: 'on' }[d.state]}. ` : ''}Project: ${$('project').selectedOptions[0]?.textContent || 'none chosen'}. Module: ${$('module').value || 'none'}. Variant: ${$('variant').value}. ${building ? 'A build is running now.' : ''}`,
      });
      if (!text) out.textContent = finished ? 'I have no answer for that one. Try asking another way.' : 'Stopped.';
      out.className = '';
      if (text) chat.push({ role: 'user', content: question }, { role: 'assistant', content: text });
      pet.show('done');
    }
  } catch (e) {
    out.className = 'bad';
    out.textContent = `The AI couldn't answer: ${e.message}`;
    const [s] = await bench.helpGuide(question).catch(() => []);
    if (s) docBox(s);
    pet.show('fail');
    checkAi();
  }
  asking = 0;
  showAi();
}
let onAnswer = () => {};
bench.onAi((m) => {
  if (!m.setup) { onAnswer(m); return; }
  const p = m.setup;
  const box = $('ai-setup');
  const bar = box.querySelector('progress');
  box.querySelector('p').textContent = `Step ${p.step} of 2. ${p.text}${p.total ? `: ${gb(p.done)} of ${gb(p.total)}` : '. This can take a few minutes.'}`;
  if (p.total) bar.value = p.done / p.total; else bar.removeAttribute('value');
  box.querySelector('button').disabled = !!p.busy; // an install can't be stopped halfway
});
$('ai-form').onsubmit = (e) => { e.preventDefault(); if (asking) bench.helpStop(); else askAi($('ai-q').value.trim()); };
$('ai-model').onchange = () => { ai.model = $('ai-model').value; bench.helpModel(ai.model); pet.show('chip'); };
$('ai-guide').onclick = async () => { const first = (await bench.helpGuide()).map(docBox)[0]; first.scrollIntoView(); pet.show('search'); };
$('ai-close').onclick = () => $('chat').close();
$('chat').addEventListener('close', () => { if (asking) bench.helpStop(); });
$('ai-site').onclick = () => bench.helpSite();
document.querySelector('#ai-setup button').onclick = async () => {
  if (settingUp) { bench.helpStop(); return; }
  settingUp = true;
  const box = $('ai-setup');
  box.querySelector('p').textContent = 'Getting ready.';
  box.querySelector('progress').removeAttribute('value');
  box.querySelector('progress').hidden = false;
  showAi();
  pet.show('crate');
  let done = false;
  try { done = await bench.helpSetup(); } catch (e) { bubble(`The AI setup stopped: ${e.message}`, 'bad'); pet.show('fail'); }
  settingUp = false;
  box.querySelector('progress').hidden = true;
  box.querySelector('button').disabled = false;
  await checkAi();
  if (done && ai.state === 'ready') { bubble('The AI is ready. Ask me anything!'); pet.show('win'); }
};

/* ---- Settings and startup ---- */
$('settings').onclick = () => { $('p-err').textContent = ''; showPrefs(); $('prefs').showModal(); };
function showPrefs() { $('p-sdk').textContent = info.root; $('p-java').textContent = info.java || 'Not found. Install Android Studio or choose a JDK 17+ folder.'; }
$('p-short').onclick = async (e) => {
  try { await bench.shortcut(); e.target.textContent = 'Shortcut added'; pet.show('chip'); } catch (err) { $('p-err').textContent = err.message; }
};
$('p-debug').onchange = async (e) => {
  try { await bench.setDebug(e.target.value === 'on'); info.debug = e.target.value === 'on'; pet.show('wrench'); } catch (err) { $('p-err').textContent = err.message; }
};
$('p-report').onclick = async (e) => {
  const b = e.target;
  b.disabled = true; b.textContent = 'Collecting, this can take a minute'; $('p-err').textContent = '';
  try { await bench.saveReport(); } catch (err) { $('p-err').textContent = err.message; }
  b.disabled = false; b.textContent = 'Save debug report';
};
$('prefs').onclick = async (e) => {
  const which = e.target.dataset.pick;
  if (!which) return;
  try {
    if (await bench.pickFolder(which)) { const n = await bench.init(); info.root = n.root; info.java = n.java; showPrefs(); pet.show('wrench'); refresh(); checkAccel(); }
  } catch (err) { $('p-err').textContent = err.message; }
};
async function checkAccel() {
  const problem = await bench.accel().catch(() => null);
  $('warn').hidden = !problem;
  if (problem) document.querySelector('#warn p').textContent = `Hardware acceleration is off, so devices will be very slow or won't start. ${problem}`;
}
$('warn-help').onclick = () => bench.help();

(async () => {
  info = await bench.init();
  selected = info.device || null;
  $('p-short').hidden = !info.shortcut;
  $('p-debug').value = info.debug ? 'on' : '';
  if (info.mac) document.querySelectorAll('[data-mac]').forEach((n) => { n.textContent = n.dataset.mac; });
  $('c-os-row').hidden = !info.ios;
  buildPhoneList();
  $('variant').value = info.last.variant || 'debug';
  fillProjects(info.last.dir);
  if (info.last.module && [...$('module').options].some((o) => o.value === info.last.module)) $('module').value = info.last.module;
  await document.fonts.ready;
  await refresh();
  help('hello');
  loop();
  checkAccel();
  cat = await bench.catalog().catch(() => null);
  render();
})();
