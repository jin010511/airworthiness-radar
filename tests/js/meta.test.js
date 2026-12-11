const { adfToText, adfToPlain } = require('../../src/domain/adf.js');
const { parseAirworthinessBlock, parseMsnRange, msnInRange } = require('../../src/domain/meta.js');

function docWithBlock(lines) {
  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Torque link bushing replacement, ref SB 2214-02.' }],
      },
      {
        type: 'codeBlock',
        content: [{ type: 'text', text: lines.join('\n') }],
      },
    ],
  };
}

test('adf: extracts text from paragraphs and code blocks', () => {
  const text = adfToText(docWithBlock(['airworthiness:', '  msn: 1042']));
  assertIncludes(text, 'Torque link bushing replacement');
  assertIncludes(text, 'airworthiness:');
  assertIncludes(text, '  msn: 1042');
});

test('adf: plain strings pass through unchanged', () => {
  assertEqual(adfToPlain('airworthiness:\n  msn: 1'), 'airworthiness:\n  msn: 1');
  assertEqual(adfToPlain(null), '');
});

test('meta: reads the directive block', () => {
  const parsed = parseAirworthinessBlock(
    [
      'Directive applies to the main landing gear.',
      '',
      'airworthiness:',
      '  ad: AD 2025-04-11',
      '  class: mandatory',
      '  msn: 1001-1150',
      '  parts: 2214-01, 2214-02',
      '  due: 2027-03-31',
      '',
      'Owner: airworthiness office',
    ].join('\n'),
  );
  assertTrue(parsed.found);
  assertEqual(parsed.data.adNumber, 'AD 2025-04-11');
  assertEqual(parsed.data.directiveClass, 'mandatory');
  assertEqual(parsed.data.msn, { from: 1001, to: 1150 });
  assertEqual(parsed.data.parts, ['2214-01', '2214-02']);
  assertEqual(parsed.data.due, '2027-03-31');
  assertEqual(parsed.warnings, []);
});

test('meta: a description without the block is reported as not found', () => {
  const parsed = parseAirworthinessBlock('Just a normal issue with no metadata.');
  assertEqual(parsed.found, false);
  assertEqual(parsed.data, {});
});

test('meta: unreadable values become warnings, never defaults', () => {
  const parsed = parseAirworthinessBlock(
    ['airworthiness:', '  msn: fleet-wide', '  due: next spring', '  class: urgent', '  colour: blue'].join('\n'),
  );
  assertTrue(parsed.data.msn === undefined);
  assertTrue(parsed.data.due === undefined);
  assertEqual(parsed.data.directiveClass, 'mandatory');
  assertEqual(parsed.warnings.length, 4);
  assertIncludes(parsed.warnings.join('|'), 'msn "fleet-wide" is not a number or range');
  assertIncludes(parsed.warnings.join('|'), 'Unknown field "colour" ignored');
});

test('meta: quoted values and bracketed parts lists are accepted', () => {
  const parsed = parseAirworthinessBlock(
    ['airworthiness:', '  parts: [\'2214-01\', "2214-02"]', '  ad: "AD 2024-01-01"'].join('\n'),
  );
  assertEqual(parsed.data.parts, ['2214-01', '2214-02']);
  assertEqual(parsed.data.adNumber, 'AD 2024-01-01');
});

test('meta: msn ranges', () => {
  assertEqual(parseMsnRange('1042'), { from: 1042, to: 1042 });
  assertEqual(parseMsnRange('MSN 1001 - 1150'), { from: 1001, to: 1150 });
  assertEqual(parseMsnRange('1150-1001'), { from: 1001, to: 1150 });
  assertEqual(parseMsnRange('fleet'), null);
  assertEqual(msnInRange(1042, { from: 1001, to: 1150 }), true);
  assertEqual(msnInRange(1200, { from: 1001, to: 1150 }), false);
  assertEqual(msnInRange('1042', null), null);
});
