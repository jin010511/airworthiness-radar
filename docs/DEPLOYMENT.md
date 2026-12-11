# Deploying Airworthiness Radar

Forge CLI reference: https://developer.atlassian.com/platform/forge/cli-reference/
Installing and sharing: https://developer.atlassian.com/platform/forge/distribute-your-apps/

## 0. Prerequisites

| Thing | Version | Where |
| --- | --- | --- |
| Node.js | 18+ (22 recommended) | https://nodejs.org |
| Forge CLI | latest | run through `npx @forge/cli` |
| Atlassian Cloud site | with Jira and Confluence | the Codegeist dev site from the Devpost Resources page |
| Python | 3.10+ | for `tools/seed_demo.py` and the tests |

`forge` needs a free Atlassian developer account: https://developer.atlassian.com/cloud/

## 1. Create the app

```bash
cd contest-board/projects/codegeist-2026
npm install
npx @forge/cli login
npx @forge/cli register
```

`register` asks for an app name (use **Airworthiness Radar**) and rewrites `app.id`
in `manifest.yml` from the placeholder to a real ARI. Confirm with
`git diff manifest.yml`.

## 2. Deploy

```bash
npx @forge/cli deploy
```

What this bundles:

| Module | Source |
| --- | --- |
| `resolver`, `action*` functions | `src/index.js` (webpack, Node 22) |
| `jira:projectPage` UI | `src/ui/page/index.jsx` (UI Kit 2, bundled by the CLI) |
| `jira:issuePanel` UI | `src/ui/panel/index.jsx` |
| `rovo:agent` prompt | inline in `manifest.yml` |
| `rovo:skill` | `skills/airworthiness-impact-review/SKILL.md` |
| `rovo:mcp` tools | the three actions |

Deploy to a development environment with `npx @forge/cli deploy -e development`.

## 3. Install

```bash
npx @forge/cli install --site your-site.atlassian.net --product Jira
```

Approve every scope. The three `read:graph:*` scopes are Teamwork Graph scopes; an
administrator can revoke them later per app under **Administration → Connected
apps → Airworthiness Radar → Permissions**, and a revoked scope makes graph results
empty rather than failing loudly (the app reports that as `coverage.twg.status`).

After any manifest change:

```bash
npx @forge/cli deploy && npx @forge/cli install --upgrade --site your-site.atlassian.net --product Jira
```

## 4. Local development loop

```bash
npx @forge/cli tunnel      # hot-reloads functions and UI
```

The tunnel proxies to your machine; the UI still renders inside Jira.

## 5. Demo data

See `tools/seed_demo.py --help`. Requires `JIRA_BASE_URL`, `JIRA_EMAIL`,
`JIRA_API_TOKEN`, `JIRA_PROJECT_KEY`. Never commit the token; `.gitignore` already
covers `.env`.

What it creates (all fictional):

| Issue | Role | Expected verdict at release 2027-01-15 |
| --- | --- | --- |
| AD 2026-14-07 | mandatory directive, MSN 1001-1150, due 2027-01-10 | drives `AD_OVERDUE` |
| AD 2025-19-03 | mandatory directive, MSN 1080-1200, closed | — |
| SB 2214-02 | recommended bulletin, part 2214-01 | `SB_OPEN` advisory |
| Replace MLG torque link bushing, MSN 1042 | change linked to AD 2026-14-07 | **BLOCKED** |
| Cabin door seal rework, MSN 1102 | change linked to the closed directive | **CLEARED** |
| Avionics bracket rework | change with no metadata, no links | **REVIEW** |
| Bushing material change | change linked to the directive and blocking another change | **BLOCKED** (`OPEN_BLOCKER`) |
| MLG fatigue test report sign-off | open work item, not labelled as a change | the blocker |

## 6. Installation link for judges

Developer Console → your app → **Distribution** → **Share app**. The generated link
installs the deployed app into another site; it is valid as long as the app is
deployed and not removed.

## 7. MCP: connecting the tools to a third-party client

The `rovo:mcp` module exposes `airworthiness-impact` and
`airworthiness-blocked-releases`. A site admin must enable external exposure first:

1. **Administration → Apps → Sites → your site → Connected apps → Airworthiness
   Radar**, open the app details, and turn on the tools you want to expose.
2. Add this URL to the client's remote MCP server configuration:

   ```
   https://mcp.atlassian.com/forge/<appId>
   ```

   where `<appId>` is the UUID part of `app.id` (after `ari:cloud:ecosystem::app/`).
3. The client opens an OAuth 2.1 consent screen; choose the site and approve.

The tools run as the consenting user and see exactly what that user can see.

## 8. Marketplace listing

Developer Console → your app → **Distribution** → **Marketplace listing** → choose
private (unlisted) or public, fill the listing, and submit for review. For the
Codegeist bonus, either the listing URL or the review ticket link is accepted.

Listing needs, at minimum: a name, summary, description, icon, support contact, and
a privacy statement — the app stores data in Forge hosted storage only and makes no
external calls, which makes that statement short (see `README.md`).

## 9. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `Module not found` on deploy | `npm install` not run | run it, commit the lockfile |
| Consent screen missing graph scopes | manifest scopes not changed, or a cached install | `deploy` then `install --upgrade` |
| Board loads, panel shows `unavailable` | installed without graph scopes | `install --upgrade`, approve |
| Graph returns `error 403` | scopes requested but not granted | Administration → Connected apps → Permissions |
| Board empty | no issue labelled `airworthiness-change` in that project | run the seed script, or add the label |
| `AD_NOT_LINKED` everywhere | changes are not linked to directive issues | link them (Relates) or add `ad:` metadata |
| `AD_APPLICABILITY_UNKNOWN` | change description has no `msn:` / `parts:` | add the block shown in the README |
| UI error after upgrade | UI Kit component renamed in a newer `@forge/react` | the error names the component; adjust the import |
