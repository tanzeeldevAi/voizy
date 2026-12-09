'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const IN = ['island:listen', 'island:stop', 'island:cancel', 'island:writing', 'island:done', 'island:error', 'island:mode', 'island:progress'];
const OUT = ['island:segment', 'island:interim', 'island:cancel', 'island:stop', 'island:idle', 'island:hover', 'island:mode', 'island:dashboard', 'island:mic-error', 'island:diag'];

contextBridge.exposeInMainWorld('voizy', {
  on(channel, fn) { if (IN.includes(channel)) ipcRenderer.on(channel, (_e, p) => fn(p)); },
  send(channel, payload) { if (OUT.includes(channel)) ipcRenderer.send(channel, payload); },
});
