# Airworthiness Radar

**A release gate for aircraft engineering changes, inside Jira.**

An engineering change in aviation is never just a ticket. The moment it touches a
part or an aircraft, a set of airworthiness directives may apply, a fatigue report
may still be unsigned, and a maintenance manual page may need a revision. Today
that check lives in one senior engineer's head, in a spreadsheet, and in a
five-person meeting on the morning of the release.

Airworthiness Radar puts it where the work already is. Each change is labelled
`airworthiness-change`; each directive is an issue labelled
`airworthiness-directive` with its applicability in the description. The app
reads the links — including the cross-project links and Confluence pages that only
Atlassian's Teamwork Graph can see — and answers one question per change:

> **Can this be released, and what has to happen first?**

Verdicts are `BLOCKED`, `REVIEW` or `CLEARED`, each finding carries a stable reason
code, and every run produces a fingerprint you can paste into a release record.
A Rovo agent answers the same question in chat, and the same tools are exposed
over MCP so a third-party agent can ask it too.

> Fictional demo data, real Jira issues. Nothing in this repository simulates a
> backend: the app only ever reads from the site it is installed in.

---

## What is in the box

| Path | What it is |
| --- | --- |
| `manifest.yml` | Forge manifest: Jira project page + issue panel, 3 Rovo actions, a Rovo agent, an MCP server, a skill |
| `src/domain/` | The gate itself — pure functions, no Forge imports, fully unit tested |
| `src/handlers.js` | Orchestration: Jira + Teamwork Graph + storage, wired by injection |
| `src/services/` | Jira REST, Teamwork Graph, Forge storage adapters |
| `src/ui/page/` | UI Kit 2 project page: the release board |
| `src/ui/panel/` | UI Kit 2 issue panel: verdict where the engineer works |
| `skills/airworthiness-impact-review/` | Rovo skill: how an agent should read and report the gate |
| `tools/seed_demo.py` | Creates the fictional demo dataset in your own Jira project |
| `tests/` | 77 JavaScript assertions + 13 manifest/wiring checks |
| `docs/` | Deployment, what only you can do, demo script, architecture, bonus-prize map |

## The gate, in rules

Every finding has a code, a severity and the artefacts that justify it.

| Code | Severity | Rule |
| --- | --- | --- |
| `AD_OVERDUE` | blocking | A mandatory directive applies and its compliance date is before the release date |
| `OPEN_BLOCKER` | blocking | A work item that blocks this change is not done |
| `AD_EVIDENCE_MISSING` | review | An applicable mandatory directive has no readable compliance date |
| `AD_APPLICABILITY_UNKNOWN` | review | The change states neither MSN nor part number, so applicability cannot be decided |
| `CHANGE_NOT_APPROVED` | review | The change is not in an approved state |
| `AD_DUE_SOON` | advisory | Compliance falls due within 14 days after the release |
| `DOWNSTREAM_OPEN` | advisory | A work item that depends on this change is still open |
| `SB_OPEN` | advisory | An applicable recommended bulletin is still open |
| `AD_NOT_LINKED` | advisory | No directive is linked, so the gate could not check applicability |

The verdict is the worst severity present. A missing scope, a failed graph query
or a missing field never turns into a silent pass: the result says which evidence
was unavailable, and the rule that needed it reports `review` instead.

## Run it

Requirements: Node.js 18+ for the Forge CLI, Python 3.10+ for the tests and the
seed script. You need an Atlassian Cloud developer site — see
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

```bash
# 1. tests, no Atlassian account needed
python3 tests/run_tests.py -v          # 77 assertions: gate, parsing, handlers, CSV
python3 -m pytest tests/test_manifest.py -q   # 13 manifest and wiring checks

# 2. deploy
npm install
npx @forge/cli login
npx @forge/cli register                # writes the real app.id into manifest.yml
npx @forge/cli deploy
npx @forge/cli install --site your-site.atlassian.net --product Jira --scopes read:jira-work,write:jira-work,storage:app,read:graph:issue:jira,read:graph:page:confluence,read:graph:user:atlassian

# 3. demo data
export JIRA_BASE_URL="https://your-site.atlassian.net"
export JIRA_EMAIL="you@example.com"
export JIRA_API_TOKEN="..."
export JIRA_PROJECT_KEY="ENG"
python3 tools/seed_demo.py --dry-run
python3 tools/seed_demo.py
```

Then open the Jira project, choose the **Airworthiness Radar** tab, enter a
release date such as `2027-01-15`, and run the gate.

## Tests, and what they actually prove

The JavaScript tests run the same module sources that Forge bundles, in a small
embedded engine, with fake Jira, Teamwork Graph and storage services. They prove
the gate's decisions, the description parser (including Jira's ADF), the audit
fingerprint, and the handler flows end to end: board evaluation, graph merge,
baseline diffing, the release-override guard, CSV export and agent actions.

They do not prove that Atlassian accepts the manifest, that the UI Kit components
render as intended, or that Teamwork Graph returns what the curated query asks
for on your site. Those three need a real site and a real deploy; see
[`docs/USER-ACTIONS.md`](docs/USER-ACTIONS.md) for the short list of steps and
what to check.

## Design notes worth knowing

- **The gate never guesses.** A directive with an unreadable due date produces
  `AD_EVIDENCE_MISSING`, not "probably fine". A change with no MSN produces
  `AD_APPLICABILITY_UNKNOWN`, not "applies to everything".
- **Two data paths, on purpose.** The board reads Jira links only, because a
  board of 30 changes should not issue 90 graph queries. Opening one change adds
  Teamwork Graph: cross-project blockers and linked Confluence pages.
- **Overrides are recorded, not blocked.** A licensed engineer may release a
  change the gate calls `BLOCKED`, but only with a written note. The decision, the
  verdict, the finding codes and a fingerprint are stored and commented on the
  issue.
- **Storage stays inside the site.** Forge hosted storage only; the app makes no
  external network calls (`tests/test_manifest.py` enforces that).

## Licence

MIT. See [`LICENSE`](LICENSE).
