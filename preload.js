'use strict';
require('@smartspectra/node-sdk/preload');
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('toughCrowd', {
  simulated: process.argv.includes('--simulated'),
  prepareSignals: () => ipcRenderer.invoke('app:prepare-signals'),
  getLine: (id) => ipcRenderer.invoke('app:voice-line', id),
  getApiKey: () => ipcRenderer.invoke('app:get-api-key'),
  saveSignalLog: (report) => ipcRenderer.invoke('app:save-signal-log', report),
  phone: {
    start: () => ipcRenderer.invoke('phone:start'),
    stop: () => ipcRenderer.invoke('phone:stop'),
    answer: (message) => ipcRenderer.send('phone:answer', message),
    onOffer: (callback) => ipcRenderer.on('phone:offer', (_event, offer) => callback(offer)),
  },
});
