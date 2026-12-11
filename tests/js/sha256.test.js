const { sha256Hex } = require('../../src/domain/sha256.js');

// Published vectors: FIPS 180-2 examples plus digests of UTF-8 input produced by
// Python's hashlib, so a byte-encoding bug cannot pass unnoticed.
test('sha256: empty string', () => {
  assertEqual(
    sha256Hex(''),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
});

test('sha256: abc', () => {
  assertEqual(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('sha256: 56-byte FIPS vector', () => {
  assertEqual(
    sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
  );
});

test('sha256: quick brown fox', () => {
  assertEqual(
    sha256Hex('The quick brown fox jumps over the lazy dog'),
    'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592',
  );
});

test('sha256: crosses the 64-byte pad boundary', () => {
  assertEqual(sha256Hex('a'.repeat(1000)), '41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3');
});

test('sha256: Korean text is UTF-8 encoded, not UTF-16', () => {
  assertEqual(sha256Hex('김진규'), '9528fab9dcd22b808b8e6f190d4cdc6fccad8b3cea70b1240f5d470b60f69701');
});

test('sha256: differs on a one-character change', () => {
  assertTrue(
    sha256Hex('AD 2025-04-11|MSN 1042') !== sha256Hex('AD 2025-04-11|MSN 1043'),
    'digests should differ',
  );
});
