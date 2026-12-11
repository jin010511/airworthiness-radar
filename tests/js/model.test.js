const {
  toChange,
  toDirective,
  linkedWorkItems,
  applicability,
  formatMsn,
} = require('../../src/domain/model.js');

function issue(overrides) {
  const base = {
    key: 'ENG-1',
    id: '1001',
    self: 'https://example.atlassian.net/rest/api/3/issue/1001',
    fields: {
      summary: 'Change',
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
      labels: [],
      description: null,
      issuelinks: [],
    },
  };
  const merged = {
    key: overrides.key || base.key,
    id: overrides.id || base.id,
    self: base.self,
    fields: Object.assign({}, base.fields, overrides.fields || {}),
  };
  return merged;
}

function description(lines) {
  return {
    type: 'doc',
    version: 1,
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Background text.' }] },
      { type: 'codeBlock', content: [{ type: 'text', text: lines.join('\n') }] },
    ],
  };
}

test('model: change reads MSN, parts and component from the description block', () => {
  const change = toChange(
    issue({
      key: 'ENG-142',
      fields: {
        summary: 'Replace MLG torque link bushing',
        description: description([
          'airworthiness:',
          '  msn: 1042',
          '  parts: 2214-01',
          '  component: Main landing gear',
        ]),
      },
    }),
  );
  assertEqual(change.key, 'ENG-142');
  assertEqual(change.msn, { from: 1042, to: 1042 });
  assertEqual(change.parts, ['2214-01']);
  assertEqual(change.component, 'Main landing gear');
  assertEqual(change.approved, false);
  assertEqual(change.url, 'https://example.atlassian.net/browse/1001');
});

test('model: an approved change is one in a done status category', () => {
  const change = toChange(
    issue({ fields: { status: { name: 'Released', statusCategory: { key: 'done' } } } }),
  );
  assertEqual(change.approved, true);
});

test('model: a directive in an approved state is read as done', () => {
  const directive = toDirective(
    issue({
      key: 'AD-7',
      fields: {
        summary: 'AD 2025-04-11',
        status: { name: 'Verified', statusCategory: { key: 'done' } },
        labels: ['airworthiness-directive'],
        description: description([
          'airworthiness:',
          '  ad: AD 2025-04-11',
          '  msn: 1001-1150',
          '  due: 2027-03-31',
        ]),
      },
    }),
  );
  assertEqual(directive.adNumber, 'AD 2025-04-11');
  assertEqual(directive.msn, { from: 1001, to: 1150 });
  assertEqual(directive.directiveClass, 'mandatory');
  assertEqual(directive.done, true);
});

test('model: issue links become work items with the right direction', () => {
  const items = linkedWorkItems(
    issue({
      fields: {
        issuelinks: [
          {
            type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            outwardIssue: {
              key: 'ENG-200',
              fields: { summary: 'Downstream', status: { name: 'To Do', statusCategory: { key: 'new' } } },
            },
          },
          {
            type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            inwardIssue: {
              key: 'ENG-300',
              fields: { summary: 'Upstream', status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } } },
            },
          },
        ],
      },
    }),
  );
  assertEqual(items.length, 2);
  assertEqual(items[0].linkKind, 'blocks');
  assertEqual(items[0].statusCategory, 'new');
  assertEqual(items[1].linkKind, 'blocked_by');
  assertEqual(items[1].statusCategory, 'indeterminate');
});

const change = {
  msn: { from: 1042, to: 1042 },
  parts: ['2214-01'],
};
const directive = {
  msn: { from: 1001, to: 1150 },
  parts: ['2214-01', '2214-02'],
};

test('applicability: MSN inside the range applies', () => {
  const result = applicability(directive, change);
  assertEqual(result.state, 'applies');
  assertIncludes(result.reason, 'part number');
});

test('applicability: MSN outside the range is excluded', () => {
  const result = applicability(
    { msn: { from: 2000, to: 2100 }, parts: [] },
    { msn: { from: 1042, to: 1042 }, parts: [] },
  );
  assertEqual(result.state, 'excluded');
});

test('applicability: unknown when the change states neither MSN nor part', () => {
  const result = applicability(directive, { msn: null, parts: [] });
  assertEqual(result.state, 'unknown');
  assertIncludes(result.reason, 'does not state an MSN or part number');
});

test('applicability: a part mismatch excludes even when the MSN is unknown', () => {
  const result = applicability(
    { msn: null, parts: ['9999-01'] },
    { msn: null, parts: ['2214-01'] },
  );
  assertEqual(result.state, 'excluded');
});

test('applicability: a directive with no limits covers the fleet', () => {
  const result = applicability({ msn: null, parts: [] }, { msn: null, parts: [] });
  assertEqual(result.state, 'applies');
});

test('applicability: overlapping MSN ranges apply', () => {
  const result = applicability(
    { msn: { from: 1001, to: 1100 }, parts: [] },
    { msn: { from: 1050, to: 1200 }, parts: [] },
  );
  assertEqual(result.state, 'applies');
});

test('formatMsn', () => {
  assertEqual(formatMsn({ from: 1, to: 1 }), '1');
  assertEqual(formatMsn({ from: 1, to: 9 }), '1-9');
  assertEqual(formatMsn(null), 'n/a');
});
