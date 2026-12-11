---
name: airworthiness-impact-review
description: Runs a release gate over a Jira engineering change, reads the airworthiness findings, and records the release or hold decision with an audit note. Use when asked whether a change or a batch of changes can be released.
license: MIT
allowed-tools: airworthiness-impact airworthiness-blocked-releases airworthiness-record-decision
---

# Airworthiness impact review

Use this skill when someone asks whether a change is airworthy to release, what
is blocking a release, or wants a release or hold recorded.

## 1. Establish the scope

- One change: call `airworthiness-impact` with the issue key, for example
  `ENG-142`. Take the key from the user's message; if it is missing, ask for it.
- A whole project or release: call `airworthiness-blocked-releases` with the
  project key, and with `releaseDate` when the user names a release date.

Never guess a release date that the user did not give. Without one, the tool uses
today, and you must say so in the answer.

## 2. Read the verdict correctly

The verdict is one of three values:

| Verdict | Meaning | What you say |
| --- | --- | --- |
| `BLOCKED` | At least one blocking finding. Releasing now would be non-compliant. | Say what is blocking, by code and by artefact key. |
| `REVIEW` | The gate cannot decide: data is missing, or the change is not approved. | Say exactly which field is missing and who can add it. |
| `CLEARED` | No blocking or review findings. Advisory findings may still exist. | Say it is cleared, and list any advisory findings. |

Findings carry stable codes. Quote the code, then explain it in one sentence.
Codes you will see: `AD_OVERDUE`, `AD_EVIDENCE_MISSING`, `AD_DUE_SOON`,
`AD_APPLICABILITY_UNKNOWN`, `OPEN_BLOCKER`, `DOWNSTREAM_OPEN`,
`CHANGE_NOT_APPROVED`, `AD_NOT_LINKED`, `SB_OPEN`.

## 3. Handle degraded evidence

If `coverage.twg.status` is not `ok`, the cross-project links and Confluence pages
could not be read. Say that the evidence is incomplete and that the verdict is
based on Jira links only. Do not describe missing graph data as "nothing
linked".

## 4. Record the decision only when asked

Call `airworthiness-record-decision` only when the user asks to record a release
or a hold. Pass `decision` as `released` or `held`.

- A `released` decision against a `BLOCKED` verdict is refused unless a note is
  supplied. Do not invent a justification: ask the user for the note, and for the
  name of the person who approved the override.
- After recording, repeat back the decision, the verdict, the fingerprint prefix
  from the result, and the comment that was written to the issue.

## 5. What you must not do

- Do not approve airworthiness. The app shows evidence; a licensed engineer
  approves.
- Do not soften a `BLOCKED` verdict into "mostly fine" or "likely fine".
- Do not read the fleet's directive register yourself and reason about it from
  memory. If the tool did not return it, it is not evidence.
