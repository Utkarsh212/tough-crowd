'use strict';
// Main-process side: starts and stops the phone server for one window and relays the offer and answer.
const { ipcMain } = require('electron');
const { startPhoneServer } = require('./server');

function bindPhoneIpc(win) {
  const wc = win.webContents;
  const waiting = new Map();
  let server = null;
  let nextId = 1;

  const stop = () => {
    if (server) server.close();
    server = null;
    for (const w of waiting.values()) w.reject(new Error('stopped'));
    waiting.clear();
  };
  const own = (fn) => (event, ...args) => {
    if (event.sender !== wc) throw new Error('wrong window');
    return fn(...args);
  };

  ipcMain.handle('phone:start', own(async () => {
    stop();
    server = await startPhoneServer({
      onOffer: (sdp) => new Promise((resolve, reject) => {
        const id = nextId++;
        waiting.set(id, { resolve, reject });
        wc.send('phone:offer', { id, sdp });
      }),
    });
    const qr = await require('qrcode').toDataURL(server.url, { margin: 2, width: 260 });
    return { url: server.url, qr };
  }));
  ipcMain.handle('phone:stop', own(stop));
  ipcMain.on('phone:answer', (event, { id, sdp } = {}) => {
    const w = event.sender === wc && waiting.get(id);
    if (!w) return;
    waiting.delete(id);
    if (typeof sdp === 'string') w.resolve(sdp);
    else w.reject(new Error('refused'));
  });
  win.once('closed', () => {
    stop();
    ipcMain.removeHandler('phone:start');
    ipcMain.removeHandler('phone:stop');
  });
}

module.exports = { bindPhoneIpc };
