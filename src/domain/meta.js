/**
 * The airworthiness metadata block that engineers put in an issue description:
 *
 *   airworthiness:
 *     ad: AD 2025-04-11
 *     class: mandatory
 *     msn: 1001-1150
 *     parts: 2214-01, 2214-02
 *     due: 2027-03-31
 *     component: MLG
 *
 * A directive issue carries the applicability fields; a change issue carries
 * only the aircraft/part it touches. Parsing is deliberately small and strict:
 * a field that cannot be read becomes a warning rather than a silent default,
 * because a silent default is how a compliance tool starts lying.
 */

const FIELD_ALIASES = {
  ad: 'adNumber',
  adnumber: 'adNumber',
  directive: 'adNumber',
  class: 'directiveClass',
  category: 'directiveClass',
  msn: 'msn',
  msns: 'msn',
  parts: 'parts',
  part: 'parts',
  due: 'due',
  deadline: 'due',
  component: 'component',
  ata: 'component',
  note: 'note',
};

function stripQuotes(value) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function splitList(value) {
  const cleaned = stripQuotes(value);
  const inner =
    cleaned.startsWith('[') && cleaned.endsWith(']') ? cleaned.slice(1, -1) : cleaned;
  return inner
    .split(',')
    .map((item) => stripQuotes(item))
    .filter((item) => item.length > 0);
}

/**
 * "1001-1150" / "1001 - 1150" / "MSN 1042" / "1042" → {from, to}
 * Returns null when the text carries no usable range.
 */
export function parseMsnRange(value) {
  if (value === null || value === undefined) return null;
  const numbers = String(value).match(/\d+/g);
  if (!numbers || numbers.length === 0) return null;
  if (numbers.length === 1) {
    const only = Number(numbers[0]);
    return { from: only, to: only };
  }
  const from = Number(numbers[0]);
  const to = Number(numbers[1]);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return from <= to ? { from, to } : { from: to, to: from };
}

export function msnInRange(msn, range) {
  if (!range) return null;
  const value = Number(msn);
  if (!Number.isFinite(value)) return null;
  return value >= range.from && value <= range.to;
}

/**
 * @param {string} text issue description as plain text
 * @returns {{found: boolean, data: object, warnings: string[]}}
 */
export function parseAirworthinessBlock(text) {
  const result = { found: false, data: {}, warnings: [] };
  if (!text || typeof text !== 'string') return result;

  const lines = text.split(/\r?\n/);
  let start = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (/^\s*airworthiness\s*:\s*$/i.test(lines[i].replace(/`/g, ''))) {
      start = i;
      break;
    }
  }
  if (start === -1) return result;
  result.found = true;

  for (let i = start + 1; i < lines.length; i += 1) {
    const raw = lines[i].replace(/`/g, '');
    if (raw.trim().length === 0) continue;
    const indent = raw.length - raw.trimStart().length;
    if (indent === 0) break;

    const separator = raw.indexOf(':');
    if (separator === -1) {
      result.warnings.push(`Unreadable line: "${raw.trim()}"`);
      continue;
    }
    const rawKey = raw.slice(0, separator).trim().toLowerCase().replace(/\s+/g, '');
    const rawValue = raw.slice(separator + 1).trim();
    const field = FIELD_ALIASES[rawKey];
    if (!field) {
      result.warnings.push(`Unknown field "${rawKey}" ignored`);
      continue;
    }
    const value = stripQuotes(rawValue);

    if (field === 'parts') {
      result.data.parts = splitList(rawValue);
      continue;
    }
    if (field === 'msn') {
      const range = parseMsnRange(value);
      if (range) {
        result.data.msn = range;
      } else {
        result.warnings.push(`msn "${value}" is not a number or range`);
      }
      continue;
    }
    if (field === 'due') {
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        result.data.due = value;
      } else {
        result.warnings.push(`due "${value}" is not YYYY-MM-DD`);
      }
      continue;
    }
    if (field === 'directiveClass') {
      const normalised = value.toLowerCase();
      result.data.directiveClass =
        normalised === 'mandatory' || normalised === 'recommended' ? normalised : 'mandatory';
      if (normalised !== 'mandatory' && normalised !== 'recommended') {
        result.warnings.push(`class "${value}" read as mandatory`);
      }
      continue;
    }
    result.data[field] = value;
  }

  return result;
}
