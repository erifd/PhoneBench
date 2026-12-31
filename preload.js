'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const calls = ['init', 'catalog', 'devices', 'plan', 'create', 'cancelInstall', 'iosInfo', 'getXcode', 'connectXcode', 'editApp', 'createIphone', 'accel', 'start', 'stop', 'remove', 'action', 'screen', 'pickProject', 'runApp', 'cancelBuild', 'pickFolder', 'select', 'connectStudio', 'shortcut', 'setDebug', 'saveReport', 'studioState', 'showPlugin', 'help', 'helpStatus', 'helpModel', 'helpGuide', 'helpAsk', 'helpStop', 'helpSetup', 'helpSite'];
const api = {};
for (const c of calls) {
  api[c] = async (arg) => {
    const r = await ipcRenderer.invoke(c, arg);
    if (r.error) throw new Error(r.error);
    return r.value;
  };
}
api.onLog = (f) => { ipcRenderer.on('log', (_, d) => f(d)); };
api.onStudio = (f) => { ipcRenderer.on('studio', () => f()); };
api.onSelected = (f) => { ipcRenderer.on('selected', (_, id) => f(id)); };
api.onProjects = (f) => { ipcRenderer.on('projects', () => f()); };
api.onAi = (f) => { ipcRenderer.on('ai', (_, d) => f(d)); };
api.onProgress = (f) => { ipcRenderer.on('progress', (_, d) => f(d)); };
contextBridge.exposeInMainWorld('bench', api);
