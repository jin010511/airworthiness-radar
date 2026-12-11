import { worstVerdict } from './rules.js';

export function boardSummary(results) {
  const summary = { total: results.length, blocked: 0, review: 0, cleared: 0 };
  results.forEach((result) => {
    if (result.verdict === 'BLOCKED') summary.blocked += 1;
    else if (result.verdict === 'REVIEW') summary.review += 1;
    else summary.cleared += 1;
  });
  summary.headline = worstVerdict(results);
  return summary;
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Audit export: one row per change, findings as codes so it survives in a spreadsheet. */
export function toCsv(results) {
  const header = [
    'change',
    'summary',
    'verdict',
    'release_date',
    'blocking',
    'review',
    'advisory',
    'codes',
    'directives',
    'work_items',
    'fingerprint',
  ];
  const rows = results.map((result) => [
    result.change.key,
    result.change.summary || '',
    result.verdict,
    result.releaseDate,
    result.counts.blocking,
    result.counts.review,
    result.counts.advisory,
    result.findings.map((f) => f.code).join(' '),
    result.evidence.directives.join(' '),
    result.evidence.workItems.join(' '),
    result.fingerprint.slice(0, 16),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
}

/** Plain-text answer for the Rovo agent and for MCP tool output. */
export function toAgentText(result) {
  const lines = [];
  lines.push(`${result.change.key} — ${result.verdict} (release ${result.releaseDate})`);
  lines.push(`Summary: ${result.change.summary || '(no summary)'}`);
  if (result.change.component || result.change.msn || result.change.parts.length) {
    lines.push(
      `Scope: component ${result.change.component || 'n/a'}, MSN ${result.change.msn || 'n/a'}, parts ${result.change.parts.join(', ') || 'n/a'}`,
    );
  }
  if (result.findings.length === 0) {
    lines.push('Findings: none. Every linked directive is closed or outside this change, and no linked work item is open.');
  } else {
    lines.push(`Findings (${result.counts.blocking} blocking / ${result.counts.review} review / ${result.counts.advisory} advisory):`);
    result.findings.forEach((f) => {
      const refs = f.artefacts.map((a) => a.key).join(', ');
      lines.push(`- [${f.code}] ${f.title}${refs ? ` (${refs})` : ''}`);
      lines.push(`  ${f.detail}`);
    });
  }
  const coverage = result.coverage || {};
  if (coverage.twg && coverage.twg.status && coverage.twg.status !== 'ok') {
    lines.push(
      `Evidence coverage: Teamwork Graph ${coverage.twg.status}${coverage.twg.reason ? ` — ${coverage.twg.reason}` : ''}. Cross-project links and Confluence pages may be missing.`,
    );
  }
  lines.push(`Fingerprint: ${result.fingerprint.slice(0, 16)}`);
  return lines.join('\n');
}
