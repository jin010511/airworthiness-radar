const { evaluate, worstVerdict, DUE_SOON_DAYS } = require('../../src/domain/rules.js');

function change(overrides) {
  return Object.assign(
    {
      key: 'ENG-142',
      summary: 'Replace MLG torque link bushing',
      url: 'https://example.atlassian.net/browse/10042',
      msn: { from: 1042, to: 1042 },
      parts: ['2214-01'],
      component: 'Main landing gear',
      statusName: 'Released',
      statusCategory: 'done',
      approved: true,
    },
    overrides || {},
  );
}

function directive(overrides) {
  return Object.assign(
    {
      kind: 'directive',
      key: 'AD-7',
      summary: 'AD 2025-04-11 — MLG torque link',
      adNumber: 'AD 2025-04-11',
      directiveClass: 'mandatory',
      msn: { from: 1001, to: 1150 },
      parts: [],
      due: '2027-06-30',
      done: false,
      statusName: 'Open',
      url: 'https://example.atlassian.net/browse/10007',
      warnings: [],
    },
    overrides || {},
  );
}

const RELEASE = '2027-01-15';

function run(options) {
  return evaluate(
    Object.assign(
      {
        change: change(),
        directives: [],
        workItems: [],
        pages: [],
        releaseDate: RELEASE,
        coverage: { jira: true, twg: { status: 'ok' } },
      },
      options || {},
    ),
  );
}

test('rules: an overdue mandatory directive blocks the release', () => {
  const result = run({ directives: [directive({ due: '2027-01-10' })] });
  assertEqual(result.verdict, 'BLOCKED');
  assertEqual(result.counts.blocking, 1);
  assertEqual(result.findings[0].code, 'AD_OVERDUE');
  assertIncludes(result.findings[0].detail, '5 day(s) before the planned release');
  assertEqual(result.appliedDirectives, 1);
});

test('rules: a compliant change is cleared', () => {
  const result = run({ directives: [directive({ due: '2027-06-30' })] });
  assertEqual(result.verdict, 'CLEARED');
  assertEqual(result.findings.length, 0);
  assertEqual(result.counts.blocking + result.counts.review + result.counts.advisory, 0);
});

test('rules: a closed directive is not raised again', () => {
  const result = run({ directives: [directive({ due: '2026-01-01', done: true })] });
  assertEqual(result.verdict, 'CLEARED');
});

test('rules: a directive outside the MSN range is ignored', () => {
  const result = run({ directives: [directive({ msn: { from: 2000, to: 2100 } })] });
  assertEqual(result.verdict, 'CLEARED');
  assertEqual(result.appliedDirectives, 0);
});

test('rules: a mandatory directive with no due date needs review, not a guess', () => {
  const result = run({ directives: [directive({ due: null })] });
  assertEqual(result.verdict, 'REVIEW');
  assertEqual(result.findings[0].code, 'AD_EVIDENCE_MISSING');
  assertIncludes(result.findings[0].detail, 'neither overdue nor on-time can be claimed');
});

test('rules: a directive due inside the window is advisory, not blocking', () => {
  const result = run({ directives: [directive({ due: '2027-01-20' })] });
  assertEqual(result.verdict, 'CLEARED');
  assertEqual(result.findings[0].code, 'AD_DUE_SOON');
  assertEqual(result.counts.advisory, 1);
  assertTrue(DUE_SOON_DAYS >= 5);
});

test('rules: an unapproved change needs review even when directives pass', () => {
  const result = run({
    change: change({ approved: false, statusName: 'In Review', statusCategory: 'indeterminate' }),
    directives: [directive()],
  });
  assertEqual(result.verdict, 'REVIEW');
  assertEqual(result.findings[0].code, 'CHANGE_NOT_APPROVED');
});

test('rules: an open blocker blocks the release', () => {
  const result = run({
    directives: [directive()],
    workItems: [
      {
        key: 'ENG-300',
        summary: 'Fatigue test report',
        linkKind: 'blocked_by',
        linkType: 'Blocks',
        statusCategory: 'indeterminate',
        statusName: 'In Progress',
        url: '',
      },
    ],
  });
  assertEqual(result.verdict, 'BLOCKED');
  assertEqual(result.findings[0].code, 'OPEN_BLOCKER');
  assertEqual(result.evidence.workItems, ['ENG-300']);
});

test('rules: a done blocker is not a blocker', () => {
  const result = run({
    directives: [directive()],
    workItems: [
      {
        key: 'ENG-300',
        linkKind: 'blocked_by',
        statusCategory: 'done',
        statusName: 'Done',
      },
    ],
  });
  assertEqual(result.verdict, 'CLEARED');
});

test('rules: a downstream item that is still open is advisory only', () => {
  const result = run({
    directives: [directive()],
    workItems: [{ key: 'ENG-400', linkKind: 'blocks', statusCategory: 'new', statusName: 'To Do' }],
  });
  assertEqual(result.verdict, 'CLEARED');
  assertEqual(result.findings[0].code, 'DOWNSTREAM_OPEN');
});

test('rules: a change with no directive linked says so instead of implying compliance', () => {
  const result = run({ directives: [] });
  assertEqual(result.verdict, 'CLEARED');
  assertEqual(result.findings[0].code, 'AD_NOT_LINKED');
  assertIncludes(result.findings[0].detail, 'could not check applicability at all');
});

test('rules: a recommended bulletin that is open is advisory', () => {
  const result = run({ directives: [directive({ directiveClass: 'recommended', due: null })] });
  assertEqual(result.verdict, 'CLEARED');
  assertEqual(result.findings[0].code, 'SB_OPEN');
});

test('rules: unknown applicability asks for the missing data', () => {
  const result = run({
    change: change({ msn: null, parts: [], component: null }),
    directives: [directive()],
  });
  assertEqual(result.verdict, 'REVIEW');
  assertEqual(result.findings[0].code, 'AD_APPLICABILITY_UNKNOWN');
  assertIncludes(result.findings[0].detail, 'Add `msn:` or `parts:`');
});

test('rules: blocking findings sort before advisory ones', () => {
  const result = run({
    directives: [directive({ due: '2027-01-10' })],
    workItems: [{ key: 'ENG-400', linkKind: 'blocks', statusCategory: 'new', statusName: 'To Do' }],
  });
  assertEqual(result.findings[0].severity, 'blocking');
  assertEqual(result.findings[result.findings.length - 1].severity, 'advisory');
});

test('rules: every finding carries a rule reference and evidence', () => {
  const result = run({ directives: [directive({ due: '2027-01-10' })] });
  const finding = result.findings[0];
  assertEqual(finding.rule, 'R1');
  assertEqual(finding.artefacts[0].key, 'AD-7');
  assertEqual(finding.artefacts[0].adNumber, 'AD 2025-04-11');
});

test('rules: the fingerprint is stable for the same evidence', () => {
  const first = run({ directives: [directive({ due: '2027-01-10' })] });
  const second = run({ directives: [directive({ due: '2027-01-10' })] });
  assertEqual(first.fingerprint, second.fingerprint);
  assertEqual(first.fingerprint.length, 64);
});

test('rules: the fingerprint moves when the release date moves', () => {
  const first = run({ directives: [directive({ due: '2027-01-10' })] });
  const second = evaluate({
    change: change(),
    directives: [directive({ due: '2027-01-10' })],
    workItems: [],
    releaseDate: '2027-02-15',
  });
  assertTrue(first.fingerprint !== second.fingerprint);
});

test('rules: worstVerdict picks the most severe result', () => {
  assertEqual(worstVerdict([{ verdict: 'CLEARED' }, { verdict: 'REVIEW' }]), 'REVIEW');
  assertEqual(worstVerdict([{ verdict: 'CLEARED' }, { verdict: 'BLOCKED' }, { verdict: 'REVIEW' }]), 'BLOCKED');
  assertEqual(worstVerdict([]), 'CLEARED');
});
