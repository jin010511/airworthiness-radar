import React, { useEffect, useState } from 'react';
import { invoke, view } from '@forge/bridge';
import ForgeReconciler, {
  Box,
  Button,
  Code,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react';

const VERDICT_APPEARANCE = { BLOCKED: 'removed', REVIEW: 'moved', CLEARED: 'success' };

export default function AirworthinessVerdictPanel() {
  const [issueKey, setIssueKey] = useState(null);
  const [verdict, setVerdict] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    view.getContext().then((context) => {
      const key = context?.extension?.issue?.key;
      setIssueKey(key || null);
      if (!key) setError('This panel needs an issue context.');
    });
  }, []);

  useEffect(() => {
    if (!issueKey) return;
    setBusy(true);
    invoke('resolver', { action: 'getVerdict', issueKey })
      .then((response) => {
        if (!response || response.ok === false) {
          setError((response && response.error) || 'The verdict could not be loaded.');
          return;
        }
        setVerdict(response);
      })
      .catch((cause) => setError(String(cause)))
      .finally(() => setBusy(false));
  }, [issueKey]);

  const record = async (decision) => {
    setBusy(true);
    const response = await invoke('resolver', {
      action: 'recordDecision',
      issueKey,
      decision,
      note: decision === 'held' ? 'Held from the issue panel.' : 'Released from the issue panel.',
    });
    setBusy(false);
    if (!response || response.ok === false) {
      setError((response && response.error) || 'The decision was not recorded.');
      return;
    }
    setVerdict((current) => (current ? { ...current, recorded: response.entry } : current));
  };

  if (error) {
    return (
      <Box padding="space.100">
        <SectionMessage appearance="error" title="Airworthiness">
          <Text size="small">{error}</Text>
        </SectionMessage>
      </Box>
    );
  }

  if (!verdict) {
    return (
      <Box padding="space.200">
        <Spinner size="medium" label="Checking airworthiness" />
      </Box>
    );
  }

  return (
    <Box padding="space.100">
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance={VERDICT_APPEARANCE[verdict.verdict] || 'default'}>{verdict.verdict}</Lozenge>
          <Heading size="xsmall">Release {verdict.releaseDate}</Heading>
        </Inline>

        {verdict.findings.length === 0 ? (
          <Text size="small">No blocking findings. Every linked directive is closed or out of scope.</Text>
        ) : (
          <Stack space="space.050">
            {verdict.findings.slice(0, 4).map((finding) => (
              <Inline key={`${finding.code}-${finding.title}`} space="space.075" alignBlock="start">
                <Code>{finding.code}</Code>
                <Text size="small">{finding.title}</Text>
              </Inline>
            ))}
            {verdict.findings.length > 4 ? (
              <Text size="small">+{verdict.findings.length - 4} more on the project page.</Text>
            ) : null}
          </Stack>
        )}

        <Text size="small">
          {verdict.coverage?.twg?.status === 'ok'
            ? `Teamwork Graph checked: ${verdict.coverage.twg.blockedBy} blocker(s), ${verdict.coverage.twg.linked} linked item(s).`
            : `Teamwork Graph: ${verdict.coverage?.twg?.status || 'unknown'}${verdict.coverage?.twg?.reason ? ` (${verdict.coverage.twg.reason})` : ''}`}
        </Text>

        {verdict.recorded ? (
          <SectionMessage appearance="success" title="Recorded">
            <Text size="small">
              {verdict.recorded.decision} at {verdict.recorded.at}
            </Text>
          </SectionMessage>
        ) : (
          <Inline space="space.075">
            <Button appearance="primary" onClick={() => record('released')} isDisabled={busy}>
              Record release
            </Button>
            <Button onClick={() => record('held')} isDisabled={busy}>
              Hold
            </Button>
          </Inline>
        )}

        <Text size="small">
          Fingerprint {verdict.fingerprint.slice(0, 16)} · project {verdict.projectKey} · release{' '}
          {verdict.releaseDate}
        </Text>
      </Stack>
    </Box>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <AirworthinessVerdictPanel />
  </React.StrictMode>,
);
