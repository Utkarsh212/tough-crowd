'use strict';
// Messages between Windows and WSL travel over the child process's stdin/stdout, so no network port is opened.
// Layout: [u32 JSON length][u32 binary length][JSON][binary]. `buffer` is the one binary field.

const MAX_BYTES = 64 * 1024 * 1024;

function encode(conn, message) {
  const { buffer, ...rest } = message;
  const json = Buffer.from(JSON.stringify({ conn, m: rest }, (_k, v) => (typeof v === 'bigint' ? Number(v) : v)));
  const bin = buffer ? (Buffer.isBuffer(buffer) ? buffer : ArrayBuffer.isView(buffer)
    ? Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength) : Buffer.from(buffer)) : null;
  const head = Buffer.alloc(8);
  head.writeUInt32LE(json.length, 0);
  head.writeUInt32LE(bin ? bin.length : 0, 4);
  return bin ? [head, json, bin] : [head, json];
}

// Returns a function to feed chunks to. Calls onMessage(conn, message) for each complete message.
function decoder(onMessage) {
  let chunks = [];
  let size = 0;
  let need = 8;
  let head = null;
  return (chunk) => {
    chunks.push(chunk);
    size += chunk.length;
    while (size >= need) {
      const all = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, size);
      const part = all.subarray(0, need);
      const rest = all.subarray(need);
      chunks = rest.length ? [rest] : [];
      size = rest.length;
      if (!head) {
        head = { json: part.readUInt32LE(0), bin: part.readUInt32LE(4) };
        if (head.json + head.bin > MAX_BYTES) throw new Error('WSL link: message too large, stream is corrupt');
        need = head.json + head.bin;
      } else {
        const { conn, m } = JSON.parse(part.subarray(0, head.json).toString());
        if (head.bin) m.buffer = Uint8Array.from(part.subarray(head.json)).buffer; // own copy, exact size
        head = null;
        need = 8;
        onMessage(conn, m);
      }
    }
  };
}

module.exports = { encode, decoder };
