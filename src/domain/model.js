import { adfToPlain } from './adf.js';
import { parseAirworthinessBlock, msnInRange } from './meta.js';

/** Statuses a change must reach before it can be released, beyond "done". */
const APPROVED_STATUS_NAMES = ['approved', 'released', 'verified', 'closed', 'done'];

const DIRECTIVE_LABEL = 'airworthiness-directive';
const CHANGE_LABEL = 'airworthiness-change';

function statusOf(issue) {
  const fields = issue.fields || {};
  const status = fields.status || {};
  const category = status.statusCategory || {};
  return {
    name: (status.name || '').toString(),
    category: (category.key || 'unknown').toString().toLowerCase(),
  };
}

function labelsOf(issue) {
  const fields = issue.fields || {};
  return Array.isArray(fields.labels) ? fields.labels.map((l) => String(l)) : [];
}

function summaryOf(issue) {
  return (issue.fields && issue.fields.summary) || issue.summary || '';
}

function urlOf(issue) {
  const self = issue.self || '';
  if (self) return self.replace('/rest/api/3/issue/', '/browse/');
  return issue.webUrl || '';
}

/**
 * Normalise a Jira REST issue (or a Teamwork Graph JiraWorkItem node) into a
 * directive. `meta.found === false` means the issue carries no metadata block.
 */
export function toDirective(issue) {
  const text = adfToPlain(issue.fields ? issue.fields.description : issue.description);
  const meta = parseAirworthinessBlock(text);
  const status = statusOf(issue);
  return {
    kind: 'directive',
    key: issue.key,
    id: String(issue.id || ''),
    summary: summaryOf(issue),
    adNumber: meta.data.adNumber || null,
    directiveClass: meta.data.directiveClass || 'mandatory',
    msn: meta.data.msn || null,
    parts: meta.data.parts || [],
    due: meta.data.due || null,
    done: status.category === 'done',
    statusName: status.name,
    url: urlOf(issue),
    labels: labelsOf(issue),
    warnings: meta.warnings,
  };
}

export function toChange(issue) {
  const text = adfToPlain(issue.fields ? issue.fields.description : issue.description);
  const meta = parseAirworthinessBlock(text);
  const status = statusOf(issue);
  const statusName = status.name.toLowerCase();
  return {
    kind: 'change',
    key: issue.key,
    id: String(issue.id || ''),
    summary: summaryOf(issue),
    msn: meta.data.msn || null,
    parts: meta.data.parts || [],
    component: meta.data.component || null,
    statusName: status.name,
    statusCategory: status.category,
    approved:
      status.category === 'done' ||
      APPROVED_STATUS_NAMES.indexOf(statusName) !== -1,
    url: urlOf(issue),
    labels: labelsOf(issue),
    warnings: meta.warnings,
  };
}

/** Work item linked to a change, from Jira's issuelinks. */
export function linkedWorkItems(issue) {
  const links = (issue.fields && issue.fields.issuelinks) || [];
  const items = [];
  links.forEach((link) => {
    const type = link.type || {};
    const isBlocks = String(type.name || '').toLowerCase() === 'blocks';
    if (link.outwardIssue) {
      items.push({
        kind: 'workItem',
        linkKind: isBlocks ? 'blocks' : 'relates',
        linkType: type.name || 'Relates',
        key: link.outwardIssue.key,
        summary: summaryOf(link.outwardIssue),
        statusCategory: statusOf(link.outwardIssue).category,
        statusName: statusOf(link.outwardIssue).name,
        url: urlOf(link.outwardIssue),
      });
    }
    if (link.inwardIssue) {
      items.push({
        kind: 'workItem',
        linkKind: isBlocks ? 'blocked_by' : 'relates',
        linkType: type.name || 'Relates',
        key: link.inwardIssue.key,
        summary: summaryOf(link.inwardIssue),
        statusCategory: statusOf(link.inwardIssue).category,
        statusName: statusOf(link.inwardIssue).name,
        url: urlOf(link.inwardIssue),
      });
    }
  });
  return items;
}

/** Work item from a Teamwork Graph node; `linkKind` comes from the query that returned it. */
export function toWorkItemFromGraph(node, linkKind) {
  const status = statusOf(node);
  return {
    kind: 'workItem',
    linkKind: linkKind || 'linked',
    linkType: 'Teamwork Graph',
    key: node.key,
    summary: node.summary || node.title || '',
    statusCategory: status.category,
    statusName: status.name,
    url: node.webUrl || '',
  };
}

export function isDirectiveIssue(issue) {
  const labels = labelsOf(issue);
  if (labels.indexOf(DIRECTIVE_LABEL) !== -1) return true;
  const text = adfToPlain(issue.fields ? issue.fields.description : issue.description);
  return parseAirworthinessBlock(text).data.adNumber !== undefined;
}

/**
 * Does a mandatory/recommended directive apply to this change?
 * @returns {{state: 'applies'|'excluded'|'unknown', reason: string}}
 */
export function applicability(directive, change) {
  const hasMsn = Boolean(directive.msn);
  const hasParts = directive.parts.length > 0;

  if (!hasMsn && !hasParts) {
    return { state: 'applies', reason: 'directive has no applicability limits, so it covers the fleet' };
  }

  const changeParts = change.parts || [];
  const partHit =
    hasParts && changeParts.some((part) => directive.parts.indexOf(part) !== -1);
  if (partHit) {
    return { state: 'applies', reason: 'part number is listed on the directive' };
  }
  if (hasParts && changeParts.length > 0 && !partHit) {
    return {
      state: 'excluded',
      reason: `change touches ${changeParts.join(', ')}, directive covers ${directive.parts.join(', ')}`,
    };
  }

  if (change.msn) {
    const changeMsn = change.msn;
    if (changeMsn.from === changeMsn.to) {
      const hit = msnInRange(changeMsn.from, directive.msn);
      if (hit === true) return { state: 'applies', reason: `MSN ${changeMsn.from} is inside ${formatMsn(directive.msn)}` };
      if (hit === false && hasMsn) {
        return { state: 'excluded', reason: `MSN ${changeMsn.from} is outside ${formatMsn(directive.msn)}` };
      }
    } else if (hasMsn) {
      const overlap =
        Math.max(changeMsn.from, directive.msn.from) <= Math.min(changeMsn.to, directive.msn.to);
      if (overlap) {
        return {
          state: 'applies',
          reason: `MSN range ${formatMsn(changeMsn)} overlaps ${formatMsn(directive.msn)}`,
        };
      }
      return { state: 'excluded', reason: `MSN range ${formatMsn(changeMsn)} misses ${formatMsn(directive.msn)}` };
    }
  }

  return {
    state: 'unknown',
    reason: 'the change does not state an MSN or part number, so applicability cannot be decided',
  };
}

export function formatMsn(range) {
  if (!range) return 'n/a';
  return range.from === range.to ? String(range.from) : `${range.from}-${range.to}`;
}
