/** JQL and identifier helpers. Everything that reaches a query is validated first. */

export const CHANGE_LABEL = 'airworthiness-change';
export const DIRECTIVE_LABEL = 'airworthiness-directive';

const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,9}$/;
const ISSUE_KEY = /^[A-Z][A-Z0-9_]{0,9}-\d+$/;

export function isProjectKey(value) {
  return typeof value === 'string' && PROJECT_KEY.test(value);
}

export function isIssueKey(value) {
  return typeof value === 'string' && ISSUE_KEY.test(value);
}

export function assertProjectKey(value) {
  if (!isProjectKey(value)) {
    throw new Error(`Project key "${value}" is not a Jira project key (for example ENG).`);
  }
  return value;
}

export function assertIssueKey(value) {
  if (!isIssueKey(value)) {
    throw new Error(`Issue key "${value}" is not a Jira issue key (for example ENG-142).`);
  }
  return value;
}

export function changesJql(projectKey) {
  return `project = ${assertProjectKey(projectKey)} AND labels = "${CHANGE_LABEL}" ORDER BY key ASC`;
}

export function directivesJql(projectKey) {
  return `project = ${assertProjectKey(projectKey)} AND labels = "${DIRECTIVE_LABEL}" ORDER BY key ASC`;
}

export function issueJql(issueKey) {
  return `key = ${assertIssueKey(issueKey)}`;
}

/**
 * ARI of a Jira work item in Teamwork Graph:
 * ari:cloud:jira:<cloudId>:issue/<numeric issue id>
 */
export function jiraWorkItemAri(cloudId, issueId) {
  if (!cloudId) throw new Error('cloudId is required to build a work item ARI');
  const numeric = String(issueId).replace(/^.*\//, '');
  if (!/^\d+$/.test(numeric)) {
    throw new Error(`Issue id "${issueId}" is not numeric, so an ARI cannot be built from it`);
  }
  return `ari:cloud:jira:${cloudId}:issue/${numeric}`;
}

/** Only present the fields the gate reads, to keep responses small and predictable. */
export const ISSUE_FIELDS = ['summary', 'status', 'description', 'issuelinks', 'labels', 'issuetype'];
