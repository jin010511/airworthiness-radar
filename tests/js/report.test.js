const { boardSummary, toCsv, toAgentText } = require('../../src/domain/report.js');
const { changesJql, directivesJql, isProjectKey, isIssueKey, jiraWorkItemAri } = require('../../src/domain/jql.js');

function result(key, verdict, findings, extra) {
  return Object.assign(
    {
      change: { key, summary: `Summary, with comma for ${key}`, url: '', component: 'MLG', msn: '1042', parts: ['2214-01'] },
      releaseDate: '2027-01-15',
      verdict,
      counts: {
        blocking: findings.filter((f) => f.severity === 'blocking').length,
        review: findings.filter((f) => f.severity === 'review').length,
        advisory: findings.filter((f) => f.severity === 'advisory').length,
      },
      findings,
      evidence: { directives: ['AD-7'], workItems: [], pages: [] },
      coverage: { jira: true, twg: { status: 'ok' } },
      fingerprint: 'a'.repeat(64),
    },
    extra || {},
  );
}

test('report: board counts and headline', () => {
  const summary = boardSummary([
    result('ENG-1', 'BLOCKED', []),
    result('ENG-2', 'REVIEW', []),
    result('ENG-3', 'CLEARED', []),
    result('ENG-4', 'CLEARED', []),
  ]);
  assertEqual(summary.total, 4);
  assertEqual(summary.blocked, 1);
  assertEqual(summary.review, 1);
  assertEqual(summary.cleared, 2);
  assertEqual(summary.headline, 'BLOCKED');
});

test('report: CSV quotes values that contain commas', () => {
  const csv = toCsv([result('ENG-1', 'BLOCKED', [{ code: 'AD_OVERDUE', severity: 'blocking' }])]);
  const lines = csv.split('\n');
  assertEqual(lines[0].split(',')[0], 'change');
  assertIncludes(lines[1], '"Summary, with comma for ENG-1"');
  assertIncludes(lines[1], 'AD_OVERDUE');
});

test('report: CSV header is stable', () => {
  const csv = toCsv([]);
  assertEqual(
    csv,
    'change,summary,verdict,release_date,blocking,review,advisory,codes,directives,work_items,fingerprint',
  );
});

test('report: agent text leads with the verdict and explains findings', () => {
  const text = toAgentText(
    result('ENG-1', 'BLOCKED', [
      {
        code: 'AD_OVERDUE',
        severity: 'blocking',
        title: 'AD 2025-04-11 is overdue',
        detail: 'Due 2027-01-10.',
        artefacts: [{ key: 'AD-7' }],
      },
    ]),
  );
  const lines = text.split('\n');
  assertIncludes(lines[0], 'ENG-1 — BLOCKED');
  assertIncludes(text, '[AD_OVERDUE] AD 2025-04-11 is overdue (AD-7)');
  assertIncludes(text, '1 blocking / 0 review / 0 advisory');
});

test('report: agent text warns when Teamwork Graph was unavailable', () => {
  const text = toAgentText(
    result('ENG-1', 'CLEARED', [], { coverage: { jira: true, twg: { status: 'unavailable', reason: 'not configured' } } }),
  );
  assertIncludes(text, 'Evidence coverage: Teamwork Graph unavailable — not configured');
  assertIncludes(text, 'may be missing');
});

test('jql: project and issue keys are validated', () => {
  assertTrue(isProjectKey('ENG'));
  assertTrue(isProjectKey('A1_B2'));
  assertTrue(!isProjectKey('eng'));
  assertTrue(!isProjectKey('ENG-1'));
  assertTrue(isIssueKey('ENG-142'));
  assertTrue(!isIssueKey('ENG'));
  assertTrue(!isIssueKey('ENG-'));
  assertTrue(!isIssueKey('ENG-142 OR 1=1'));
});

test('jql: queries embed the validated key', () => {
  assertEqual(changesJql('ENG'), 'project = ENG AND labels = "airworthiness-change" ORDER BY key ASC');
  assertEqual(directivesJql('ENG'), 'project = ENG AND labels = "airworthiness-directive" ORDER BY key ASC');
  assertThrows(() => changesJql('ENG" OR 1=1'));
});

test('jql: work item ARI is built from the cloud id and numeric issue id', () => {
  assertEqual(
    jiraWorkItemAri('7607d59e-650b-4c16-adcf-c19d17c915ac', '10042'),
    'ari:cloud:jira:7607d59e-650b-4c16-adcf-c19d17c915ac:issue/10042',
  );
  assertEqual(
    jiraWorkItemAri('7607d59e-650b-4c16-adcf-c19d17c915ac', 'ari:cloud:jira:site:issue/10042'),
    'ari:cloud:jira:7607d59e-650b-4c16-adcf-c19d17c915ac:issue/10042',
  );
  assertThrows(() => jiraWorkItemAri('', '10042'));
  assertThrows(() => jiraWorkItemAri('cloud', 'ENG-1'));
});
