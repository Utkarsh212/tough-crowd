'use strict';
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain, session } = require('electron');

// --smoke: hidden window with Chromium's fake camera, so the real webcam stays off.
const SMOKE = process.argv.includes('--smoke');
// --wsl: run the SDK inside WSL, for Windows PCs where Smart App Control blocks its unsigned DLLs.
// --sim: simulated signals through the same path. Never contacts Presage, so it costs no credits.
const SIM = process.argv.includes('--sim');
const WSL = SIM || process.argv.includes('--wsl');
// --signal-test: the measuring tool instead of the game.
const SIGNAL_TEST = SMOKE || process.argv.includes('--signal-test');
// Phone camera: put this computer's real local address in the connection details, not a random .local name.
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns');
if (SMOKE) app.commandLine.appendSwitch('use-fake-device-for-media-stream');

// The key lives in .env, which git ignores. It is never bundled into the page.
function readApiKey() {
  if (process.env.PRESAGE_API_KEY) return process.env.PRESAGE_API_KEY.trim();
  try {
    const text = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
    const m = text.match(/^\s*PRESAGE_API_KEY\s*=\s*"?([^"\r\n]*)"?\s*$/m);
    return m ? m[1].trim() : '';
  } catch {
    return '';
  }
}

ipcMain.handle('app:get-api-key', () => (SIM ? 'simulated' : readApiKey()));
// Gus's recorded lines. Null if there is no recording.
ipcMain.handle('app:voice-line', async (_event, id) => {
  if (!/^[0-9a-f]{8}$/.test(id)) return null;
  const bytes = await fs.promises.readFile(path.join(__dirname, 'voice', 'lines', `${id}.mp3`)).catch(() => null);
  return bytes && bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
});
ipcMain.handle('app:save-signal-log', (_event, report) => {
  const dir = path.join(__dirname, 'signal-logs');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${SIM ? 'simulated' : 'signal'}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  if (SMOKE) {
    console.log(`saved ${file}`);
    setTimeout(() => app.quit(), 500);
  }
  return file;
});

// Loaded only when a camera show starts: requiring the SDK on Windows loads its native files, which some PCs block.
let bound = false;
function bindSignals(win) {
  if (bound) return;
  if (WSL) require('./wsl/bridge').bindWslIpc(win, { sim: SIM });
  else require('@smartspectra/node-sdk/main').bindSmartSpectraIpc(win);
  bound = true;
}

app.whenReady().then(() => {
  // Camera only, and only for our own local page. Never the microphone.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = (details && details.requestingUrl) || (wc && wc.getURL()) || '';
    const types = (details && details.mediaTypes) || [];
    callback(permission === 'media' && types.length === 1 && types[0] === 'video' && url.startsWith('file://'));
  });

  const win = new BrowserWindow({
    width: SIGNAL_TEST ? 1100 : 1280,
    height: SIGNAL_TEST ? 780 : 760,
    minWidth: 900,
    minHeight: 600,
    autoHideMenuBar: true,
    show: !SMOKE,
    backgroundColor: '#17131f',
    webPreferences: {
      preload: path.join(__dirname, 'dist', 'preload.js'),
      additionalArguments: SIM ? ['--simulated'] : [],
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false, // keep phone frames flowing if the window is covered
    },
  });
  require('./phone/ipc').bindPhoneIpc(win);
  // WSL may need ten seconds to wake up, so start it now. This does not contact Presage.
  if (SIGNAL_TEST || WSL) bindSignals(win);
  ipcMain.handle('app:prepare-signals', (event) => {
    if (event.sender !== win.webContents) throw new Error('wrong window');
    const apiKey = SIM ? 'simulated' : readApiKey();
    if (!apiKey) return { error: 'No API key found. Copy .env.example to .env, paste your key after PRESAGE_API_KEY=, then restart.' };
    try {
      bindSignals(win);
      return { apiKey };
    } catch (e) {
      console.error(e);
      return { error: `Presage's software could not start on this computer (${e.message.split('\n')[0]}). On Windows, see "Smart App Control" in the README.` };
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  if (SMOKE || !SIGNAL_TEST) win.webContents.on('console-message', (e) => console.log('[page]', e.message));
  if (SIM && SIGNAL_TEST) {
    win.webContents.on('did-finish-load', () => win.webContents.executeJavaScript(
      "document.querySelector('h1').textContent = 'PRACTICE MODE: made-up scores, no Presage credits used'"));
  }
  win.loadFile(path.join(__dirname, SIGNAL_TEST ? 'signal-test' : 'game', 'index.html'), SMOKE ? { hash: 'autostart' } : {});
});

app.on('window-all-closed', () => app.quit());
