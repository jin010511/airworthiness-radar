# Bonus prize map

Codegeist 2026 has four bonus categories, each $1,500 with **six winners**, plus the
three grand prizes per category (1st $15,000, 2nd $8,000, 3rd $5,000 — one winner
each per category). A bonus is the realistic win: 24 bonus prizes across four
categories versus 9 grand prizes across 9,514 participants.

Source: https://codegeist2026.devpost.com/ and /rules (read 2026-12-11).

| Bonus | Requirement (as stated) | What this app has | Where the judge can see it |
| --- | --- | --- | --- |
| **Best Agents — Rovo/Assignable agents** | A Forge app including `rovo:agent`, `rovo:agentConnector`, or reusable `rovo:skill` / `rovo:action` modules other agents can invoke | `rovo:agent` (Airworthiness Officer) + three `action` modules + `rovo:skill` with declared tool dependencies | `manifest.yml`, Rovo chat in the video |
| **Best app with Atlassian MCP** | A Forge app exposing tools via the MCP server using `rovo:mcp` | `rovo:mcp` with two tools, `app.rovo` metadata present (required from 2027-01-05, so it is already there) | `manifest.yml`, `docs/DEPLOYMENT.md` §7 |
| **Best apps with Teamwork Graph integration** | Connects data into the graph and/or consumes data from the Teamwork Graph API | Two curated queries per change (`jiraWorkItemHierarchy` with `BLOCKED_BY` and `LINKED`), per-object scopes declared, cross-project blockers and Confluence pages used as evidence | `src/services/twg.js`, the panel's "Teamwork Graph checked: N blocker(s)" line |
| **Best Marketplace published app** | Published to the Marketplace **or** submitted for listing; provide the listing link or the review ticket link | Listing submission is a manual step for the entrant; the app is Marketplace-shaped (no egress, hosted storage, scoped permissions, MIT licence) | `docs/DEPLOYMENT.md` §8 |

## Submission answers for each bonus

**Best Agents.** "The agent only answers from tool output. Its three actions are the
same ones the UI calls, so the chat answer and the screen cannot drift. A
`rovo:skill` states the reporting rules: quote the reason code, say when the
Teamwork Graph evidence was incomplete, never soften a BLOCKED verdict, and refuse
to record a release without a note when the gate is blocking."

**Best app with Atlassian MCP.** "Two tools are exposed — the per-change verdict and
the project-wide blocked list — so a third-party agent (Claude, Cursor, any MCP
client) can ask 'is this change safe to release' and get the same reason codes a
human sees in Jira. Tools run as the consenting user; the app never calls the API
as itself."

**Best Teamwork Graph integration.** "A Jira-only app can see the links inside one
project. The graph sees the fatigue report in another project and the maintenance
manual page in Confluence, which is exactly the evidence that decides these
releases. The app declares only three per-object scopes and reports graph status
separately from the verdict, because a missing scope returns an empty result rather
than an error."

**Best Marketplace published app.** "Submitted for Marketplace review with a
listing that reflects what the app actually does; no external network calls, Forge
hosted storage only, MIT licensed source, and a support contact in the listing."

## Why "Apps for Specialized Industries"

- Three categories each award a 1st, 2nd and 3rd place, so the category with the
  fewest entries gives the best grand-prize odds. General "AI for Jira" apps will
  concentrate in *Software Teams* and *Business Teams*; aviation airworthiness is
  narrow, specific, and the entrant can speak about it from study rather than from a
  blog post.
- The category description explicitly names "healthcare, finance, manufacturing,
  automotive, or other fields", which is exactly the shape of this entry.
- Potential Impact (20%) is judged on "a credible, specific case for solving a real
  problem for a real audience". One narrow audience with a hard deadline (an aircraft
  cannot be released with an overdue directive) is a stronger case than "all teams".

## Timing

| Date | Step |
| --- | --- |
| 12/11–12/12 | Code complete (this repository), tests green |
| 12/12–12/13 | Deploy, seed, first screen check, fix UI |
| 12/14–12/16 | Marketplace listing submitted (ticket link captured) |
| 12/17–12/20 | Video recorded and uploaded |
| 12/21–12/22 | Devpost form filled, submitted — do not leave it to 12/23 05:00 KST |
