# Demo video shot list (under 5 minutes)

Judging is 20% presentation: the video must show the app working end to end, say who
it is for, and stay under five minutes. Judges are not required to watch past 5:00.

Record at 1440p or 1080p, browser zoom 100%, no personal data in frame (the demo
issues contain none). Speak English; the video must be public on YouTube.

| Time | On screen | Say |
| --- | --- | --- |
| 0:00–0:25 | Jira project, the four changes, one blocked | "This is a real Jira project for aircraft engineering changes. Three of these are ready to release. One is not, and today the only thing that knows that is a senior engineer's memory." |
| 0:25–0:55 | The `airworthiness:` block inside a directive issue | "Directives live in Jira like everything else. Their applicability — aircraft serial range, part number, compliance date — sits in a small block in the description. That is the whole data model." |
| 0:55–1:40 | Airworthiness Radar tab, release date 2027-01-15, run gate | "Give the gate a release date. Every change gets a verdict and a reason code. This one is BLOCKED: directive 2026-14-07 was due on 10 January, five days before the release." |
| 1:40–2:20 | Details of the cleared change, then the review change | "This change is cleared because its only applicable directive is closed. This one comes back REVIEW — not because something is wrong, but because the change never said which aircraft or part it touches. The app asks for that field instead of guessing." |
| 2:20–3:10 | Open the fourth change — Teamwork Graph evidence | "Here is where the Teamwork Graph earns its place. Jira links alone show nothing blocking. The graph shows a fatigue report in another project that blocks this change, and the maintenance manual page it affects. Both are now evidence under OPEN_BLOCKER." |
| 3:10–3:50 | Issue panel: try to record a release against BLOCKED, get refused, then record with a note | "An engineer can still release it — but not silently. A release against BLOCKED is refused without a note. With the note it is recorded, commented on the issue, and fingerprinted, so six months later we can prove what the evidence was." |
| 3:50–4:20 | Save baseline twice, then Export CSV | "Baselines tell the release manager what moved since last week. The CSV is one row per change with the reason codes — that is what goes into the release record." |
| 4:20–4:45 | Rovo chat: "Is ENG-142 cleared to release?" | "The same gate is a Rovo agent. It answers with the same codes and the same evidence, because it calls the same actions." |
| 4:45–5:00 | `manifest.yml` scrolled to the bonus modules | "One app, four bonus categories: a Rovo agent with a skill, an MCP server, Teamwork Graph integration, and a Marketplace listing submitted for review." |

## Preparation

1. Seed the demo data and run the board once, so timings and verdicts are known.
2. Close every other tab; hide bookmarks and the OS clock if it reveals personal
   information.
3. Pre-open the four issue tabs and the Rovo panel.
4. Do a 20-second rehearsal of the "refused, then note" moment — it is the beat that
   proves the app is not a dashboard.

## What not to claim

- Do not say the app "certifies" or "approves" airworthiness. It shows evidence; a
  licensed engineer approves.
- Do not say the demo data is real aviation data. Say "a fictional scenario in a real
  Jira project".
- Do not claim latency or accuracy numbers that were not measured on camera.
