'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const CALLS = ['dash:summary', 'dash:settings', 'dash:save', 'dash:check-key', 'dash:check-gemini', 'dash:history-clear',
  'dash:copy', 'dash:permissions', 'dash:open-privacy', 'dash:try'];
const EVENTS = ['stats:changed', 'settings:changed'];

contextBridge.exposeInMainWorld('voizy', {
  call(channel, arg) { return CALLS.includes(channel) ? ipcRenderer.invoke(channel, arg) : Promise.reject(new Error('blocked')); },
  on(channel, fn) { if (EVENTS.includes(channel)) ipcRenderer.on(channel, () => fn()); },
});
