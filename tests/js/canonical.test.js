const { canonicalJson, fingerprint } = require('../../src/domain/canonical.js');
const { isIsoDate, addDays, daysBetween, todayIso, parseIsoDate, formatIsoDate } = require('../../src/domain/dates.js');

test('canonical json: key order does not matter', () => {
  const a = canonicalJson({ b: 2, a: 1 });
  const b = canonicalJson({ a: 1, b: 2 });
  assertEqual(a, b);
  assertEqual(a, '{"a":1,"b":2}');
});

test('canonical json: nested objects and arrays keep their order', () => {
  assertEqual(
    canonicalJson({ z: [{ b: 1, a: 2 }], a: null }),
    '{"a":null,"z":[{"a":2,"b":1}]}',
  );
});

test('canonical json: undefined values are dropped like JSON.stringify', () => {
  assertEqual(canonicalJson({ a: 1, b: undefined }), '{"a":1}');
});

test('fingerprint: stable across equivalent inputs', () => {
  const first = fingerprint({ change: 'ENG-1', findings: ['AD_OVERDUE'], verdict: 'BLOCKED' });
  const second = fingerprint({ verdict: 'BLOCKED', findings: ['AD_OVERDUE'], change: 'ENG-1' });
  assertEqual(first, second);
  assertEqual(first.length, 64);
});

test('fingerprint: changes when the verdict changes', () => {
  const blocked = fingerprint({ change: 'ENG-1', verdict: 'BLOCKED' });
  const cleared = fingerprint({ change: 'ENG-1', verdict: 'CLEARED' });
  assertTrue(blocked !== cleared);
});

test('dates: ISO validation rejects impossible dates', () => {
  assertTrue(isIsoDate('2027-03-31'));
  assertTrue(!isIsoDate('2027-02-30'));
  assertTrue(!isIsoDate('31-03-2027'));
  assertTrue(!isIsoDate('2027-3-31'));
  assertTrue(!isIsoDate(null));
});

test('dates: addDays crosses month and year boundaries', () => {
  assertEqual(addDays('2026-12-30', 3), '2027-01-02');
  assertEqual(addDays('2028-02-28', 1), '2028-02-29');
  assertEqual(addDays('2026-01-01', -1), '2025-12-31');
});

test('dates: daysBetween is signed and uses calendar days', () => {
  assertEqual(daysBetween('2026-12-01', '2026-12-23'), 22);
  assertEqual(daysBetween('2026-12-23', '2026-12-01'), -22);
  assertEqual(daysBetween('2026-12-01', 'not-a-date'), null);
});

test('dates: todayIso reads the given clock in UTC', () => {
  assertEqual(todayIso('2026-12-11T20:41:56+09:00'), '2026-12-11');
  assertEqual(todayIso('2026-12-11T23:59:00-05:00'), '2026-12-12');
});

test('dates: parse and format round-trip', () => {
  assertEqual(formatIsoDate(parseIsoDate('2027-01-01')), '2027-01-01');
});
