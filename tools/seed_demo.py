#!/usr/bin/env python3
"""
Seed a Jira project with the demo dataset used in the Codegeist video.

The data is fictional. It is ordinary Jira content, created through the REST API
with your own credentials, so the app is judged against real issues, real links
and a real Teamwork Graph — nothing in the app pretends a fake backend exists.

Usage:
  export JIRA_BASE_URL="https://your-site.atlassian.net"
  export JIRA_EMAIL="you@example.com"
  export JIRA_API_TOKEN="..."          # https://id.atlassian.com/manage-profile/security/api-tokens
  export JIRA_PROJECT_KEY="ENG"
  python3 tools/seed_demo.py --dry-run   # print what would be created
  python3 tools/seed_demo.py             # create it

The script is idempotent: the keys it created are written to
tools/.seed-state.json and skipped on the next run.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import pathlib
import sys

import requests

STATE_PATH = pathlib.Path(__file__).resolve().parent / ".seed-state.json"

DIRECTIVES = [
    {
        "ref": "ad-torque-link",
        "summary": "AD 2026-14-07 — MLG torque link bushing repetitive inspection",
        "meta": [
            "airworthiness:",
            "  ad: AD 2026-14-07",
            "  class: mandatory",
            "  msn: 1001-1150",
            "  parts: 2214-01",
            "  due: 2027-01-10",
            "  component: Main landing gear",
        ],
        "body": "Fictional directive used for the demo. Requires a repetitive inspection of the "
        "main landing gear torque link bushing every 300 flight hours.",
        "labels": ["airworthiness-directive", "demo"],
        "done": False,
    },
    {
        "ref": "ad-door-seal",
        "summary": "AD 2025-19-03 — Cabin door seal chafing",
        "meta": [
            "airworthiness:",
            "  ad: AD 2025-19-03",
            "  class: mandatory",
            "  msn: 1080-1200",
            "  parts: 4402-11",
            "  due: 2027-08-31",
            "  component: Cabin door",
        ],
        "body": "Fictional directive used for the demo. Requires a one-time seal replacement.",
        "labels": ["airworthiness-directive", "demo"],
        "done": True,
    },
    {
        "ref": "sb-bushing-upgrade",
        "summary": "SB 2214-02 — Optional bushing upgrade",
        "meta": [
            "airworthiness:",
            "  ad: SB 2214-02",
            "  class: recommended",
            "  parts: 2214-01",
            "  component: Main landing gear",
        ],
        "body": "Fictional service bulletin used for the demo. Recommended, not mandatory.",
        "labels": ["airworthiness-directive", "demo"],
        "done": False,
    },
]

CHANGES = [
    {
        "ref": "chg-bushing-1042",
        "summary": "Replace MLG torque link bushing on MSN 1042",
        "meta": [
            "airworthiness:",
            "  msn: 1042",
            "  parts: 2214-01",
            "  component: Main landing gear",
        ],
        "body": "Bushing found worn beyond limits during A-check. Replacement part is the upgraded bushing.",
        "labels": ["airworthiness-change", "demo"],
        "links": [("Relates", "ad-torque-link")],
        "expect": "BLOCKED — AD_OVERDUE (due 2027-01-10) and CHANGE_NOT_APPROVED while the issue is open",
    },
    {
        "ref": "chg-door-seal-1102",
        "summary": "Cabin door seal rework, MSN 1102",
        "meta": [
            "airworthiness:",
            "  msn: 1102",
            "  parts: 4402-11",
            "  component: Cabin door",
        ],
        "body": "Seal replaced as required by AD 2025-19-03; directive issue is closed.",
        "labels": ["airworthiness-change", "demo"],
        "links": [("Relates", "ad-door-seal")],
        "expect": "CLEARED — the only applicable directive is closed",
    },
    {
        "ref": "chg-avionics-bracket",
        "summary": "Avionics bracket rework",
        "meta": None,
        "body": "No airworthiness metadata and no linked directive: the gate must ask for the data "
        "instead of assuming the change is harmless.",
        "labels": ["airworthiness-change", "demo"],
        "links": [],
        "expect": "REVIEW — AD_NOT_LINKED advisory plus CHANGE_NOT_APPROVED while the issue is open",
    },
    {
        "ref": "chg-bushing-material",
        "summary": "Bushing material change (P/N 2214-01, MSN 1042)",
        "meta": [
            "airworthiness:",
            "  msn: 1042",
            "  parts: 2214-01",
            "  component: Main landing gear",
        ],
        "body": "Material substitution proposed by the supplier.",
        "labels": ["airworthiness-change", "demo"],
        "links": [("Relates", "ad-torque-link"), ("Blocks", "chg-bushing-1042")],
        "expect": "BLOCKED — AD_OVERDUE and OPEN_BLOCKER once the blocking item exists",
    },
]

BLOCKER = {
    "ref": "chg-fatigue-report",
    "summary": "MLG fatigue test report sign-off",
    "meta": None,
    "body": "Fictional blocker used for the demo: the material change cannot proceed until this is signed off.",
    "labels": ["demo"],
    "expect": "not labelled airworthiness-change, so it never appears as a change itself",
}


def adf(body_text: str, meta_lines: list | None) -> dict:
    content = []
    if body_text:
        content.append({"type": "paragraph", "content": [{"type": "text", "text": body_text}]})
    if meta_lines:
        content.append(
            {
                "type": "codeBlock",
                "attrs": {"language": "text"},
                "content": [{"type": "text", "text": "\n".join(meta_lines)}],
            }
        )
    return {"type": "doc", "version": 1, "content": content}


class Jira:
    def __init__(self, base_url: str, email: str, token: str, dry_run: bool):
        self.base_url = base_url.rstrip("/")
        self.dry_run = dry_run
        credential = base64.b64encode(f"{email}:{token}".encode()).decode()
        self.session = requests.Session()
        self.session.headers.update(
            {"Authorization": f"Basic {credential}", "Accept": "application/json"}
        )
        self.calls = 0

    def request(self, method: str, path: str, payload: dict | None = None) -> dict:
        url = f"{self.base_url}{path}"
        if self.dry_run and method != "GET":
            print(f"[dry-run] {method} {path} {json.dumps(payload, ensure_ascii=False)[:300]}")
            return {}
        self.calls += 1
        response = self.session.request(method, url, json=payload, timeout=30)
        if response.status_code >= 400:
            raise SystemExit(f"{method} {path} failed {response.status_code}: {response.text[:500]}")
        return response.json() if response.content else {}

    def issue_types(self, project_key: str) -> list:
        body = self.request("GET", f"/rest/api/3/issue/createmeta/{project_key}/issuetypes")
        return body.get("issueTypes", body.get("values", []))

    def create_issue(self, project_key: str, issue_type_id: str, item: dict) -> str:
        if self.dry_run:
            print(f"[dry-run] create {item['summary']} in {project_key} as type {issue_type_id}")
            return f"DRY-{item['ref']}"
        body = self.request(
            "POST",
            "/rest/api/3/issue",
            {
                "fields": {
                    "project": {"key": project_key},
                    "issuetype": {"id": issue_type_id},
                    "summary": item["summary"],
                    "labels": item.get("labels", []),
                    "description": adf(item.get("body", ""), item.get("meta")),
                }
            },
        )
        return body["key"]

    def link(self, type_name: str, outward: str, inward: str) -> None:
        self.request(
            "POST",
            "/rest/api/3/issueLink",
            {
                "type": {"name": type_name},
                "outwardIssue": {"key": outward},
                "inwardIssue": {"key": inward},
            },
        )

    def transitions(self, key: str) -> list:
        body = self.request("GET", f"/rest/api/3/issue/{key}/transitions")
        return body.get("transitions", [])

    def transition(self, key: str, transition_id: str) -> None:
        self.request("POST", f"/rest/api/3/issue/{key}/transitions", {"transition": {"id": transition_id}})


def load_state() -> dict:
    if STATE_PATH.exists():
        return json.loads(STATE_PATH.read_text())
    return {}


def save_state(state: dict) -> None:
    STATE_PATH.write_text(json.dumps(state, indent=2, ensure_ascii=False))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="print the calls without creating anything")
    args = parser.parse_args()

    base_url = os.environ.get("JIRA_BASE_URL", "")
    email = os.environ.get("JIRA_EMAIL", "")
    token = os.environ.get("JIRA_API_TOKEN", "")
    project_key = os.environ.get("JIRA_PROJECT_KEY", "")
    if not args.dry_run and not all([base_url, email, token, project_key]):
        print("Set JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN and JIRA_PROJECT_KEY first.")
        return 2

    jira = Jira(base_url, email, token, args.dry_run)
    state = load_state()

    types = [] if args.dry_run else jira.issue_types(project_key)
    if args.dry_run:
        task_type = "TASK"
    else:
        by_name = {item["name"].lower(): item["id"] for item in types if not item.get("subtask")}
        task_type = by_name.get("task") or next(iter(by_name.values()), None)
        if not task_type:
            print("The project has no issue type the script can use.")
            return 1

    keys = dict(state.get("keys", {}))
    for item in DIRECTIVES + [BLOCKER] + CHANGES:
        if item["ref"] in keys:
            print(f"skip {item['ref']} (already {keys[item['ref']]})")
            continue
        keys[item["ref"]] = jira.create_issue(project_key, task_type, item)

    if not args.dry_run:
        for item in CHANGES:
            for type_name, target_ref in item.get("links", []):
                if type_name == "Blocks":
                    jira.link("Blocks", keys[target_ref], keys[item["ref"]])
                else:
                    jira.link("Relates", keys[item["ref"]], keys[target_ref])

        door = keys.get("chg-door-seal-1102")
        if door:
            done = next(
                (t for t in jira.transitions(door) if t["name"].lower() in {"done", "closed", "released"}),
                None,
            )
            if done:
                jira.transition(door, done["id"])
                print(f"moved {door} to {done['name']}")
            else:
                print(
                    f"NOTE: move {door} to a done status by hand so it demonstrates the CLEARED case."
                )

    save_state({"projectKey": project_key, "keys": keys})
    print()
    print(f"Created in {project_key or 'the project'}: {len(keys)} issues. API calls: {jira.calls}")
    for item in CHANGES:
        print(f"  {keys.get(item['ref'], '?'):10s} {item['summary']}")
        print(f"             expected: {item['expect']}")
    print()
    print("Open the project page in Jira, choose a release date such as 2027-01-15, and run the gate.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
