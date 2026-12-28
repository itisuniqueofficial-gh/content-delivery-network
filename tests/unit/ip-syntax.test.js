import assert from 'node:assert/strict';
import net from 'node:net';
import { test } from 'node:test';
import { isIP, isIPv4, isIPv6 } from '../../server/ip.js';

// The runtime-neutral validators must agree with Node's, because the Pages Function cannot use node:net.
const cases = [
  '', '0.0.0.0', '1.2.3.4', '255.255.255.255', '256.1.1.1', '01.2.3.4', '1.2.3', '1.2.3.4.5', '1..3.4', ' 1.2.3.4', '1.2.3.4 ', '1.2.3.-4', '0x1.2.3.4',
  '::', '::1', '1::', '1::2', ':::', '1:::2', ':1::2', '1::2:', '1:2:3:4:5:6:7:8', '1:2:3:4:5:6:7:8:9', '1:2:3:4:5:6:7', '1:2:3:4:5:6:7::', '::1:2:3:4:5:6:7',
  '1::2::3', 'ffff::', 'FFFF::', 'fffff::', 'g::1', '::ffff:1.2.3.4', '::ffff:1.2.3', '::1.2.3.4', '1:2:3:4:5:6:1.2.3.4', '1:2:3:4:5:6:7:1.2.3.4',
  '1.2.3.4::', '::1.2.3.4:1', 'fe80::1%eth0', 'fe80::1%', '%eth0', '1.2.3.4%eth0', '[::1]', '2001:db8::1', '64:ff9b::7f00:1',
];

test('isIPv4, isIPv6, and isIP match node:net on edge cases', () => {
  for (const c of cases) {
    assert.equal(isIPv4(c), net.isIPv4(c), `isIPv4(${JSON.stringify(c)})`);
    assert.equal(isIPv6(c), net.isIPv6(c), `isIPv6(${JSON.stringify(c)})`);
    assert.equal(isIP(c), net.isIP(c), `isIP(${JSON.stringify(c)})`);
  }
});

test('isIP matches node:net on random inputs', () => {
  const alphabet = '0123456789abcdefABCDEFg:.%';
  let seed = 42;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 20000; i += 1) {
    const len = 1 + Math.floor(rand() * 20);
    let s = '';
    for (let j = 0; j < len; j += 1) s += alphabet[Math.floor(rand() * alphabet.length)];
    assert.equal(isIP(s), net.isIP(s), `isIP(${JSON.stringify(s)})`);
  }
});
