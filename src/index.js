import { createHandlers } from './handlers.js';
import { createJiraService } from './services/jira.js';
import { createTwgService } from './services/twg.js';
import { createStore } from './services/store.js';

const handlers = createHandlers({
  jira: createJiraService(),
  twg: createTwgService(),
  store: createStore(),
  clock: { now: () => new Date() },
});

export const resolver = (request) => handlers.resolver(request);
export const actionImpact = (request) => handlers.actionImpact(request);
export const actionBlockedReleases = (request) => handlers.actionBlockedReleases(request);
export const actionRecordDecision = (request) => handlers.actionRecordDecision(request);
