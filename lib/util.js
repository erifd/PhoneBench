'use strict';
const { spawn } = require('child_process');
const fs = require('fs');

const { isWin } = require('./platform');
const debug = require('./debug');

/** Run a program to completion. Never throws; returns {code, out}. With binary, `out` is only what it printed, and errors are in `err`. */
function run(cmd, args, opts = {}) {
  const { timeout = 20000, onLine, onSpawn, binary, ...rest } = opts;
  const note = debug.program(cmd, args);
  return new Promise((done) => {
    const resolve = (r) => { note(r); done(r); };
    let child;
    try {
      child = spawn(cmd, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], ...rest });
    } catch (e) {
      return resolve({ code: -1, out: e.message });
    }
    onSpawn?.(child);
    const chunks = [];
    const err = [];
    let tail = '';
    let timedOut = false;
    const feed = (b) => {
      if (!onLine) return;
      const lines = (tail + b.toString()).split(/\r?\n/);
      tail = lines.pop();
      lines.forEach(onLine);
    };
    child.stdout.on('data', (b) => { chunks.push(b); feed(b); });
    child.stderr.on('data', (b) => { err.push(b); feed(b); });
    const t = timeout && setTimeout(() => { timedOut = true; child.kill(); }, timeout);
    child.on('error', (e) => { clearTimeout(t); resolve({ code: -1, out: e.message }); });
    child.on('close', (code, signal) => {
      clearTimeout(t);
      if (tail && onLine) onLine(tail);
      if (binary) return resolve({ code, signal, out: Buffer.concat(chunks), err: Buffer.concat(err).toString(), timedOut });
      const out = Buffer.concat([...chunks, ...err]).toString();
      resolve({ code: timedOut ? -1 : code, signal, timedOut, out: timedOut ? `${out}\nTimed out` : out });
    });
  });
}

/** Compare dotted versions: negative when a < b. */
function cmpVersion(a, b) {
  const x = String(a).split('.').map(Number);
  const y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d;
  }
  return 0;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Antivirus on Windows often holds new files for a moment, so retry renames. */
async function renameRetry(from, to) {
  for (let i = 0; ; i++) {
    try { return await fs.promises.rename(from, to); } catch (e) {
      if (i >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      await sleep(500);
    }
  }
}

module.exports = { run, cmpVersion, sleep, renameRetry, isWin };
