const { createHandlers } = require('../../src/handlers.js');

function issue(key, id, options) {
  const opts = options || {};
  return {
    key,
    id,
    self: `https://example.atlassian.net/rest/api/3/issue/${id}`,
    fields: {
      summary: opts.summary || key,
      status: opts.status || { name: 'Open', statusCategory: { key: 'indeterminate' } },
      labels: opts.labels || [],
      description: opts.description || null,
      issuelinks: opts.issuelinks || [],
    },
  };
}

function block(lines) {
  return {
    type: 'doc',
    version: 1,
    content: [{ type: 'codeBlock', content: [{ type: 'text', text: lines.join('\n') }] }],
  };
}

const ISSUES = [
  issue('ENG-142', '10142', {
    summary: 'Replace MLG torque link bushing',
    status: { name: 'In Review', statusCategory: { key: 'indeterminate' } },
    labels: ['airworthiness-change'],
    description: block(['airworthiness:', '  msn: 1042', '  parts: 2214-01', '  component: Main landing gear']),
    issuelinks: [
      {
        type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
        outwardIssue: { key: 'AD-7', fields: { summary: 'AD 2025-04-11', status: { name: 'Open', statusCategory: { key: 'new' } } } },
      },
    ],
  }),
  issue('AD-7', '10007', {
    summary: 'AD 2025-04-11 — MLG torque link',
    status: { name: 'Open', statusCategory: { key: 'new' } },
    labels: ['airworthiness-directive'],
    description: block(['airworthiness:', '  ad: AD 2025-04-11', '  msn: 1001-1150', '  due: 2027-01-10']),
  }),
  issue('ENG-150', '10150', {
    summary: 'Avionics bracket rework',
    status: { name: 'Released', statusCategory: { key: 'done' } },
    labels: ['airworthiness-change'],
  }),
];

function makeServices(overrides) {
  const calls = { search: [], comments: [], store: [] };
  const data = {};
  const services = {
    calls,
    jira: {
      async search(jql) {
        calls.search.push(jql);
        if (jql.indexOf('airworthiness-change') !== -1) {
          return ISSUES.filter((item) => item.fields.labels.indexOf('airworthiness-change') !== -1);
        }
        if (jql.indexOf('airworthiness-directive') !== -1) {
          return ISSUES.filter((item) => item.fields.labels.indexOf('airworthiness-directive') !== -1);
        }
        const match = /^key = (\S+)$/.exec(jql);
        if (match) return ISSUES.filter((item) => item.key === match[1]);
        return [];
      },
      async addComment(key, text) {
        calls.comments.push({ key, text });
      },
    },
    twg: { enabled: false, async hierarchy() { return []; } },
    store: {
      async get(key) {
        return data[key];
      },
      async set(key, value) {
        calls.store.push(key);
        data[key] = value;
      },
    },
    clock: { now: () => new Date('2026-12-11T12:00:00Z') },
  };
  return Object.assign(services, overrides || {});
}

test('handlers: the board evaluates every labelled change', async () => {
  const handlers = createHandlers(makeServices());
  const board = await handlers.getBoard({ projectKey: 'ENG', releaseDate: '2027-01-15' });
  assertEqual(board.ok, true);
  assertEqual(board.projectKey, 'ENG');
  assertEqual(board.releaseDate, '2027-01-15');
  assertEqual(board.results.length, 2);
  assertEqual(board.directivesLoaded, 1);
  assertEqual(board.summary.blocked, 1);
  assertEqual(board.summary.cleared, 1);

  const blocked = board.results.filter((r) => r.verdict === 'BLOCKED')[0];
  assertEqual(blocked.change.key, 'ENG-142');
  assertEqual(blocked.findings[0].code, 'AD_OVERDUE');
});

test('handlers: the board defaults the release date to today', async () => {
  const handlers = createHandlers(makeServices());
  const board = await handlers.getBoard({ projectKey: 'ENG' });
  assertEqual(board.releaseDate, '2026-12-11');
});

test('handlers: an invalid release date fails with a readable message', async () => {
  const handlers = createHandlers(makeServices());
  const response = await handlers.resolver({ payload: { action: 'getBoard', projectKey: 'ENG', releaseDate: '15/01/2027' } });
  assertEqual(response.ok, false);
  assertIncludes(response.error, 'is not a calendar date');
});

test('handlers: an invalid project key never reaches JQL', async () => {
  const services = makeServices();
  const handlers = createHandlers(services);
  const response = await handlers.resolver({ payload: { action: 'getBoard', projectKey: 'ENG" OR 1=1' } });
  assertEqual(response.ok, false);
  assertEqual(services.calls.search.length, 0);
});

test('handlers: unknown resolver actions are refused', async () => {
  const handlers = createHandlers(makeServices());
  const response = await handlers.resolver({ payload: { action: 'deleteEverything' } });
  assertEqual(response.ok, false);
  assertIncludes(response.error, 'Unknown action');
});

test('handlers: Teamwork Graph adds a blocker that Jira links do not show', async () => {
  const services = makeServices({
    twg: {
      enabled: true,
      async hierarchy(ari, kinds) {
        if (!ari || ari.indexOf('ari:cloud:jira:cloud-1:issue/10142') === -1) return [];
        if (kinds[0] === 'BLOCKED_BY') {
          return [
            {
              __typename: 'JiraWorkItem',
              key: 'OPS-900',
              summary: 'Flight test sign-off',
              webUrl: 'https://example.atlassian.net/browse/OPS-900',
              status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
            },
          ];
        }
        return [
          { __typename: 'ConfluencePage', id: '7788', title: 'MLG maintenance manual 32-21-00' },
        ];
      },
    },
  });
  const handlers = createHandlers(services);
  const verdict = await handlers.getVerdict({ issueKey: 'ENG-142', releaseDate: '2027-01-15', cloudId: 'cloud-1' });
  assertEqual(verdict.verdict, 'BLOCKED');
  assertEqual(verdict.coverage.twg.status, 'ok');
  assertIncludes(verdict.evidence.workItems.join(','), 'OPS-900');
  assertIncludes(verdict.evidence.pages.join(','), '7788');
  const codes = verdict.findings.map((f) => f.code);
  assertIncludes(codes.join(','), 'OPEN_BLOCKER');
});

test('handlers: without Teamwork Graph the verdict degrades and says so', async () => {
  const handlers = createHandlers(makeServices());
  const verdict = await handlers.getVerdict({ issueKey: 'ENG-142', releaseDate: '2027-01-15' });
  assertEqual(verdict.coverage.twg.status, 'unavailable');
  assertIncludes(verdict.coverage.twg.reason, 'not configured');
  assertEqual(verdict.verdict, 'BLOCKED');
});

test('handlers: Teamwork Graph errors do not break the verdict', async () => {
  const services = makeServices({
    twg: {
      enabled: true,
      async hierarchy() {
        throw new Error('403 scopes not granted');
      },
    },
  });
  const handlers = createHandlers(services);
  const verdict = await handlers.getVerdict({ issueKey: 'ENG-142', releaseDate: '2027-01-15', cloudId: 'cloud-1' });
  assertEqual(verdict.coverage.twg.status, 'error');
  assertIncludes(verdict.coverage.twg.reason, '403 scopes not granted');
  assertEqual(verdict.verdict, 'BLOCKED');
});

test('handlers: a baseline records what changed since the previous one', async () => {
  const services = makeServices();
  const handlers = createHandlers(services);
  const first = await handlers.saveBaseline({ projectKey: 'ENG', releaseDate: '2027-01-15' });
  assertEqual(first.changesSinceBaseline.length, 2);
  const second = await handlers.saveBaseline({ projectKey: 'ENG', releaseDate: '2027-01-15' });
  assertEqual(second.changesSinceBaseline.length, 0);
  assertEqual(services.calls.store.length, 2);
});

test('handlers: recording a release against BLOCKED needs a note', async () => {
  const services = makeServices();
  const handlers = createHandlers(services);
  const refused = await handlers.resolver({
    payload: { action: 'recordDecision', issueKey: 'ENG-142', decision: 'released', releaseDate: '2027-01-15' },
  });
  assertEqual(refused.ok, false);
  assertIncludes(refused.error, 'BLOCKED');
  assertIncludes(refused.error, 'AD_OVERDUE');
  assertEqual(services.calls.comments.length, 0);
});

test('handlers: a forced release with a note is recorded and commented', async () => {
  const services = makeServices();
  const handlers = createHandlers(services);
  const response = await handlers.resolver({
    payload: {
      action: 'recordDecision',
      issueKey: 'ENG-142',
      decision: 'released',
      note: 'Fleet grounded except MSN 1042; ferry flight only, approved by CVE.',
      releaseDate: '2027-01-15',
    },
    context: { accountId: 'acc-1' },
  });
  assertEqual(response.ok, true);
  assertEqual(response.entry.decision, 'released');
  assertEqual(response.entry.by, 'acc-1');
  assertEqual(response.entry.findings[0], 'AD_OVERDUE');
  assertEqual(services.calls.comments.length, 1);
  assertIncludes(services.calls.comments[0].text, 'Fingerprint:');
});

test('handlers: a resolver call with the payload at the top level still dispatches actions', async () => {
  const handlers = createHandlers(makeServices());
  const response = await handlers.resolver({
    action: 'exportCsv',
    projectKey: 'ENG',
    releaseDate: '2027-01-15',
    context: { extension: { project: { key: 'ENG' } } },
  });
  assertEqual(response.ok, true);
  assertEqual(response.filename, 'airworthiness-ENG-2027-01-15.csv');
  assertIncludes(response.csv, 'ENG-142');
});

test('handlers: CSV export names the board', async () => {
  const handlers = createHandlers(makeServices());
  const response = await handlers.resolver({
    payload: { action: 'exportCsv', projectKey: 'ENG', releaseDate: '2027-01-15' },
  });
  assertEqual(response.ok, true);
  assertEqual(response.filename, 'airworthiness-ENG-2027-01-15.csv');
  assertIncludes(response.csv, 'ENG-142,Replace MLG torque link bushing,BLOCKED');
});

test('handlers: the agent action returns text plus structured findings', async () => {
  const handlers = createHandlers(makeServices());
  const response = await handlers.actionImpact({
    payload: { issueKey: 'ENG-142', releaseDate: '2027-01-15' },
  });
  assertEqual(response.ok, true);
  assertEqual(response.verdict, 'BLOCKED');
  assertIncludes(response.text, 'ENG-142 — BLOCKED');
  assertEqual(response.findings[0].code, 'AD_OVERDUE');
});

test('handlers: the agent action falls back to the issue context', async () => {
  const handlers = createHandlers(makeServices());
  const response = await handlers.actionImpact({
    payload: { context: { jira: { issueKey: 'ENG-150' } } },
  });
  assertEqual(response.ok, true);
  assertEqual(response.issueKey, 'ENG-150');
  assertIncludes(response.text, 'AD_NOT_LINKED');
});

test('handlers: the blocked-releases action summarises the board', async () => {
  const handlers = createHandlers(makeServices());
  const response = await handlers.actionBlockedReleases({ payload: { projectKey: 'ENG', releaseDate: '2027-01-15' } });
  assertEqual(response.ok, true);
  assertEqual(response.summary.blocked, 1);
  assertIncludes(response.text, '1 blocked, 0 needing review, 1 cleared');
  assertEqual(response.blocked[0].change, 'ENG-142');
});

test('handlers: an unreadable issue reports not-found instead of an empty verdict', async () => {
  const handlers = createHandlers(makeServices());
  const response = await handlers.resolver({ payload: { action: 'getVerdict', issueKey: 'ENG-999' } });
  assertEqual(response.ok, false);
  assertIncludes(response.error, 'was not found');
});
