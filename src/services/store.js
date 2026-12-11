import { storage } from '@forge/api';

/**
 * Forge hosted storage only — no external database, no egress. Audit entries and
 * baselines stay inside the site that installed the app.
 */
export function createStore() {
  return {
    async get(key) {
      return storage.get(key);
    },
    async set(key, value) {
      await storage.set(key, value);
    },
    async remove(key) {
      await storage.delete(key);
    },
  };
}
