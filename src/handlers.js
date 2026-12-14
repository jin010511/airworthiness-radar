import { toChange, toDirective, linkedWorkItems, toWorkItemFromGraph } from './domain/model.js';
import { evaluate } from './domain/rules.js';
import { boardSummary, toCsv, toAgentText } from './domain/report.js';
import {
  changesJql,
  directivesJql,
  issueJql,
  jiraWorkItemAri,
  assertIssueKey,
  assertProjectKey,
  ISSUE_FIELDS,
} from './domain/jql.js';
import { isIsoDate, todayIso } from './domain/dates.js';

/**
 * All handlers, wired through injected services so they can be exercised end to
 * end against fake Jira / Teamwork Graph / storage in tests, without a Forge
 * runtime.
 *
 * services:
 *   jira.search(jql, fields) -> issues[]
 *   jira.addComment(issueKey, text) -> void
 *   twg.enabled -> boolean
 *   twg.hierarchy(issueAri, kinds[]) -> graph nodes
 *   store.get(key) / store.set(key, value)
 *   clock.now() -> Date
 */
export function createHandlers(services) {
  const jira = services.jira;
  const twg = services.twg || { enabled: false };
  const store = services.store;
  const clock = services.clock || { now: () => new Date() };

  function releaseDateOf(value) {
    if (value === undefined || value === null || value === '') return todayIso(clock.now());
    if (!isIsoDate(value)) {
      throw new Error(`Release date "${value}" is not a calendar date (YYYY-MM-DD).`);
    }
    return value;
  }

  async function loadDirectives(projectKey) {
    const issues = await jira.search(directivesJql(projectKey), ISSUE_FIELDS);
    return (issues || []).map(toDirective);
  }

  async function loadChangeIssue(issueKey) {
    assertIssueKey(issueKey);
    const issues = await jira.search(issueJql(issueKey), ISSUE_FIELDS);
    if (!issues || issues.length === 0) {
      throw new Error(`Issue ${issueKey} was not found, or you do not have permission to read it.`);
    }
    return issues[0];
  }

  /** Evaluate one change from Jira data, returning both the result and its inputs. */
  function assessChange(changeIssue, directives, releaseDate, coverage) {
    const change = toChange(changeIssue);
    const directiveByKey = {};
    directives.forEach((directive) => {
      directiveByKey[directive.key] = directive;
    });

    const linkedDirectives = [];
    const workItems = [];
    const seenDirective = {};

    linkedWorkItems(changeIssue).forEach((link) => {
      if (directiveByKey[link.key]) {
        if (!seenDirective[link.key]) {
          seenDirective[link.key] = true;
          linkedDirectives.push(directiveByKey[link.key]);
        }
        return;
      }
      workItems.push(link);
    });

    const result = evaluate({
      change,
      directives: linkedDirectives,
      workItems,
      pages: [],
      releaseDate,
      coverage,
    });
    return { result, change, directives: linkedDirectives, workItems };
  }

  async function twgEvidence(changeIssue, cloudId) {
    const coverage = { jira: true, twg: { status: 'ok' } };
    const workItems = [];
    const pages = [];
    if (!twg.enabled) {
      coverage.twg = {
        status: 'unavailable',
        reason: 'Teamwork Graph access is not configured for this installation',
      };
      return { workItems, pages, coverage };
    }
    try {
      if (!cloudId) throw new Error('cloud context is missing, so the work item ARI cannot be built');
      const ari = jiraWorkItemAri(cloudId, changeIssue.id);
      const blockedBy = (await twg.hierarchy(ari, ['BLOCKED_BY'])) || [];
      const linked = (await twg.hierarchy(ari, ['LINKED'])) || [];
      blockedBy.forEach((node) => {
        if (node && node.key) workItems.push(toWorkItemFromGraph(node, 'blocked_by'));
      });
      linked.forEach((node) => {
        if (!node) return;
        if (node.__typename === 'ConfluencePage') {
          pages.push({ key: node.id, id: node.id, title: node.title || '' });
          return;
        }
        if (node.key) workItems.push(toWorkItemFromGraph(node, 'linked'));
      });
      coverage.twg = { status: 'ok', blockedBy: blockedBy.length, linked: linked.length };
    } catch (error) {
      coverage.twg = { status: 'error', reason: error.message };
    }
    return { workItems, pages, coverage };
  }

  async function getBoard(payload) {
    const projectKey = assertProjectKey(payload.projectKey);
    const releaseDate = releaseDateOf(payload.releaseDate);
    const coverage = { jira: true, twg: { status: 'skipped', reason: 'board uses Jira links only' } };

    const changeIssues = await jira.search(changesJql(projectKey), ISSUE_FIELDS);
    const directives = await loadDirectives(projectKey);
    const results = (changeIssues || []).map(
      (issue) => assessChange(issue, directives, releaseDate, coverage).result,
    );

    return {
      ok: true,
      projectKey,
      releaseDate,
      summary: boardSummary(results),
      directivesLoaded: directives.length,
      changesLoaded: (changeIssues || []).length,
      results,
    };
  }

  async function getVerdict(payload) {
    const issueKey = assertIssueKey(payload.issueKey);
    const changeIssue = await loadChangeIssue(issueKey);
    const projectKey = assertProjectKey(payload.projectKey || issueKey.split('-')[0]);
    const releaseDate = releaseDateOf(payload.releaseDate);
    const directives = await loadDirectives(projectKey);

    const baseCoverage = { jira: true, twg: { status: 'skipped', reason: 'deep check disabled' } };
    const base = assessChange(changeIssue, directives, releaseDate, baseCoverage);

    let result = base.result;
    if (payload.deep !== false) {
      const extra = await twgEvidence(changeIssue, payload.cloudId);
      const known = {};
      base.result.evidence.workItems.forEach((key) => {
        known[key] = true;
      });
      base.result.evidence.directives.forEach((key) => {
        known[key] = true;
      });
      const mergedWorkItems = base.workItems.concat(
        extra.workItems.filter((item) => !known[item.key]),
      );
      result = evaluate({
        change: base.change,
        directives: base.directives,
        workItems: mergedWorkItems,
        pages: extra.pages,
        releaseDate,
        coverage: extra.coverage,
      });
    }

    return Object.assign({ ok: true, projectKey, releaseDate }, result);
  }

  async function saveBaseline(payload) {
    const board = await getBoard(payload);
    const key = `baseline:${board.projectKey}`;
    const previous = await store.get(key);
    const previousFingerprints = (previous && previous.fingerprints) || {};
    const fingerprints = {};
    const changed = [];
    board.results.forEach((result) => {
      fingerprints[result.change.key] = result.fingerprint;
      if (previousFingerprints[result.change.key] !== result.fingerprint) {
        changed.push({
          change: result.change.key,
          from: previousFingerprints[result.change.key] || null,
          to: result.fingerprint,
          verdict: result.verdict,
        });
      }
    });
    const snapshot = {
      projectKey: board.projectKey,
      releaseDate: board.releaseDate,
      savedAt: new Date(clock.now()).toISOString(),
      summary: board.summary,
      fingerprints,
    };
    await store.set(key, snapshot);
    return {
      ok: true,
      savedAt: snapshot.savedAt,
      releaseDate: snapshot.releaseDate,
      changesSinceBaseline: changed,
      summary: board.summary,
    };
  }

  async function exportCsv(payload) {
    const board = await getBoard(payload);
    return {
      ok: true,
      filename: `airworthiness-${board.projectKey}-${board.releaseDate}.csv`,
      csv: toCsv(board.results),
      summary: board.summary,
    };
  }

  async function recordDecision(payload) {
    const issueKey = assertIssueKey(payload.issueKey);
    const decision = String(payload.decision || '').toLowerCase();
    if (decision !== 'released' && decision !== 'held') {
      throw new Error('Decision must be "released" or "held".');
    }
    const note = (payload.note || '').toString().trim();
    const verdict = await getVerdict({
      issueKey,
      releaseDate: payload.releaseDate,
      cloudId: payload.cloudId,
    });

    if (decision === 'released' && verdict.verdict === 'BLOCKED' && note.length === 0) {
      const codes = verdict.findings
        .filter((f) => f.severity === 'blocking')
        .map((f) => f.code)
        .join(', ');
      throw new Error(
        `Cannot record a release for ${issueKey}: the gate returned BLOCKED (${codes}). ` +
          'Record it as held, or add a note explaining the override.',
      );
    }

    const at = new Date(clock.now()).toISOString();
    const key = `audit:${issueKey}`;
    const existing = (await store.get(key)) || [];
    const entry = {
      at,
      issueKey,
      decision,
      verdict: verdict.verdict,
      findings: verdict.findings.map((f) => f.code),
      fingerprint: verdict.fingerprint,
      releaseDate: verdict.releaseDate,
      note,
      by: payload.accountId || null,
    };
    await store.set(key, existing.concat([entry]).slice(-50));

    const comment = [
      `Airworthiness Radar recorded: ${decision.toUpperCase()} (verdict ${verdict.verdict})`,
      `Release date: ${verdict.releaseDate}`,
      `Findings: ${verdict.findings.map((f) => f.code).join(', ') || 'none'}`,
      `Fingerprint: ${verdict.fingerprint.slice(0, 16)}`,
      note ? `Note: ${note}` : null,
    ]
      .filter(Boolean)
      .join('\n');
    if (jira.addComment) await jira.addComment(issueKey, comment);

    return { ok: true, entry, comment };
  }

  // The invocation shape reaches a resolver differently depending on how it was
  // called: { payload } from the Forge runtime, the payload itself, or the payload
  // as a JSON string. Accept all three - reading only one silently ran getBoard
  // for every button.
  function readPayload(envelope) {
    const candidates = [envelope.payload, envelope];
    for (const candidate of candidates) {
      if (candidate && typeof candidate === 'object' && typeof candidate.action === 'string') return candidate;
    }
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(candidate);
          if (parsed && typeof parsed === 'object') return parsed;
        } catch (error) {
          return envelope;
        }
      }
    }
    return envelope.payload && typeof envelope.payload === 'object' ? envelope.payload : envelope;
  }

  async function resolver(request) {
    // Forge passes { payload, context } to a resolver, but a UI Kit invocation
    // can arrive with the payload fields at the top level. Accept both shapes:
    // reading only .payload silently turned every action into getBoard.
    const envelope = request && typeof request === 'object' ? request : {};
    const payload = readPayload(envelope);
    const context = envelope.context || {};
    const ext = context.extension || {};
    const contextProjectKey = (ext.project && ext.project.key) || (ext.space && ext.space.key);
    const merged = Object.assign(
      {},
      contextProjectKey ? { projectKey: contextProjectKey } : {},
      payload,
    );
    const action = merged.action || 'getBoard';
    try {
      switch (action) {
        case 'getBoard':
          return await getBoard(merged);
        case 'getVerdict':
          return await getVerdict(Object.assign({ cloudId: context.cloudId }, merged));
        case 'saveBaseline':
          return await saveBaseline(merged);
        case 'exportCsv':
          return await exportCsv(merged);
        case 'recordDecision':
          return await recordDecision(
            Object.assign({ accountId: context.accountId, cloudId: context.cloudId }, merged),
          );
        default:
          return { ok: false, error: `Unknown action "${action}".` };
      }
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  // ---- Rovo agent actions and MCP tools ------------------------------------

  function issueKeyFromPayload(payload) {
    if (payload.issueKey) return String(payload.issueKey);
    const jiraContext = (payload.context || {}).jira;
    if (jiraContext) {
      if (typeof jiraContext === 'string') return jiraContext;
      if (jiraContext.key) return String(jiraContext.key);
      if (jiraContext.issueKey) return String(jiraContext.issueKey);
    }
    throw new Error('An issue key is required, for example ENG-142.');
  }

  async function actionImpact(request) {
    try {
      const payload = (request && request.payload) || {};
      const context = (request && request.context) || {};
      const jiraContext = (payload.context || {}).jira || {};
      const issueKey = issueKeyFromPayload(payload);
      const result = await getVerdict({
        issueKey,
        releaseDate: payload.releaseDate,
        cloudId: jiraContext.cloudId || context.cloudId,
      });
      return {
        ok: true,
        issueKey,
        verdict: result.verdict,
        text: toAgentText(result),
        findings: result.findings.map((f) => ({
          code: f.code,
          severity: f.severity,
          title: f.title,
          detail: f.detail,
          artefacts: f.artefacts.map((a) => a.key),
        })),
        evidence: result.evidence,
        coverage: result.coverage,
        fingerprint: result.fingerprint,
      };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  async function actionBlockedReleases(request) {
    try {
      const payload = (request && request.payload) || {};
      const board = await getBoard({
        projectKey: payload.projectKey,
        releaseDate: payload.releaseDate,
      });
      const blocked = board.results.filter((r) => r.verdict === 'BLOCKED');
      const review = board.results.filter((r) => r.verdict === 'REVIEW');
      const lines = [
        `${board.projectKey}: ${board.summary.blocked} blocked, ${board.summary.review} needing review, ` +
          `${board.summary.cleared} cleared for a release on ${board.releaseDate}.`,
      ];
      blocked.concat(review).forEach((result) => {
        lines.push(`- ${result.change.key} ${result.verdict}: ${result.findings.map((f) => f.code).join(', ')}`);
      });
      return {
        ok: true,
        projectKey: board.projectKey,
        releaseDate: board.releaseDate,
        summary: board.summary,
        text: lines.join('\n'),
        blocked: blocked.map((r) => ({ change: r.change.key, codes: r.findings.map((f) => f.code) })),
        review: review.map((r) => ({ change: r.change.key, codes: r.findings.map((f) => f.code) })),
      };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  async function actionRecordDecision(request) {
    try {
      const payload = (request && request.payload) || {};
      const context = (request && request.context) || {};
      const jiraContext = (payload.context || {}).jira || {};
      return await recordDecision({
        issueKey: issueKeyFromPayload(payload),
        decision: payload.decision,
        note: payload.note,
        releaseDate: payload.releaseDate,
        accountId: context.accountId,
        cloudId: jiraContext.cloudId || context.cloudId,
      });
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  return {
    resolver,
    getBoard,
    getVerdict,
    saveBaseline,
    exportCsv,
    recordDecision,
    actionImpact,
    actionBlockedReleases,
    actionRecordDecision,
  };
}
