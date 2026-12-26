'use strict';
// Lets a phone on the same Wi-Fi act as the camera. This HTTPS server only serves the phone page and passes the
// WebRTC offer and answer between phone and window. The video itself goes directly from phone to computer.
const crypto = require('crypto');
const dgram = require('dgram');
const fs = require('fs');
const https = require('https');
const path = require('path');

const PORT = 8443; // falls back to any free port
const MAX_SDP_BYTES = 200 * 1024;
const ANSWER_TIMEOUT_MS = 15000;

// The address this computer uses to reach its network. connect() on UDP picks the route and sends nothing.
function lanAddress() {
  return new Promise((resolve, reject) => {
    const s = dgram.createSocket('udp4');
    s.once('error', (e) => { s.close(); reject(new Error(`No network connection found (${e.code || e.message}).`)); });
    s.connect(53, '192.0.2.1', () => {
      const { address } = s.address();
      s.close();
      resolve(address);
    });
  });
}

// iPhones allow the camera only on https pages, so each start makes a short-lived certificate. It stays in memory.
async function makeCertificate(host) {
  const now = Date.now();
  const pems = await require('selfsigned').generate([{ name: 'commonName', value: 'Tough Crowd phone camera' }], {
    keySize: 2048,
    algorithm: 'sha256',
    notBeforeDate: new Date(now - 86400000),
    notAfterDate: new Date(now + 2 * 86400000),
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      { name: 'subjectAltName', altNames: [{ type: 7, ip: host }] },
    ],
  });
  return { key: pems.private, cert: pems.cert };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    req.on('data', (d) => {
      size += d.length;
      if (size > MAX_SDP_BYTES) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); } else parts.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(parts).toString()));
    req.on('error', reject);
  });
}

// onOffer(sdp) must resolve with the window's answer SDP.
async function startPhoneServer({ onOffer, host, port = PORT }) {
  const address = host || await lanAddress();
  const token = crypto.randomBytes(16).toString('base64url'); // only someone who sees the link can connect
  const page = fs.readFileSync(path.join(__dirname, 'phone.html'));
  const headers = {
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; media-src blob:; frame-ancestors 'none'",
  };
  const reply = (res, status, type, body) => { res.writeHead(status, { ...headers, 'Content-Type': type }); res.end(body); };

  const server = https.createServer(await makeCertificate(address), async (req, res) => {
    try {
      const url = req.url.split('?')[0];
      if (req.method === 'GET' && url === `/${token}/`) return reply(res, 200, 'text/html; charset=utf-8', page);
      if (req.method === 'POST' && url === `/${token}/offer`) {
        const sdp = await readBody(req);
        if (!sdp.startsWith('v=0')) return reply(res, 400, 'text/plain', 'bad offer');
        let timer;
        const answer = await Promise.race([
          onOffer(sdp),
          new Promise((_r, reject) => { timer = setTimeout(() => reject(new Error('no answer')), ANSWER_TIMEOUT_MS); }),
        ]).finally(() => clearTimeout(timer));
        return reply(res, 200, 'application/sdp', answer);
      }
      return reply(res, 404, 'text/plain', 'not found');
    } catch (e) {
      if (!res.headersSent && !res.destroyed) reply(res, e.status || 503, 'text/plain', 'The computer did not accept the connection.');
    }
  });

  const listen = (p) => new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(p, address, () => { server.removeListener('error', reject); resolve(); });
  });
  try { await listen(port); } catch (e) { if (e.code !== 'EADDRINUSE') throw e; await listen(0); }

  return {
    url: `https://${address}:${server.address().port}/${token}/`,
    close: () => { server.close(); server.closeAllConnections(); },
  };
}

module.exports = { startPhoneServer, lanAddress };
