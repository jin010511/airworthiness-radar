import { kvs } from '@forge/kvs';

/**
 * Forge hosted storage only — no external database, no egress. Audit entries and
 * baselines stay inside the site that installed the app.
 */
export function createStore() {
  return {
    async get(key) {
      return kvs.get(key);
    },
    async set(key, value) {
      await kvs.set(key, value);
    },
    async remove(key) {
      await kvs.delete(key);
    },
  };
}
