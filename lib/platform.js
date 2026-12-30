'use strict';
// Everything that depends on which computer Phonebench runs on.
const os = require('os');

const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';
// An Intel copy of the app can run on an Apple silicon Mac, but the phones must still be ARM ones.
const isArm = process.arch === 'arm64' || (isMac && /^Apple/.test(os.cpus()[0]?.model || ''));

/** Names as Google's download index spells them. `abi` is the kind of phone that runs at full speed here. */
const host = {
  os: isWin ? 'windows' : isMac ? 'macosx' : 'linux',
  arch: isArm && !isWin ? 'aarch64' : 'x64',
  abi: isArm && !isWin ? 'arm64-v8a' : 'x86_64',
};

module.exports = { isWin, isMac, isArm, host };
