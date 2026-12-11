# What only you can do (Codegeist 2026)

The code, tests, manifest and docs are done and verified offline. Everything below
needs your Atlassian account, your browser, or your face on camera, so it cannot be
done for you. Ordered the way it should be done, with realistic time.

Deadline: **2026-12-23 05:00 KST** (Dec 22, 12:00 PST). Aim to submit on **12/22
daytime**, not at night.

| # | Task | Time | Why it needs you |
| --- | --- | --- | --- |
| 1 | Claim the Codegeist dev site | 5 min | The Devpost Resources page gives entrants a pre-configured Jira + Confluence + Rovo Enterprise site for 90 days. Click it on the Codegeist site while logged in as `@jin010511`. |
| 2 | `forge login` | 2 min | Opens a browser OAuth window for your Atlassian account. |
| 3 | `forge register` | 2 min | Creates the app in your developer account and writes the real `app.id` into `manifest.yml`. |
| 4 | `forge deploy` + `forge install` | 10 min | Installs the app into your site; an admin consent screen lists the 6 scopes. Approve them all — declining the three `read:graph:*` scopes silently empties the Teamwork Graph evidence. |
| 5 | Seed the demo data | 5 min | Needs a Jira API token from your account (`tools/seed_demo.py`). |
| 6 | Check the four verdicts on screen | 10 min | The UI has never been rendered: this is the first time it runs. See "What to check" below. |
| 7 | Create an installation link for judges | 5 min | Developer Console → your app → Distribution → **Share app**. This link goes in the Devpost form. |
| 8 | Record the 5-minute video | 60–90 min | Voice and screen; `docs/DEMO-SCRIPT.md` is the shot list. |
| 9 | Submit the Marketplace listing | 30 min | Marketplace review ticket link is what the "Best Marketplace published app" bonus needs. |
| 10 | Fill the Devpost form and submit | 20 min | Login, video URL, installation link, category, four bonus categories, `SUBMISSION.md` text. |

Total: roughly 3 hours of your time, in two sittings (1–6 today, 7–10 after the
video).

## 1. Claim the dev site

On https://codegeist2026.devpost.com/resources (logged in as your Devpost account),
find the developer-site offer and claim it. It comes with Jira, Confluence, Jira
Service Management, Rovo Enterprise and seeded demo data, and it saves you from
configuring a trial site by hand.

Write down the site URL, for example `https://your-name.atlassian.net`. It is the
value of `--site` in every command below.

## 2. Forge login and register

```bash
cd contest-board/projects/codegeist-2026
npm install
npx @forge/cli login
npx @forge/cli register          # app name: Airworthiness Radar
git diff manifest.yml            # app.id changed from the placeholder to a real ARI
```

`npm install` pulls `@forge/react`, `@forge/api` and `@forge/bridge` at their latest
versions; that is deliberate, because the versions Atlassian's current UI Kit
expects move faster than a pinned file would. Commit `package-lock.json`
afterwards so the deploy is reproducible.

## 3. Deploy and install

```bash
npx @forge/cli deploy
npx @forge/cli install --site your-name.atlassian.net --product Jira
```

The install opens a consent screen for six scopes: `read:jira-work`,
`write:jira-work`, `storage:app`, `read:graph:issue:jira`,
`read:graph:page:confluence`, `read:graph:user:atlassian`.

- Approve all six. Teamwork Graph scopes are separate from Jira scopes and an admin
  can toggle them per app later under **Administration → Connected apps**.
- If you change the manifest later (new scope, new module), run
  `npx @forge/cli deploy && npx @forge/cli install --upgrade`.

## 4. Seed the demo data

Create an API token at https://id.atlassian.com/manage-profile/security/api-tokens,
then:

```bash
export JIRA_BASE_URL="https://your-name.atlassian.net"
export JIRA_EMAIL="jin010511@naver.com"
export JIRA_API_TOKEN="..."        # do not commit this
export JIRA_PROJECT_KEY="ENG"      # any project you can create issues in
python3 tools/seed_demo.py --dry-run
python3 tools/seed_demo.py
```

The script prints the four changes and the verdict each one should produce. It
creates 8 issues and the links between them, and it is idempotent (state is kept in
`tools/.seed-state.json`).

If the project has no "Done" transition the script cannot move the door-seal change
to a closed state; it prints a note. Move that issue to Done by hand so the CLEARED
case is visible.

## 5. What to check on screen (first render)

Open **Jira → your project → Airworthiness Radar**.

- [ ] The board loads and shows 4 changes with the counts 2 blocked / 1 to review / 1 cleared.
- [ ] `ENG-…` for the bushing change shows **BLOCKED** with `AD_OVERDUE`.
- [ ] Details on that change lists the directive key and the compliance date.
- [ ] The avionics bracket change shows **REVIEW** with `AD_APPLICABILITY_UNKNOWN`
      or `AD_NOT_LINKED` (depending on whether you gave it a `msn:` line).
- [ ] Opening an issue shows the **Airworthiness** panel with the same verdict.
- [ ] "Record release" on a blocked change is refused with a readable message.
- [ ] "Save baseline" twice: the second time reports 0 changes.
- [ ] "Export CSV" shows a CSV block with the change keys and codes.

If a UI Kit component name or prop differs in the installed `@forge/react` version,
the deploy fails with the component named — fix the import in `src/ui/page/index.jsx`
or `src/ui/panel/index.jsx` and redeploy. The domain logic and the handlers are
unaffected.

Teamwork Graph: on a change page the panel prints either
`Teamwork Graph checked: N blocker(s), M linked item(s)` or the reason it could not.
If it says `error`, open DevTools → Network on the page and check the GraphQL error
in the response; a `403` means the scopes were not granted at install time (run
`install --upgrade` and approve again).

## 6. Installation link for judges

Developer Console → **Airworthiness Radar** → **Distribution** → **Share app**.
Copy the installation link. It must install cleanly into a site that has never seen
the app; test it in a private browser window if you have a second site available.

Put that link in the Devpost form and in `SUBMISSION.md`.

## 7. Video

`docs/DEMO-SCRIPT.md` has the shot list and the timings. Practical rules:

- Under 5 minutes, public on YouTube (unlisted does not count).
- Show the app running in Jira — the requirement is footage of the project working
  on the platform it was built for.
- Say the four bonus categories out loud, one sentence each, with the module on
  screen (`manifest.yml` is fine to show here).

## 8. Marketplace listing (bonus)

Developer Console → your app → **Distribution** → **Marketplace listing** → create
a private or public listing and submit for review. The bonus accepts **either** the
listing URL **or** the review ticket link, so submit early and paste the ticket;
you do not have to wait for approval.

## 9. Devpost form

Use `SUBMISSION.md`. Form fields: project name, elevator pitch, thumbnail, video
URL, "Try it out" installation link, built-with tags, category **Apps for
Specialized Industries**, bonus categories (all four), and the long description
sections.

## What to send back

- The site URL and the project key you used.
- The installation link.
- The YouTube URL.
- The Marketplace review ticket or listing URL.
- Anything that failed on screen (a screenshot of the error is enough) so the fix
  is made against the real message.
