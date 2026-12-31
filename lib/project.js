'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run, isWin } = require('./util');
const { isMac, host } = require('./platform');
const sdk = require('./sdk');

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

function isAppModule(dir) {
  const g = strip(read(path.join(dir, 'build.gradle.kts')) || read(path.join(dir, 'build.gradle')));
  return g.split('\n').some((l) => /com\.android\.application\b|plugins\.[\w.]*android[\w.]*application\b/i.test(l) && !/apply\s*(\(\s*)?false/.test(l))
    || (/applicationId\b/.test(g) && /\bandroid\s*\{/.test(g));
}

/** Check a folder is a Gradle Android project and list its app modules. */
function inspect(dir) {
  const settings = strip(read(path.join(dir, 'settings.gradle.kts')) || read(path.join(dir, 'settings.gradle')));
  if (!settings && !isAppModule(dir)) {
    throw new Error('No settings.gradle found. Choose the top folder of the project, the one you open in Android Studio.');
  }
  if (!fs.existsSync(path.join(dir, isWin ? 'gradlew.bat' : 'gradlew'))) {
    throw new Error(`This project has no Gradle wrapper (${isWin ? 'gradlew.bat' : 'gradlew'}). Open it once in Android Studio to create it.`);
  }
  const mods = new Set();
  for (const [call] of settings.matchAll(/\binclude\b\s*\(?[^)\n]*(?:,\s*\n[^)\n]*)*/g)) {
    for (const [, m] of call.matchAll(/["']:?([\w:.-]+)["']/g)) mods.add(m);
  }
  const app = [...mods].filter((m) => isAppModule(path.join(dir, ...m.split(':'))));
  if (isAppModule(dir)) app.unshift('');
  if (!app.length) throw new Error('No Android app module found in this project.');
  return { dir, name: path.basename(dir), modules: app };
}

/** The SDK folder Android Studio wrote into the project, if it exists. */
function sdkDir(dir) {
  const v = read(path.join(dir, 'local.properties')).match(/^\s*sdk\.dir\s*[=:]\s*(.+?)\s*$/m)?.[1].replace(/\\(.)/g, '$1');
  return v && fs.existsSync(v) ? v : null;
}

/** The JAVA_HOME for a folder someone picked, or null. Mac JDKs keep it in Contents/Home. */
function javaHome(dir) {
  if (!dir) return null;
  return [dir, path.join(dir, 'Contents', 'Home'), path.join(dir, 'Contents', 'jbr', 'Contents', 'Home')]
    .find((d) => fs.existsSync(path.join(d, 'bin', isWin ? 'java.exe' : 'java'))) || null;
}
const inside = (dir) => { try { return fs.readdirSync(dir).sort().reverse().map((d) => path.join(dir, d)); } catch { return []; } };

/** A JDK's version, like 17, or null when it doesn't say. */
function javaVersion(home) {
  try {
    const [, a, b] = fs.readFileSync(path.join(home, 'release'), 'utf8').match(/^JAVA_VERSION="(\d+)(?:\.(\d+))?/m);
    return Number(a) === 1 ? Number(b) : Number(a);
  } catch { return null; }
}

/** Gradle needs a JDK. Prefer the chosen one, then Android Studio's own. */
function findJava(saved) {
  const home = os.homedir();
  const studio = isMac
    ? ['/Applications', path.join(home, 'Applications')].flatMap((d) => inside(d).reverse()).filter((d) => /Android Studio[^/]*\.app$/.test(d))
    : [path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Android', 'Android Studio', 'jbr')];
  const others = isMac ? [...inside(path.join(home, 'Library', 'Java', 'JavaVirtualMachines')), ...inside('/Library/Java/JavaVirtualMachines')] : [];
  for (const d of [saved, ...studio, process.env.JAVA_HOME, ...inside(path.join(home, '.jdks')), ...others]) {
    const found = javaHome(d);
    // Android builds need 17. One that somebody picked is their choice.
    if (found && (d === saved || (javaVersion(found) ?? 17) >= 17)) return found;
  }
  return null;
}

/** Mac apps opened from the Finder don't get the PATH from the terminal, so builds that call node or cmake would fail. */
function toolPath() {
  if (!isMac) return {};
  const have = (process.env.PATH || '').split(':');
  return { PATH: [...have, ...['/opt/homebrew/bin', '/usr/local/bin'].filter((d) => !have.includes(d))].filter(Boolean).join(':') };
}

function apkFor(moduleDir, variant) {
  const found = [];
  const walk = (d) => {
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.name === 'output-metadata.json') {
        try { found.push({ dir: d, meta: JSON.parse(read(f)) }); } catch { /* skip */ }
      }
    }
  };
  walk(path.join(moduleDir, 'build', 'outputs', 'apk'));
  const hit = found.find((x) => x.meta.variantName?.toLowerCase() === variant.toLowerCase());
  if (!hit) throw new Error('The build finished but no APK turned up in build/outputs/apk.');
  const els = hit.meta.elements || [];
  const abi = (e) => (e.filters || []).find((f) => f.filterType === 'ABI')?.value;
  const el = els.find((e) => abi(e) === host.abi) || els.find((e) => !abi(e)) || els[0];
  return { apk: path.join(hit.dir, el.outputFile), appId: hit.meta.applicationId };
}

let child = null;
let cancelled = false;

async function build(root, { dir, module, variant }, javaHome, log) {
  if (child) throw new Error('A build is already running.');
  const info = inspect(dir);
  if (!info.modules.includes(module)) throw new Error('Unknown module.');
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(variant)) throw new Error('Build variant should look like "debug" or "freeDebug".');
  const java = findJava(javaHome);
  if (!java) throw new Error('No Java found. Install Android Studio, or pick a JDK 17+ folder in Settings.');
  const task = `${module ? `:${module}` : ''}:assemble${variant[0].toUpperCase()}${variant.slice(1)}`;
  log(`gradlew ${task}`, 'cmd');
  const opts = {
    cwd: dir, timeout: 0, env: { ...sdk.env(root), ...toolPath(), JAVA_HOME: java }, detached: !isWin,
    onSpawn: (c) => { child = c; },
    onLine: (l) => l.trim() && log(l, /^(e: |FAILURE|ERROR|\* What went wrong|BUILD FAILED)|error:/.test(l) ? 'error' : /^w: |warning:/.test(l) ? 'warn' : ''),
  };
  cancelled = false;
  let r;
  try {
    // module and variant are checked against strict patterns above, so nothing here needs escaping.
    r = isWin
      ? await run(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `".\\gradlew.bat ${task} --console=plain"`], { ...opts, windowsVerbatimArguments: true })
      : await run('sh', ['./gradlew', task, '--console=plain'], opts);
  } finally { child = null; }
  if (cancelled) throw new Error('Build cancelled.');
  if (r.code !== 0) throw new Error('Build failed. The log below has the reason.');
  return apkFor(path.join(dir, ...module.split(':')), variant);
}

function cancel() {
  if (!child) return;
  cancelled = true;
  if (isWin) run('taskkill', ['/pid', String(child.pid), '/t', '/f']);
  else process.kill(-child.pid);
}

module.exports = { javaHome, javaVersion, inspect, sdkDir, build, cancel, findJava, apkFor };
