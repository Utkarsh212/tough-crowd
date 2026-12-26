'use strict';
// Runs inside WSL. Loads the SDK's own Electron main-process code, unmodified, and gives it a stand-in for
// the few parts of Electron it uses. Each window connection becomes a port-like object.
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { EventEmitter } = require('events');
const { encode, decoder } = require('./framing');

const SIM = process.argv.includes('--sim');
const ipcMain = new EventEmitter();
const app = {
  getPath: () => process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'),
  getName: () => 'tough-crowd',
};

const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') return { ipcMain, app };
  if (SIM && request === '../smartspectra') return require('./sim-sdk');
  if (SIM && request === '../ffi') return { preconfigure() {} };
  return load.call(this, request, ...rest);
};

const out = fs.createWriteStream(null, { fd: 3 });
const send = (conn, message) => { for (const part of encode(conn, message)) out.write(part); };

const { bindSmartSpectraIpc } = require('@smartspectra/node-sdk/main');
const webContents = {};
bindSmartSpectraIpc({ webContents, once() {} }, {
  logger: (level, msg) => console.error(`[sdk ${level}] ${msg}`),
});

const ports = new Map();
function openPort(conn) {
  const port = new EventEmitter();
  port.postMessage = (message) => send(conn, message);
  port.start = () => {};
  port.close = () => { ports.delete(conn); };
  ports.set(conn, port);
  ipcMain.emit('smartspectra:attach', { sender: webContents, ports: [port] }, null);
}

process.stdin.on('data', decoder((conn, message) => {
  if (message.kind === '_open') return openPort(conn);
  const port = ports.get(conn);
  if (!port) return;
  if (message.kind === '_close') {
    port.emit('close');
    ports.delete(conn);
  } else {
    port.emit('message', { data: message });
  }
}));

// Windows side is gone: release every session, then leave.
process.stdin.on('end', () => {
  for (const port of ports.values()) port.emit('close');
  setTimeout(() => process.exit(0), 1500);
});

send(0, { kind: '_ready', sim: SIM, node: process.version });
