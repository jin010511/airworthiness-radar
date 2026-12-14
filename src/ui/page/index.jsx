import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { invoke, view } from '@forge/bridge';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Code,
  EmptyState,
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  Textfield,
  useProductContext,
} from '@forge/react';

const VERDICT_APPEARANCE = { BLOCKED: 'removed', REVIEW: 'moved', CLEARED: 'success' };

const SEVERITY_APPEARANCE = { blocking: 'removed', review: 'moved', advisory: 'default' };

const GROUPS = [
  {
    verdict: 'BLOCKED',
    title: 'Blocked',
    note: 'An applicable mandatory directive is overdue, or a work item that blocks the change is still open.',
  },
  {
    verdict: 'REVIEW',
    title: 'Needs a decision',
    note: 'The gate cannot decide this one: a field the rule needs is missing, so nothing is silently passed.',
  },
  {
    verdict: 'CLEARED',
    title: 'Cleared',
    note: 'Nothing blocking. Advisory findings are listed so the engineer still sees what is coming.',
  },
];

function VerdictLozenge({ verdict }) {
  return <Lozenge appearance={VERDICT_APPEARANCE[verdict] || 'default'}>{verdict}</Lozenge>;
}

function FindingRow({ finding }) {
  const refs = finding.artefacts.map((artefact) => artefact.key).join(', ');
  return (
    <Box padding="space.075">
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance={SEVERITY_APPEARANCE[finding.severity] || 'default'}>{finding.severity}</Lozenge>
          <Text weight="medium">{finding.title}</Text>
          <Code>{finding.code}</Code>
        </Inline>
        <Text size="small">{finding.detail}</Text>
        {refs ? (
          <Text size="small" color="color.text.subtlest">
            Evidence: {refs} · rule {finding.rule}
          </Text>
        ) : null}
      </Stack>
    </Box>
  );
}

function ChangeCard({ result, onSelect, expanded }) {
  const scope = [result.change.component ? `Component ${result.change.component}` : null, result.change.msn ? `MSN ${result.change.msn}` : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <Box padding="space.150" backgroundColor="elevation.surface.raised">
      <Stack space="space.100">
        <Inline space="space.150" alignBlock="center" spread="space-between">
          <Inline space="space.100" alignBlock="center">
            <Link href={result.change.url} openNewTab>
              {result.change.key}
            </Link>
            <Text weight="medium">{result.change.summary}</Text>
          </Inline>
          <Inline space="space.100" alignBlock="center">
            {result.counts.blocking > 0 ? <Badge appearance="important">{result.counts.blocking}</Badge> : null}
            {result.counts.blocking > 0 ? (
              <Text size="small" color="color.text.subtlest">
                blocking
              </Text>
            ) : null}
            {result.counts.review > 0 ? <Badge appearance="added">{result.counts.review}</Badge> : null}
            {result.counts.review > 0 ? (
              <Text size="small" color="color.text.subtlest">
                review
              </Text>
            ) : null}
            {result.counts.advisory > 0 ? <Text size="small" color="color.text.subtlest">{`${result.counts.advisory} advisory`}</Text> : null}
            <Button appearance="subtle" onClick={() => onSelect(result.change.key)}>
              {expanded ? 'Hide findings' : 'Findings'}
            </Button>
          </Inline>
        </Inline>

        {scope ? (
          <Text size="small" color="color.text.subtlest">
            {scope}
          </Text>
        ) : (
          <Text size="small" color="color.text.subtlest">
            Scope not stated on the change
          </Text>
        )}

        {expanded ? (
          <Stack space="space.075">
            {result.findings.length === 0 ? (
              <Text size="small">No findings. Every linked directive is closed or out of scope.</Text>
            ) : (
              result.findings.map((finding) => (
                <FindingRow key={`${result.change.key}-${finding.code}-${finding.title}`} finding={finding} />
              ))
            )}
            <Text size="small" color="color.text.subtlest">
              Fingerprint {result.fingerprint.slice(0, 16)} · directives {result.evidence.directives.join(', ') || 'none'} · work items{' '}
              {result.evidence.workItems.join(', ') || 'none'}
            </Text>
          </Stack>
        ) : null}
      </Stack>
    </Box>
  );
}

function StatCell({ verdict, count, label }) {
  return (
    <Inline space="space.100" alignBlock="center">
      <Heading size="medium">{String(count)}</Heading>
      <Stack space="space.0">
        <VerdictLozenge verdict={verdict} />
        <Text size="small" color="color.text.subtlest">
          {label}
        </Text>
      </Stack>
    </Inline>
  );
}

export default function AirworthinessRadarPage() {
  const productContext = useProductContext();
  const [fallbackContext, setFallbackContext] = useState(null);
  const context = productContext || fallbackContext;
  const projectKey = context?.extension?.project?.key || context?.extension?.space?.key;
  const [releaseDate, setReleaseDate] = useState('');
  const [board, setBoard] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [notice, setNotice] = useState(null);
  const [csv, setCsv] = useState(null);

  useEffect(() => {
    if (!productContext) {
      view.getContext().then(setFallbackContext).catch((cause) => setError(String(cause)));
    }
  }, [productContext]);

  const load = useCallback(async () => {
    if (!projectKey) return;
    setBusy(true);
    setError(null);
    const payload = { action: 'getBoard', projectKey };
    if (releaseDate) payload.releaseDate = releaseDate;
    const response = await invoke('resolver', payload);
    setBusy(false);
    if (!response || response.ok === false) {
      setError((response && response.error) || 'The board could not be loaded.');
      setBoard(null);
      return;
    }
    setBoard(response);
  }, [projectKey, releaseDate]);

  useEffect(() => {
    load();
  }, [load]);

  const saveBaseline = async () => {
    setBusy(true);
    setNotice(null);
    const payload = { action: 'saveBaseline', projectKey };
    if (releaseDate) payload.releaseDate = releaseDate;
    const response = await invoke('resolver', payload);
    setBusy(false);
    if (!response || response.ok === false) {
      setError((response && response.error) || 'The baseline could not be saved.');
      return;
    }
    setNotice(
      `Baseline saved at ${response.savedAt} for a release on ${response.releaseDate}. ` +
        `${response.changesSinceBaseline.length} change(s) differ from the previous baseline.`,
    );
  };

  const exportCsv = async () => {
    setBusy(true);
    const payload = { action: 'exportCsv', projectKey };
    if (releaseDate) payload.releaseDate = releaseDate;
    const response = await invoke('resolver', payload);
    setBusy(false);
    if (!response || response.ok === false) {
      setError((response && response.error) || 'The export failed.');
      return;
    }
    setCsv({ filename: response.filename, text: response.csv });
  };

  const grouped = useMemo(() => {
    const byVerdict = new Map(GROUPS.map((group) => [group.verdict, []]));
    (board?.results || []).forEach((result) => {
      if (!byVerdict.has(result.verdict)) byVerdict.set(result.verdict, []);
      byVerdict.get(result.verdict).push(result);
    });
    return byVerdict;
  }, [board]);

  if (error) {
    return (
      <Box padding="space.200">
        <SectionMessage appearance="error" title="Airworthiness Radar">
          <Text>{error}</Text>
        </SectionMessage>
      </Box>
    );
  }

  if (!board) {
    return (
      <Box padding="space.400">
        <Spinner size="large" label="Loading airworthiness data" />
      </Box>
    );
  }

  return (
    <Box padding="space.200">
      <Stack space="space.300">
        <Stack space="space.075">
          <Heading size="large">Airworthiness Radar</Heading>
          <Text>
            {`Release gate for ${board.projectKey} · release date ${board.releaseDate} · ${board.changesLoaded} change(s) and ${board.directivesLoaded} directive(s) in scope`}
          </Text>
          <Text size="small" color="color.text.subtlest">
            One question per engineering change: can this be released, and what has to happen first? A change is cleared only when no
            applicable mandatory directive is overdue and no blocking work item is still open.
          </Text>
        </Stack>

        <Box padding="space.150" backgroundColor="elevation.surface.sunken">
          <Inline space="space.200" alignBlock="center" spread="space-between">
            <Inline space="space.100" alignBlock="center">
              <Textfield
                name="releaseDate"
                placeholder="Release date (YYYY-MM-DD)"
                value={releaseDate}
                onChange={(event) => setReleaseDate(event.target.value)}
              />
              <Button appearance="primary" onClick={load} isDisabled={busy}>
                Run gate
              </Button>
            </Inline>
            <Inline space="space.100" alignBlock="center">
              <Button appearance="subtle" onClick={saveBaseline} isDisabled={busy}>
                Save baseline
              </Button>
              <Button appearance="subtle" onClick={exportCsv} isDisabled={busy}>
                Export CSV
              </Button>
            </Inline>
          </Inline>
        </Box>

        <Inline space="space.400" alignBlock="center">
          <StatCell verdict="BLOCKED" count={board.summary.blocked} label="must not be released" />
          <StatCell verdict="REVIEW" count={board.summary.review} label="need a human decision" />
          <StatCell verdict="CLEARED" count={board.summary.cleared} label="ready to release" />
        </Inline>

        {notice ? (
          <SectionMessage appearance="confirmation" title="Baseline">
            <Text>{notice}</Text>
          </SectionMessage>
        ) : null}

        {board.results.length === 0 ? (
          <EmptyState
            header="No changes in scope"
            description="Label an issue airworthiness-change, and a directive airworthiness-directive, to put a project behind the gate. The seeding script in the repository creates a complete example."
          />
        ) : (
          GROUPS.map((group) => {
            const rows = grouped.get(group.verdict) || [];
            if (rows.length === 0) return null;
            return (
              <Stack key={group.verdict} space="space.100">
                <Stack space="space.025">
                  <Inline space="space.100" alignBlock="center">
                    <VerdictLozenge verdict={group.verdict} />
                    <Heading size="small">{`${group.title} · ${rows.length}`}</Heading>
                  </Inline>
                  <Text size="small" color="color.text.subtlest">
                    {group.note}
                  </Text>
                </Stack>
                <Stack space="space.075">
                  {rows.map((result) => (
                    <ChangeCard
                      key={result.change.key}
                      result={result}
                      expanded={expanded === result.change.key}
                      onSelect={(key) => setExpanded(expanded === key ? null : key)}
                    />
                  ))}
                </Stack>
              </Stack>
            );
          })
        )}

        {csv ? (
          <SectionMessage appearance="info" title={`Export ${csv.filename}`}>
            <Stack space="space.100">
              <Text size="small">Copy this into a spreadsheet. The audit fingerprint of each row is truncated to 16 characters.</Text>
              <Code>{csv.text}</Code>
            </Stack>
          </SectionMessage>
        ) : null}

        <Text size="small" color="color.text.subtlest">
          Verdicts are deterministic: the same change and directive set always produce the same fingerprint, so a release record can be
          re-checked months later. The app does not certify airworthiness; it shows the evidence a licensed engineer needs to approve it.
        </Text>
      </Stack>
    </Box>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <AirworthinessRadarPage />
  </React.StrictMode>,
);
