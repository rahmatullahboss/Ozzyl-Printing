import assert from 'node:assert/strict';
import test from 'node:test';
import {
  base64ToBytes,
  bytesToBase64,
  hashPassword,
  sha256Hex,
  timingSafeEqualStr,
  verifyPassword,
} from './crypto.ts';
import { buildZipArchiveWeb, computeCrc32 } from './zip.ts';

test('hashPassword and verifyPassword use salted PBKDF2-SHA256 cleanly', async () => {
  const hashed = await hashPassword('StrongPass#2026');
  assert.equal(hashed.hash.length, 64);
  assert.equal(hashed.salt.length, 32);

  assert.equal(await verifyPassword('StrongPass#2026', hashed.hash, hashed.salt), true);
  assert.equal(await verifyPassword('WrongPass', hashed.hash, hashed.salt), false);
});

test('sha256Hex and timingSafeEqualStr behave accurately', async () => {
  const h1 = await sha256Hex('ozzyl-token-123');
  const h2 = await sha256Hex('ozzyl-token-123');
  const h3 = await sha256Hex('ozzyl-token-456');
  assert.equal(h1.length, 64);
  assert.equal(timingSafeEqualStr(h1, h2), true);
  assert.equal(timingSafeEqualStr(h1, h3), false);
  assert.equal(timingSafeEqualStr(h1, 'short'), false);
});

test('base64 round-trip preserves exact PDF/binary bytes', () => {
  const sample = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x00, 0xff]);
  const b64 = bytesToBase64(sample);
  const decoded = base64ToBytes(`data:application/pdf;base64,${b64}`);
  assert.deepEqual(decoded, sample);
});

test('buildZipArchiveWeb generates valid PKZIP header, EOCD, and CRC-32', () => {
  const text = new TextEncoder().encode('echo Ozzyl Printing');
  const expectedCrc = computeCrc32(text);
  const zip = buildZipArchiveWeb([{ name: 'Ozzyl-Windows-Agent/test.bat', content: text }]);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

  // Local file header signature PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // Stored CRC-32 matches computed CRC-32
  assert.equal(view.getUint32(14, true), expectedCrc);
  // End of central directory signature PK\x05\x06 at tail
  assert.equal(view.getUint32(zip.byteLength - 22, true), 0x06054b50);
  // Total entries = 1
  assert.equal(view.getUint16(zip.byteLength - 12, true), 1);
});
