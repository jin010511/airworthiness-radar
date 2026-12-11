import React, { useCallback, useEffect, useState } from 'react';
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

function VerdictLozenge({ verdict }) {
  return <Lozenge appearance={VERDICT_APPEARANCE[verdict] || 'default'}>{verdict}</Lozenge>;
}

function FindingRow({ finding }) {
  const refs = finding.artefacts.map((artefact) => artefact.key).join(', ');
  return (
    <Box padding="space.100">
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance={finding.severity === 'blocking' ? 'removed' : finding.severity === 'review' ? 'moved' : 'default'}>
            {finding.severity}
          </Lozenge>
          <Text weight="medium">{finding.title}</Text>
          <Code>{finding.code}</Code>
        </Inline>
        <Text size="small">{finding.detail}</Text>
        {refs ? <Text size="small" color="color.text.subtlest">Evidence: {refs} · rule {finding.rule}</Text> : null}
      </Stack>
    </Box>
  );
}

function ChangeRow({ result, onSelect, expanded }) {
  return (
    <Box padding="space.100">
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Inline space="space.100" alignBlock="center">
            <VerdictLozenge verdict={result.verdict} />
            <Link href={result.change.url} openNewTab>
              {result.change.key}
            </Link>
            <Text>{result.change.summary}</Text>
          </Inline>
          <Inline space="space.100" alignBlock="center">
            {result.counts.blocking > 0 ? <Badge>{`${result.counts.blocking} blocking`}</Badge> : null}
            {result.counts.review > 0 ? <Badge>{`${result.counts.review} review`}</Badge> : null}
            {result.counts.advisory > 0 ? <Badge>{`${result.counts.advisory} advisory`}</Badge> : null}
            <Button appearance="subtle" onClick={() => onSelect(result.change.key)}>
              {expanded ? 'Hide' : 'Details'}
            </Button>
          </Inline>
        </Inline>
        {result.change.msn || result.change.component ? (
          <Text size="small" color="color.text.subtlest">
            {[result.change.component ? `Component ${result.change.component}` : null, result.change.msn ? `MSN ${result.change.msn}` : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        ) : null}
        {expanded ? (
          <Stack space="space.050">
            {result.findings.length === 0 ? (
              <Text size="small">No findings. Every linked directive is closed or out of scope.</Text>
            ) : (
              result.findings.map((finding) => (
                <FindingRow key={`${result.change.key}-${finding.code}-${finding.title}`} finding={finding} />
              ))
            )}
            <Text size="small" color="color.text.subtlest">
              Fingerprint {result.fingerprint.slice(0, 16)} · directives {result.evidence.directives.join(', ') || 'none'} ·
              work items {result.evidence.workItems.join(', ') || 'none'}
            </Text>
          </Stack>
        ) : null}
      </Stack>
    </Box>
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
      <Stack space="space.200">
        <Inline space="space.200" alignBlock="center" spread="space-between">
          <Stack space="space.050">
            <Heading size="medium">Airworthiness Radar</Heading>
            <Text size="small">
              {board.projectKey} · release planned for {board.releaseDate} · {board.changesLoaded} change(s),{' '}
              {board.directivesLoaded} directive(s) in scope
            </Text>
          </Stack>
          <Inline space="space.100" alignBlock="center">
            <Textfield
              name="releaseDate"
              placeholder="YYYY-MM-DD"
              value={releaseDate}
              onChange={(event) => setReleaseDate(event.target.value)}
            />
            <Button appearance="primary" onClick={load} isDisabled={busy}>
              Run gate
            </Button>
            <Button onClick={saveBaseline} isDisabled={busy}>
              Save baseline
            </Button>
            <Button onClick={exportCsv} isDisabled={busy}>
              Export CSV
            </Button>
          </Inline>
        </Inline>

        <Inline space="space.200" alignBlock="center">
          <Inline space="space.100" alignBlock="center">
            <VerdictLozenge verdict="BLOCKED" />
            <Text>{`${board.summary.blocked} blocked`}</Text>
          </Inline>
          <Inline space="space.100" alignBlock="center">
            <VerdictLozenge verdict="REVIEW" />
            <Text>{`${board.summary.review} to review`}</Text>
          </Inline>
          <Inline space="space.100" alignBlock="center">
            <VerdictLozenge verdict="CLEARED" />
            <Text>{`${board.summary.cleared} cleared`}</Text>
          </Inline>
        </Inline>

        {notice ? (
          <SectionMessage appearance="success" title="Baseline">
            <Text>{notice}</Text>
          </SectionMessage>
        ) : null}

        {board.results.length === 0 ? (
          <EmptyState header="No changes in scope" description="Label an issue airworthiness-change to put it behind the gate." />
        ) : (
          <Stack space="space.0">
            {board.results.map((result) => (
              <ChangeRow
                key={result.change.key}
                result={result}
                expanded={expanded === result.change.key}
                onSelect={(key) => setExpanded(expanded === key ? null : key)}
              />
            ))}
          </Stack>
        )}

        {csv ? (
          <SectionMessage appearance="info" title={`Export ${csv.filename}`}>
            <Stack space="space.100">
              <Text size="small">Copy this into a spreadsheet. The audit fingerprint of each row is truncated to 16 characters.</Text>
              <Code>{csv.text}</Code>
            </Stack>
          </SectionMessage>
        ) : null}
      </Stack>
    </Box>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <AirworthinessRadarPage />
  </React.StrictMode>,
);
