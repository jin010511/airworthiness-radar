# Devpost submission draft — Codegeist 2026

**Project name:** Airworthiness Radar
**Category:** Apps for Specialized Industries
**Bonus prizes:** Best Agents (Rovo/Assignable agents) · Best app with Atlassian MCP · Best apps with Teamwork Graph integration · Best Marketplace published app

> Fill in the two placeholders before submitting: the installation link and the
> YouTube URL. Everything else below is ready to paste. Keep the tone plain — the
> judges read a lot of these.

---

## Elevator pitch (one line, 200 chars)

A release gate for aircraft engineering changes: reads Jira links, Teamwork Graph
and directive applicability, then tells an engineer whether a change can be
released and exactly which evidence is missing.

## Inspiration

I study aerospace engineering and every aviation maintenance team I have spoken to
runs its release decision the same way: a senior engineer remembers which
directives touch a part, checks a spreadsheet, and signs. When that person is on
leave, the release waits. When they are wrong, the aircraft flies with an open
directive.

Atlassian already holds the two halves of that decision. Jira holds the change and
the work items it depends on; the Teamwork Graph knows what else in the
organisation is connected to it — a fatigue report in another project, a
maintenance manual page in Confluence. What was missing was the part that knows
what an airworthiness directive is.

## What it does

Every engineering change is a Jira issue labelled `airworthiness-change`. Every
directive, service bulletin or airworthiness limitation is an issue labelled
`airworthiness-directive`, with its applicability written in a small block in the
description:

```
airworthiness:
  ad: AD 2026-14-07
  class: mandatory
  msn: 1001-1150
  parts: 2214-01
  due: 2027-01-10
```

The **Airworthiness Radar** tab on the Jira project is a release board. You give
it a release date and it returns a verdict per change:

- **BLOCKED** — an applicable mandatory directive is overdue, or a work item that
  blocks the change is still open.
- **REVIEW** — the gate cannot decide: the change does not say which aircraft or
  part it touches, a directive has no compliance date, or the change is not
  approved. Each of these produces the specific missing field, not a silent pass.
- **CLEARED** — nothing blocking, with advisory findings listed (a directive that
  falls due two weeks after the release, a downstream item that is not ready).

Clicking a change shows the findings with their reason codes and the artefact
keys behind each one. **Save baseline** stores the verdicts so the next run can
report what changed. **Export CSV** produces one row per change with the finding
codes and a fingerprint, ready for a release record.

On the issue itself, the **Airworthiness** panel shows the same verdict in four
lines, with buttons to record a release or a hold. Recording a release against a
`BLOCKED` verdict is refused unless a note explains the override; either way the
decision, the verdict, the reason codes and a fingerprint are written to app
storage and to the issue comment.

The same gate is available as a **Rovo agent** ("Airworthiness Officer") that
answers "is ENG-142 cleared to release?" with the same codes and artefacts, and as
an **MCP server** so a third-party agent can ask the same question.

## How we built it

- **Atlassian Forge** with the Node.js 22 runtime, UI Kit 2 for both surfaces
  (project page and issue panel), Forge hosted storage for baselines and audit
  entries. No external service, no egress.
- **The gate is pure functions.** Applicability, rule evaluation, reason codes,
  ADF/description parsing, canonical JSON and a SHA-256 audit fingerprint are all
  plain modules under `src/domain/` with no Forge imports. That is what let me
  test the decision logic properly (77 assertions) without a site.
- **Teamwork Graph** through `api.asUser().requestTeamworkGraph` with the curated
  `jiraWorkItemHierarchy` query, called with `BLOCKED_BY` and `LINKED` to bring in
  cross-project blockers and linked Confluence pages. The board deliberately uses
  Jira links only, so a 30-change board does not fire 90 graph queries; depth is
  added when one change is opened.
- **Rovo** as three actions (`airworthiness-impact`, `airworthiness-blocked-releases`,
  `airworthiness-record-decision`) reused by the agent, by the MCP server and by
  the UI, so the chat answer and the screen answer cannot drift apart. A
  `rovo:skill` carries the reporting rules: the agent must quote reason codes,
  must say when Teamwork Graph evidence was incomplete, and must not soften a
  `BLOCKED` verdict.
- **Demo data** is created in the judge's own site by `tools/seed_demo.py`, through
  the Jira REST API with the entrant's credentials. The scenario is fictional; the
  issues, links and graph are real.

## Challenges

- **Making "I don't know" a first-class answer.** The tempting design returns
  "CLEARED" when a directive has no due date. In this domain that is the bug that
  grounds an aircraft. Every missing input became a `review` finding with the
  exact field that would settle it.
- **Applicability without a parts catalogue.** Real AD applicability lives in
  aircraft serial ranges and part numbers. I kept the model to those two
  dimensions, made an unknown state explicit, and refused to invent a scoring
  model that would look more certain than the data.
- **Teamwork Graph scope behaviour.** A missing scope returns an empty result, not
  an error. The app therefore reports graph status separately from the verdict
  (`coverage.twg`), so an empty link list is never mistaken for "nothing linked".
- **Two surfaces, one gate.** The issue panel and the project page both call the
  same resolver action, so a fix to a rule shows up in both without a second
  implementation.

## Accomplishments

- A gate an engineer can argue with: every verdict names its rule and its evidence.
- 77 JavaScript assertions against the shipped modules, plus 13 manifest checks —
  all runnable with no Atlassian account (`python3 tests/run_tests.py`).
- The audit fingerprint is stable across runs on the same evidence and moves when
  the evidence moves, so a release record can be compared months later.
- One submission that genuinely qualifies for four bonus categories, each with its
  own module in the manifest and its own code path — not a checkbox in a README.

## What we learned

That the hard part of compliance tooling is not the rule engine, it is the
refusal to answer. And that the Teamwork Graph is the right home for the question
"what else in this organisation is attached to this change?" — the cross-project
blocker and the Confluence manual page were the two things a Jira-only app could
never show.

## What's next

- Applicability from a real parts/aircraft register (Assets or an imported CSV)
  instead of the description block.
- A "what changed since the last release" digest for the release manager, built on
  the baseline that already exists.
- A second rule pack for continuing airworthiness (maintenance programme tasks)
  and a third for production (conformity of design).

## Built with

`atlassian-forge` · `forge-ui-kit` · `rovo-agent` · `rovo-skill` · `mcp` ·
`teamwork-graph` · `jira-rest-api` · `nodejs` · `javascript` · `python` ·
`quickjs` (test harness) · `pytest`

## Try it out

- **Installation link (judges):** `TODO — paste the installation link from
  Developer Console → Distribution → Share app`
- **App ID:** `TODO — ari:cloud:ecosystem::app/... after forge register`
- **Demo video (under 5 minutes, public on YouTube):** `TODO`
- **Source:** `TODO — repository URL (MIT)`
- **Demo data:** `tools/seed_demo.py` (fictional aviation scenario, created in your
  own Jira project)

### What the video shows, in order

1. A change that looks finished fails the gate: `AD_OVERDUE` on AD 2026-14-07,
   with the directive key and its compliance date on screen.
2. A second change is `CLEARED`, because its only applicable directive is closed.
3. A third change is `REVIEW`: the description has no MSN or part number, and the
   app asks for exactly that field.
4. Opening the fourth change adds Teamwork Graph: a blocker from another project
   appears as `OPEN_BLOCKER`, and a linked Confluence page is listed as evidence.
5. Recording a release against `BLOCKED` is refused; with a note it is recorded,
   commented on the issue, and the baseline diff shows what moved.
6. The Rovo agent answers the same question in chat, quoting the same codes.

## Bonus prize notes

- **Best Agents:** `rovo:agent` plus three `action` modules and a `rovo:skill` that
  states the reporting rules. The agent's answer is generated only from tool
  output.
- **Best app with Atlassian MCP:** `rovo:mcp` exposes two of the same actions as
  tools; `app.rovo` metadata is present. Adding the app to a third-party MCP client
  is documented in `docs/DEPLOYMENT.md`.
- **Best Teamwork Graph integration:** reads the graph with two curated queries per
  change and declares per-object scopes (`read:graph:issue:jira`,
  `read:graph:page:confluence`, `read:graph:user:atlassian`). It consumes graph
  data; it does not write to it.
- **Best Marketplace published app:** `docs/DEPLOYMENT.md` has the listing steps;
  the submission needs either the listing URL or the Marketplace review ticket
  link.
