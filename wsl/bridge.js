'use strict';
// Windows side. Stands in for the SDK's bindSmartSpectraIpc(): the window keeps the camera, and the SDK runs in WSL.
const path = require('path');
const { spawn } = require('child_process');
const { ipcMain } = require('electron');
const { encode, decoder } = require('./framing');

const MAX_QUEUED_BYTES = 3 * 640 * 360 * 4; // about 3 frames: drop new ones rather than fall behind

const toWslPath = (p) => p.replace(/^([A-Za-z]):/, (_m, d) => `/mnt/${d.toLowerCase()}`).replace(/\\/g, '/');

function bindWslIpc(win, { distro = 'Ubuntu', sim = false } = {}) {
  const wc = win.webContents;
  const ports = new Map();
  const stats = { sent: 0, dropped: 0 };
  let nextConn = 1;
  let closing = false;
  let dead = null;

  const child = spawn('wsl.exe', ['-d', distro, '-e', 'bash', toWslPath(path.join(__dirname, 'start.sh')), ...(sim ? ['--sim', ...process.argv.filter((a) => a === '--sim-fail')] : [])],
    { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });

  const fail = (why) => {
    if (dead || closing) return;
    dead = `The Presage helper in WSL stopped: ${why}`;
    console.error(dead);
    for (const port of ports.values()) port.postMessage({ kind: 'error', code: 0, message: dead, retryable: false });
  };
  const send = (conn, message) => { if (!dead && !closing) for (const part of encode(conn, message)) child.stdin.write(part); };

  child.on('error', (e) => fail(e.message));
  child.on('exit', (code) => fail(`exit code ${code}`));
  child.stdin.on('error', (e) => fail(e.message));
  child.stderr.on('data', (d) => console.error(`[wsl] ${d.toString().trimEnd()}`));
  const feed = decoder((conn, message) => {
    if (message.kind === '_ready') console.log(`[wsl] ready, Node ${message.node}${message.sim ? ', SIMULATED signals' : ''}`);
    else ports.get(conn)?.postMessage(message);
  });
  child.stdout.on('data', (d) => { try { feed(d); } catch (e) { fail(e.message); child.kill(); } });

  const onAttach = (event) => {
    if (event.sender !== wc || !event.ports[0]) return;
    const port = event.ports[0];
    const conn = nextConn++;
    ports.set(conn, port);
    send(conn, { kind: '_open' });
    port.on('message', ({ data }) => {
      if (!data || typeof data.kind !== 'string' || data.kind.startsWith('_')) return;
      if (dead) {
        if (data.replyId) port.postMessage({ kind: 'ack', replyId: data.replyId, ok: false, error: { code: 0, message: dead, retryable: false } });
        return;
      }
      if (data.kind === 'frame') {
        if (child.stdin.writableLength > MAX_QUEUED_BYTES) { stats.dropped++; return; }
        stats.sent++;
      }
      send(conn, data);
    });
    port.on('close', () => {
      send(conn, { kind: '_close' });
      ports.delete(conn);
      console.log(`[wsl] connection closed, frames sent ${stats.sent}, dropped ${stats.dropped}`);
    });
    port.start();
  };
  ipcMain.on('smartspectra:attach', onAttach);

  win.once('closed', () => {
    ipcMain.removeListener('smartspectra:attach', onAttach);
    closing = true;
    child.stdin.end(); // the worker releases its session when stdin ends
  });
}

module.exports = { bindWslIpc, toWslPath };
