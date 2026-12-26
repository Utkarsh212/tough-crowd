'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { encode, decoder } = require('../wsl/framing');

test('messages survive being split at any point', () => {
  const frame = Uint8Array.from({ length: 1000 }, (_, i) => i % 256);
  const wire = Buffer.concat([
    ...encode(1, { kind: 'start', replyId: 7 }),
    ...encode(2, { kind: 'frame', buffer: frame.buffer, timestampUs: 1798225200123456 }),
    ...encode(1, { kind: 'metrics', buffer: Buffer.from([1, 2, 3]), timestampUs: 5n }),
  ]);
  for (const step of [1, 7, 333, wire.length]) {
    const got = [];
    const feed = decoder((conn, m) => got.push([conn, m]));
    for (let i = 0; i < wire.length; i += step) feed(wire.subarray(i, i + step));
    assert.equal(got.length, 3);
    assert.deepEqual(got[0], [1, { kind: 'start', replyId: 7 }]);
    assert.equal(got[1][1].timestampUs, 1798225200123456);
    assert.deepEqual(new Uint8Array(got[1][1].buffer), frame);
    assert.equal(got[2][1].buffer.byteLength, 3);
    assert.equal(got[2][1].timestampUs, 5);
  }
});

test('a corrupt length is rejected', () => {
  assert.throws(() => decoder(() => {})(Buffer.alloc(8, 0xff)), /corrupt/);
});
