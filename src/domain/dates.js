/** ISO date helpers. All dates are calendar dates (no time, no timezone drift). */

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value) {
  if (typeof value !== 'string') return false;
  const m = ISO.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const ms = Date.UTC(year, month - 1, day);
  const back = new Date(ms);
  return (
    back.getUTCFullYear() === year &&
    back.getUTCMonth() === month - 1 &&
    back.getUTCDate() === day
  );
}

export function parseIsoDate(value) {
  if (!isIsoDate(value)) return null;
  const m = ISO.exec(value);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function formatIsoDate(ms) {
  const d = new Date(ms);
  const year = d.getUTCFullYear().toString().padStart(4, '0');
  const month = (d.getUTCMonth() + 1).toString().padStart(2, '0');
  const day = d.getUTCDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(value, days) {
  const ms = parseIsoDate(value);
  if (ms === null) return null;
  return formatIsoDate(ms + days * 86400000);
}

/** Positive when `to` is after `from`, negative when before, null if either is invalid. */
export function daysBetween(from, to) {
  const a = parseIsoDate(from);
  const b = parseIsoDate(to);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86400000);
}

export function todayIso(now) {
  const date = now ? new Date(now) : new Date();
  return formatIsoDate(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}
