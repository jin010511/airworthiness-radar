# Architecture

```
                       ┌──────────────────────────────────────────────┐
  Jira project page ──►│  UI Kit 2  src/ui/page  (release board)      │
  Issue panel      ──►│  UI Kit 2  src/ui/panel (verdict + decision) │
                       └───────────────┬──────────────────────────────┘
                                       │ invoke('resolver', { action, … })
                       ┌───────────────▼──────────────────────────────┐
  Rovo agent       ──►│  src/handlers.js  (one gate, many surfaces)  │
  MCP tools        ──►│  createHandlers({ jira, twg, store, clock }) │
                       └───┬───────────────┬───────────────┬─────────┘
                           │               │               │
                 ┌─────────▼──────┐ ┌──────▼───────┐ ┌─────▼──────────┐
                 │ services/jira  │ │ services/twg │ │ services/store │
                 │ REST as user   │ │ GraphQL as   │ │ Forge hosted   │
                 │ (JQL, comment) │ │ user         │ │ storage        │
                 └─────────┬──────┘ └──────┬───────┘ └────────────────┘
                           │               │
                 ┌─────────▼───────────────▼──────────────────────────┐
                 │ src/domain/  — pure, no Forge imports, 77 tests    │
                 │  meta (description block) · adf · model            │
                 │  rules (the gate) · report · jql · canonical       │
                 │  sha256 · dates                                    │
                 └────────────────────────────────────────────────────┘
```

## Why the split exists

`src/domain/` must be runnable outside Forge, because that is where the decisions
are and decisions deserve tests. `src/handlers.js` composes domain functions with
services and knows about nothing else. `src/services/` is the only place that
touches `@forge/api`. That is also why the tests can run the real handler code with
fake services: the injection seam sits between handlers and services.

## Data flow: board vs change

| | Board (`getBoard`) | One change (`getVerdict`) |
| --- | --- | --- |
| Jira | 2 JQL calls: all labelled changes, all labelled directives | 2 JQL calls: the issue, the project's directives |
| Teamwork Graph | not called — deliberately | `jiraWorkItemHierarchy` with `BLOCKED_BY`, then `LINKED` |
| Cost at 30 changes | 2 calls | 2 + 2 per open change |
| Evidence | Jira issue links only | links + cross-project blockers + Confluence pages |

A board that issued three graph queries per change would spend most of its time in
the graph and would still show the same verdict; depth is added where a human is
actually reading.

## The gate

`evaluate({ change, directives, workItems, pages, releaseDate, coverage })`

1. Each directive is tested for applicability: part-number intersection first, then
   aircraft serial range. The result is `applies`, `excluded` or `unknown`, with a
   sentence explaining which test decided it.
2. Applicable directives produce findings: overdue (blocking), evidence missing
   (review), due soon (advisory), recommended-and-open (advisory).
3. Linked work items produce `OPEN_BLOCKER` (blocking) or `DOWNSTREAM_OPEN`
   (advisory).
4. The change itself produces `CHANGE_NOT_APPROVED` (review) and `AD_NOT_LINKED`
   (advisory).
5. The verdict is the worst severity; findings are sorted blocking-first, then by
   code, so a diff between two runs is readable.
6. The result carries `coverage` (which sources answered) and a `fingerprint`: a
   canonical-JSON SHA-256 over the change, the release date, the verdict and the
   finding codes with their artefact keys.

The fingerprint is what makes the audit record comparable: same evidence gives the
same 64 hex characters, and any change in the evidence moves it.

## Storage

| Key | Contents | Lifetime |
| --- | --- | --- |
| `baseline:<PROJECT>` | release date saved at, verdict counts, fingerprint per change | overwritten by each save |
| `audit:<ISSUE>` | last 50 decisions: timestamp, decision, verdict, codes, fingerprint, note, account id | appended, capped |

Forge hosted storage is per installation and never leaves the site.

## Manifest, module by module

| Module | Key | Purpose |
| --- | --- | --- |
| `jira:projectPage` | `airworthiness-radar-page` | the release board |
| `jira:issuePanel` | `airworthiness-verdict-panel` | verdict where the engineer works |
| `function` | `resolver`, `actionImpact`, `actionBlockedReleases`, `actionRecordDecision` | handlers |
| `action` | `airworthiness-impact`, `airworthiness-blocked-releases`, `airworthiness-record-decision` | agent + MCP tools |
| `rovo:agent` | `airworthiness-officer` | chat surface |
| `rovo:skill` | `airworthiness-impact-review` | how the agent must report |
| `rovo:mcp` | `airworthiness-tools` | third-party agent access |

## Known limitations

- Applicability is read from the description block; there is no parts catalogue
  integration. Anything the block does not state becomes `unknown`, by design.
- `jiraWorkItemHierarchy` returns at most 25 edges per query and the app does not
  paginate it. A change with more than 25 linked items shows the first 25 and the
  verdict is based on them; the coverage object reports the counts returned.
- Confluence evidence is listed but does not change a verdict: a linked page is
  information for the engineer, not a rule.
- The board reads Jira links only, so a cross-project blocker is invisible until the
  change is opened.
