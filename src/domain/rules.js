import { daysBetween } from './dates.js';
import { fingerprint } from './canonical.js';
import { applicability, formatMsn } from './model.js';

/**
 * The release gate, as explicit rules.
 *
 * Every finding carries a stable code. Judges, engineers and the Rovo agent all
 * read the codes, not the prose, so the wording of a finding can change without
 * changing a decision that was recorded earlier.
 */

export const DUE_SOON_DAYS = 14;

const SEVERITY_RANK = { blocking: 3, review: 2, advisory: 1 };

function finding(code, severity, title, detail, artefacts, rule) {
  return { code, severity, title, detail, artefacts, rule };
}

function directiveRef(directive) {
  return {
    type: 'directive',
    key: directive.key,
    summary: directive.summary,
    adNumber: directive.adNumber,
    url: directive.url,
  };
}

function workItemRef(item) {
  return { type: 'workItem', key: item.key, summary: item.summary, url: item.url };
}

function directiveFindings(change, directives, releaseDate) {
  const findings = [];
  let applicableCount = 0;

  directives.forEach((directive) => {
    const label = directive.adNumber || directive.key;
    const app = applicability(directive, change);

    if (app.state === 'unknown') {
      findings.push(
        finding(
          'AD_APPLICABILITY_UNKNOWN',
          'review',
          `Cannot tell whether ${label} applies`,
          `${app.reason}. Add \`msn:\` or \`parts:\` to the change description so the gate can decide instead of guessing.`,
          [directiveRef(directive)],
          'R4',
        ),
      );
      return;
    }
    if (app.state !== 'applies') return;
    applicableCount += 1;

    if (directive.directiveClass === 'recommended') {
      if (!directive.done) {
        findings.push(
          finding(
            'SB_OPEN',
            'advisory',
            `${label} is a recommended bulletin and is still open`,
            `${app.reason}. Not a release blocker, but it belongs in the release note.`,
            [directiveRef(directive)],
            'R7',
          ),
        );
      }
      return;
    }

    if (directive.done) return;

    if (!directive.due) {
      findings.push(
        finding(
          'AD_EVIDENCE_MISSING',
          'review',
          `${label} has no compliance due date`,
          `The directive applies (${app.reason}) and is open, but no \`due:\` was found, so neither overdue nor on-time can be claimed.`,
          [directiveRef(directive)],
          'R2',
        ),
      );
      return;
    }

    const days = daysBetween(releaseDate, directive.due);
    if (days === null) {
      findings.push(
        finding(
          'AD_EVIDENCE_MISSING',
          'review',
          `${label} has an unreadable compliance due date`,
          `Due date "${directive.due}" is not a calendar date, so the gate cannot compare it with the release date ${releaseDate}.`,
          [directiveRef(directive)],
          'R2',
        ),
      );
      return;
    }

    if (days < 0) {
      findings.push(
        finding(
          'AD_OVERDUE',
          'blocking',
          `${label} is overdue`,
          `Mandatory compliance was due ${directive.due}, ${Math.abs(days)} day(s) before the planned release on ${releaseDate}. ${app.reason}.`,
          [directiveRef(directive)],
          'R1',
        ),
      );
    } else if (days <= DUE_SOON_DAYS) {
      findings.push(
        finding(
          'AD_DUE_SOON',
          'advisory',
          `${label} falls due ${directive.due}`,
          `${days} day(s) after the planned release. Release is allowed, but the aircraft will hit this directive inside the compliance window. ${app.reason}.`,
          [directiveRef(directive)],
          'R3',
        ),
      );
    }
  });

  return { findings, applicableCount };
}

function workItemFindings(workItems) {
  const findings = [];
  workItems.forEach((item) => {
    const open = item.statusCategory !== 'done';
    if (!open) return;
    if (item.linkKind === 'blocked_by') {
      findings.push(
        finding(
          'OPEN_BLOCKER',
          'blocking',
          `${item.key} blocks this change and is still ${item.statusName || 'open'}`,
          `The change cannot be released while a work item it depends on is open. Link: ${item.linkType}.`,
          [workItemRef(item)],
          'R5',
        ),
      );
      return;
    }
    if (item.linkKind === 'blocks') {
      findings.push(
        finding(
          'DOWNSTREAM_OPEN',
          'advisory',
          `${item.key} depends on this change and is still ${item.statusName || 'open'}`,
          'Releasing now starts a downstream item that is not ready. Check whether that is intended.',
          [workItemRef(item)],
          'R6',
        ),
      );
    }
  });
  return findings;
}

function changeFindings(change, directives) {
  const findings = [];
  if (!change.approved) {
    findings.push(
      finding(
        'CHANGE_NOT_APPROVED',
        'review',
        `Change status is "${change.statusName || 'unknown'}", not approved`,
        'A change is released only from an approved state. Move it through review first, or record the decision with an explicit note.',
        [{ type: 'change', key: change.key, summary: change.summary, url: change.url }],
        'R8',
      ),
    );
  }
  if (directives.length === 0) {
    findings.push(
      finding(
        'AD_NOT_LINKED',
        'advisory',
        'No airworthiness directive is linked to this change',
        'The gate could not check applicability at all. Link the directive issues this change touches, or confirm in the decision note that none applies.',
        [{ type: 'change', key: change.key, summary: change.summary, url: change.url }],
        'R9',
      ),
    );
  }
  return findings;
}

function verdictOf(findings) {
  const counts = { blocking: 0, review: 0, advisory: 0 };
  findings.forEach((item) => {
    counts[item.severity] = (counts[item.severity] || 0) + 1;
  });
  if (counts.blocking > 0) return { verdict: 'BLOCKED', counts };
  if (counts.review > 0) return { verdict: 'REVIEW', counts };
  return { verdict: 'CLEARED', counts };
}

/**
 * @param {object} input
 * @param {object} input.change normalised change (see model.toChange)
 * @param {object[]} [input.directives] normalised directives linked to the change
 * @param {object[]} [input.workItems] linked work items
 * @param {object[]} [input.pages] Confluence pages linked in Teamwork Graph (evidence only)
 * @param {string} input.releaseDate ISO date the release is planned for
 * @param {object} [input.coverage] which sources answered
 */
export function evaluate(input) {
  const change = input.change;
  const directives = input.directives || [];
  const workItems = input.workItems || [];
  const pages = input.pages || [];
  const releaseDate = input.releaseDate;

  const directiveResult = directiveFindings(change, directives, releaseDate);
  const findings = []
    .concat(directiveResult.findings)
    .concat(workItemFindings(workItems))
    .concat(changeFindings(change, directives));

  findings.sort((a, b) => {
    const bySeverity = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (bySeverity !== 0) return bySeverity;
    return a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
  });

  const { verdict, counts } = verdictOf(findings);

  const evidence = {
    directives: directives.map((d) => d.key),
    workItems: workItems.map((w) => w.key),
    pages: pages.map((p) => p.key || p.id),
  };

  const result = {
    change: {
      key: change.key,
      summary: change.summary,
      url: change.url,
      component: change.component || null,
      msn: change.msn ? formatMsn(change.msn) : null,
      parts: change.parts || [],
      statusName: change.statusName,
    },
    releaseDate,
    verdict,
    counts,
    findings,
    evidence,
    appliedDirectives: directiveResult.applicableCount,
    coverage: input.coverage || {},
  };
  result.fingerprint = fingerprint({
    change: result.change,
    releaseDate,
    verdict,
    findings: findings.map((f) => ({ code: f.code, severity: f.severity, artefacts: f.artefacts.map((a) => a.key) })),
    appliedDirectives: result.appliedDirectives,
  });
  return result;
}

/** Worst verdict of a set of results, used for the board headline. */
export function worstVerdict(results) {
  const order = ['BLOCKED', 'REVIEW', 'CLEARED'];
  let worst = 'CLEARED';
  results.forEach((result) => {
    if (order.indexOf(result.verdict) < order.indexOf(worst)) worst = result.verdict;
  });
  return worst;
}
