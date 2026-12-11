import { sha256Hex } from './sha256.js';

/**
 * JSON with object keys in sorted order, so two runs over the same evidence
 * produce the same text and therefore the same fingerprint.
 * undefined values are dropped, as JSON.stringify does.
 */
export function canonicalJson(value) {
  if (value === null || typeof value === 'number' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item === undefined ? null : item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort();
    const parts = keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
    return `{${parts.join(',')}}`;
  }
  return 'null';
}

/** Audit fingerprint of a decision's inputs and outputs. */
export function fingerprint(value) {
  return sha256Hex(canonicalJson(value));
}
