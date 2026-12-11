# The domain, in one page

Why an airworthiness gate is worth building, and what the app does and does not
model. Written for a judge who is not an aviation engineer, and for future-me who
will have forgotten the abbreviations.

## The four words that matter

| Term | What it means | Where it lives in the app |
| --- | --- | --- |
| **Airworthiness Directive (AD)** | A legally mandatory instruction from an airworthiness authority (FAA, EASA and others) to inspect, modify or limit an aircraft or part by a date or flight-hour limit. Flying with an open, applicable AD is not allowed. | A Jira issue labelled `airworthiness-directive` with `class: mandatory` |
| **Service Bulletin (SB)** | A manufacturer's instruction. Usually recommended, not mandatory; sometimes an AD makes one mandatory. | The same issue type with `class: recommended` |
| **MSN** (manufacturer serial number) | The airframe's serial number. Applicability is often written as a range, for example `1001-1150`. | `msn:` in the description block |
| **Part number (P/N)** | The component identity. An AD that touches a part applies to every aircraft carrying that part. | `parts:` in the description block |

## The decision the app supports

> A change is finished. Its aircraft is due out of the hangar on Friday. Can it fly?

Today that answer is assembled by hand: the engineer opens the directive register,
checks the serial range, checks whether the fatigue report was signed, checks whether
the manual revision was published. The app turns those four checks into rules with
codes, and shows the evidence behind each one.

## What the rules intentionally do not do

- **No risk score.** A "compliance score of 78%" would be meaningless and would be
  used to argue a release. The verdict is categorical.
- **No inference of missing data.** If the change does not state an aircraft or a
  part, the app returns `AD_APPLICABILITY_UNKNOWN` and says which field to add. It
  does not assume the worst or the best.
- **No approval.** The app records a decision an engineer made. It cannot make one.
  That boundary is in the UI text, in the agent's prompt and in the skill.
- **No manufactured precision.** Days are calendar days. A due date is a date, not a
  timestamp; there is no timezone reasoning to get wrong.

## Reading a verdict in the UI

```
BLOCKED  ENG-142  Replace MLG torque link bushing on MSN 1042
         Component Main landing gear · MSN 1042
         1 blocking  1 review
```

Opening it:

```
[blocking] AD 2026-14-07 is overdue                    AD_OVERDUE
           Mandatory compliance was due 2027-01-10, 5 day(s) before the
           planned release on 2027-01-15. MSN 1042 is inside 1001-1150.
           Evidence: AD-12 · rule R1

[review]   Change status is "In Review", not approved   CHANGE_NOT_APPROVED
           A change is released only from an approved state.
```

The `Evidence:` line is the point: a judge can click `AD-12` and read the directive
itself.

## Where the data comes from

Everything is ordinary Jira content plus the description block. That choice was
deliberate: it needs no admin configuration, no migration, no external register, and
it survives a reinstall. A real deployment would replace the block with a parts
register (Atlassian Assets is the natural home) — see "What's next" in the
submission.

## Fictional demo scenario

`tools/seed_demo.py` creates this in your own project. All directives and bulletins
are invented; the AD numbering format is realistic, the content is not:

- AD 2026-14-07: MLG torque link bushing inspection, MSN 1001-1150, part 2214-01, due
  2027-01-10, open → any change on MSN 1042 is blocked.
- AD 2025-19-03: cabin door seal chafing, MSN 1080-1200, closed → the door-seal
  change is cleared.
- SB 2214-02: optional bushing upgrade → advisory only.
- A fatigue test report in another project that blocks the material change → only
  visible through the Teamwork Graph.
