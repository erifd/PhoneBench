'use strict';
const bundled = require('../data/catalog.json');

const BASE = 'https://dl.google.com/android/repository/';
const IMAGE_RE = /^system-images;android-(\d+(?:\.\d+)?);(default|google_apis|google_apis_playstore)(_ps16k)?;x86_64$/;

const pick = (xml, re) => (xml.match(re) || [])[1];

function revision(xml) {
  return ['major', 'minor', 'micro']
    .map((k) => pick(xml, new RegExp(`<${k}>(\\d+)</${k}>`))).filter((v) => v !== undefined).join('.');
}

/** Read the packages in one of Google's SDK repository manifests (Windows x64, stable channel). */
function parseManifest(xml, base) {
  const stable = pick(xml, /<channel\s+id="([^"]+)"\s*>\s*stable\s*</) || 'channel-0';
  const list = [];
  for (const [, attrs, body] of xml.matchAll(/<remotePackage\s([^>]*)>([\s\S]*?)<\/remotePackage>/g)) {
    if (pick(body, /<channelRef\s+ref="([^"]+)"/) !== stable) continue;
    const archive = [...body.matchAll(/<archive>([\s\S]*?)<\/archive>/g)].map((m) => m[1]).find((a) => {
      const os = pick(a, /<host-os>([^<]+)</);
      const arch = pick(a, /<host-arch>([^<]+)</);
      return (!os || os === 'windows') && (!arch || arch === 'x64');
    });
    const complete = archive && pick(archive, /<complete>([\s\S]*?)<\/complete>/);
    if (!complete) continue;
    const dep = pick(body, /<dependency\s+path="emulator"\s*>([\s\S]*?)<\/dependency>/);
    list.push({
      path: pick(attrs, /path="([^"]+)"/),
      revision: revision(pick(body, /<revision>([\s\S]*?)<\/revision>/) || ''),
      license: pick(body, /<uses-license\s+ref="([^"]+)"/),
      minEmulator: dep ? revision(dep) : '',
      url: new URL(pick(complete, /<url>([^<]+)</).trim(), base).href,
      size: Number(pick(complete, /<size>(\d+)</)),
      sha1: pick(complete, /<checksum[^>]*>\s*([0-9a-fA-F]{40})\s*</)?.toLowerCase(),
    });
  }
  return list.filter((p) => p.path && p.sha1 && p.size && bundled.licenses[p.license]
    && p.url.startsWith(BASE));
}

/** Describe a system image in the terms the UI uses. */
function describe(pkg) {
  const m = pkg.path.match(IMAGE_RE);
  if (!m || Number(m[1]) < 24) return null;
  const api = m[1];
  const major = parseInt(api, 10);
  return {
    ...pkg, api, kind: m[2], tag: m[2] + (m[3] || ''), page16k: !!m[3],
    android: bundled.names[major] || String(major - 20),
  };
}

async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  return r.text();
}

/** Google's live index, or the copy shipped with the app when it can't be read. */
async function loadCatalog() {
  try {
    const dirs = ['android', 'google_apis', 'google_apis_playstore'];
    const [tools, ...imgs] = await Promise.all([
      get(`${BASE}repository2-3.xml`).then((x) => parseManifest(x, BASE)),
      ...dirs.map((d) => {
        const base = `${BASE}sys-img/${d}/`;
        return get(`${base}sys-img2-3.xml`).then((x) => parseManifest(x, base));
      }),
    ]);
    const tool = (n) => {
      const t = tools.find((p) => p.path === n);
      if (!t) throw new Error(`${n} missing from index`);
      return { ...t, version: t.revision };
    };
    const images = imgs.flat().map(describe).filter(Boolean);
    if (images.length < 5) throw new Error('index looks incomplete');
    return { live: true, tools: { emulator: tool('emulator'), 'platform-tools': tool('platform-tools') }, images };
  } catch (e) {
    return { live: false, reason: e.message, asOf: bundled.asOf, tools: bundled.tools, images: bundled.images.map(describe).filter(Boolean) };
  }
}

module.exports = { loadCatalog, parseManifest, describe, licenses: bundled.licenses };
