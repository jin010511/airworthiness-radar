import React, { useCallback, useEffect, useState } from 'react';
import { invoke, view } from '@forge/bridge';
import ForgeReconciler, {
  Badge,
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

const SEVERITY_APPEARANCE = { blocking: 'removed', review: 'moved', advisory: 'default' };

const VERDICT_NOTE = {
  BLOCKED: 'Do not release this change yet. At least one blocking finding has to be cleared first.',
  REVIEW: 'The gate cannot decide. The missing field is listed below — fill it in, then run the gate again.',
  CLEARED: 'Nothing blocking. Advisory findings below are listed so nothing is a surprise later.',
};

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

  const loadVerdict = useCallback((key) => {
    if (!key) return () => {};
    let cancelled = false;
    setBusy(true);
    setError(null);
    // The gate reads Jira and the Teamwork Graph. If either stops answering, the
    // panel says so instead of spinning forever — a missing answer must never
    // look like a clean verdict.
    const timeout = new Promise((resolve) => {
      setTimeout(() => resolve({ ok: false, error: 'The gate did not answer within 20 seconds. Run the gate again from the project page.' }), 20000);
    });
    Promise.race([invoke('resolver', { action: 'getVerdict', issueKey: key }), timeout])
      .then((response) => {
        if (cancelled) return;
        if (!response || response.ok === false) {
          setError((response && response.error) || 'The verdict could not be loaded.');
          return;
        }
        setVerdict(response);
      })
      .catch((cause) => !cancelled && setError(String(cause)))
      .finally(() => !cancelled && setBusy(false));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => loadVerdict(issueKey), [issueKey, loadVerdict]);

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
          <Stack space="space.075">
            <Text size="small">{error}</Text>
            <Inline>
              <Button appearance="subtle" isDisabled={busy} onClick={() => loadVerdict(issueKey)}>
                {busy ? 'Checking…' : 'Check again'}
              </Button>
            </Inline>
          </Stack>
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

  const findings = verdict.findings || [];
  const counts = findings.reduce(
    (accumulated, finding) => {
      if (finding.severity === 'blocking') accumulated.blocking += 1;
      else if (finding.severity === 'review') accumulated.review += 1;
      else accumulated.advisory += 1;
      return accumulated;
    },
    { blocking: 0, review: 0, advisory: 0 },
  );

  return (
    <Box padding="space.100">
      <Stack space="space.150">
        <Stack space="space.050">
          <Inline space="space.100" alignBlock="center">
            <Lozenge appearance={VERDICT_APPEARANCE[verdict.verdict] || 'default'}>{verdict.verdict}</Lozenge>
            <Heading size="xsmall">Airworthiness</Heading>
          </Inline>
          <Inline space="space.075" alignBlock="center">
            <Text size="small">Release {verdict.releaseDate}</Text>
            {counts.blocking > 0 ? <Badge appearance="important">{`${counts.blocking} blocking`}</Badge> : null}
            {counts.review > 0 ? <Badge appearance="added">{`${counts.review} review`}</Badge> : null}
            {counts.advisory > 0 ? <Text size="small" color="color.text.subtlest">{`${counts.advisory} advisory`}</Text> : null}
          </Inline>
        </Stack>

        <Text size="small">{VERDICT_NOTE[verdict.verdict] || ''}</Text>

        {findings.length === 0 ? (
          <Text size="small">No findings. Every linked directive is closed or out of scope.</Text>
        ) : (
          <Stack space="space.075">
            {findings.slice(0, 4).map((finding) => (
              <Inline key={`${finding.code}-${finding.title}`} space="space.075" alignBlock="center">
                <Lozenge appearance={SEVERITY_APPEARANCE[finding.severity] || 'default'}>{finding.severity}</Lozenge>
                <Code>{finding.code}</Code>
                <Text size="small">{finding.title}</Text>
              </Inline>
            ))}
            {findings.length > 4 ? (
              <Text size="small" color="color.text.subtlest">
                {`+${findings.length - 4} more on the project page`}
              </Text>
            ) : null}
          </Stack>
        )}

        <Text size="small" color="color.text.subtlest">
          {verdict.coverage?.twg?.status === 'ok'
            ? `Teamwork Graph checked: ${verdict.coverage.twg.blockedBy} blocker(s), ${verdict.coverage.twg.linked} linked item(s).`
            : `Teamwork Graph: ${verdict.coverage?.twg?.status || 'unknown'}${verdict.coverage?.twg?.reason ? ` (${verdict.coverage.twg.reason})` : ''}`}
        </Text>

        {verdict.recorded ? (
          <SectionMessage appearance="confirmation" title="Decision recorded">
            <Text size="small">
              {`${verdict.recorded.decision} at ${verdict.recorded.at}`}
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

        <Text size="small" color="color.text.subtlest">
          Fingerprint {(verdict.fingerprint || '').slice(0, 16)} · project {verdict.projectKey} · release {verdict.releaseDate}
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
