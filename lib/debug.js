'use strict';
// Debug logs: while they are on, everything Phonebench does is written to a file. Off, this does nothing.
const fs = require('fs');
const os = require('os');
const path = require('path');

const LIMIT = 20 * 2 ** 20; // then a new file starts, and one old one is kept
const LONG = 6000;
let file = null;
const last = new Map(); // program and its arguments -> what it answered last time

/** Take out what others shouldn't see when the log is shared: the home folder's name, tokens and device ids. */
function clean(text) {
  let t = String(text);
  const home = os.homedir();
  for (const h of new Set([home, home.replace(/\\/g, '/'), home.replace(/\\/g, '\\\\')])) if (h.length > 3) t = t.split(h).join('~');
  return t
    .replace(/("?(?:x-phonebench-)?token"?\s*[:=]\s*"?)[\w-]{8,}/gi, '$1(hidden)')
    .replace(/^.*"(?:crashReporterKey|bootSessionUUID|sleepWakeUUID|incident_id|incident)".*\n?/gm, '');
}

// Written twice a second, because an app's own log can be thousands of lines long.
let waiting = [];
let timer = null;
function write(text) {
  if (!file) return;
  waiting.push(`${new Date().toISOString()} ${text}\n`);
  timer ??= setTimeout(flush, 500);
}
function flush() {
  clearTimeout(timer);
  timer = null;
  if (!file || !waiting.length) return;
  const text = clean(waiting.join(''));
  waiting = [];
  try {
    if ((fs.statSync(file, { throwIfNoEntry: false })?.size || 0) > LIMIT) fs.renameSync(file, `${file}.old`);
    fs.appendFileSync(file, text);
  } catch { /* a full disk must not stop the app */ }
}

/** Turn debug logs on, with the file to write to, or off with null. */
function set(to) {
  if (file && !to) write('Debug logs off');
  flush();
  file = to;
  last.clear();
  if (file) write('Debug logs on');
}

const shorten = (t) => (t.length > LONG ? `${t.slice(0, LONG / 3)}\n... ${t.length - LONG} characters left out ...\n${t.slice(-LONG * 2 / 3)}` : t);
function readable(out) {
  if (!Buffer.isBuffer(out)) return out;
  return out.subarray(0, 500).includes(0) || (out[0] ?? 0) > 126 ? '(a picture or other data)' : out.toString();
}

/** Note a program that starts. Call the result with its answer when it ends. */
function program(cmd, args) {
  if (!file) return () => {};
  const line = [cmd, ...args].map((a) => (/[\s"]/.test(a) || a === '' ? JSON.stringify(a) : a)).join(' ');
  const began = Date.now();
  const slow = setTimeout(() => write(`RUNNING for 10 s: ${line}`), 10000);
  slow.unref?.();
  return ({ code, signal, out, err, timedOut }) => {
    clearTimeout(slow);
    const said = [readable(out || ''), err].filter(Boolean).join('\n').trim();
    // Phones are checked every couple of seconds. Only write that down when the answer changes.
    const answer = `${code} ${signal || ''} ${said}`;
    if (last.get(line) === answer) return;
    last.set(line, answer);
    if (last.size > 500) last.delete(last.keys().next().value);
    write(`RAN ${line}\n  ${timedOut ? 'timed out' : signal ? `stopped by ${signal}` : `code ${code}`} after ${Date.now() - began} ms${said ? `\n${shorten(said).replace(/^/gm, '  | ')}` : ''}`);
  };
}

module.exports = { set, write, flush, program, clean, isOn: () => !!file, path: () => file };
