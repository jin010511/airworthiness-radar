#!/usr/bin/env python3
"""
Manifest and wiring checks for the Forge app.

`forge deploy` validates the manifest against Atlassian's schema, but it needs an
authenticated Atlassian account. These tests check everything that can be checked
offline: required properties, every cross-reference between modules, the files the
manifest points at, and that every handler it names is actually exported by the
source that ships. Run with: python3 -m pytest tests/test_manifest.py -q
"""

from __future__ import annotations

import pathlib
import re

import pytest
import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "manifest.yml"

ALLOWED_RUNTIMES = {"nodejs22.x", "nodejs24.x", "nodejs26.x"}
ALLOWED_ACTION_VERBS = {"GET", "CREATE", "UPDATE", "DELETE", "TRIGGER"}
ALLOWED_INPUT_TYPES = {"string", "integer", "number", "boolean"}
REQUIRED_SCOPES = {
    "read:jira-work",
    "write:jira-work",
    "storage:app",
    "read:graph:issue:jira",
    "read:graph:page:confluence",
    "read:graph:user:atlassian",
}


@pytest.fixture(scope="module")
def manifest() -> dict:
    with MANIFEST_PATH.open(encoding="utf-8") as handle:
        return yaml.safe_load(handle)


def module_items(manifest: dict, name: str) -> list:
    modules = manifest.get("modules") or {}
    items = modules.get(name) or []
    assert isinstance(items, list), f"modules.{name} must be a list"
    return items


def action_keys(manifest: dict) -> set:
    return {item["key"] for item in module_items(manifest, "action")}


def function_keys(manifest: dict) -> set:
    return {item["key"] for item in module_items(manifest, "function")}


def test_app_identity(manifest):
    app = manifest["app"]
    assert re.fullmatch(
        r"ari:cloud:ecosystem::app/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
        app["id"],
    ), "app.id must be an app ARI (forge register replaces the placeholder)"
    assert app["runtime"]["name"] in ALLOWED_RUNTIMES


def test_rovo_metadata(manifest):
    rovo = manifest["app"]["rovo"]
    assert len(rovo["tag"]) <= 8
    assert 0 < len(rovo["description"]) <= 100
    keywords = rovo["keywords"]
    assert keywords and sum(len(word) for word in keywords) <= 50


def test_every_module_has_a_valid_key(manifest):
    seen = {}
    for name, items in manifest["modules"].items():
        for item in items:
            key = item.get("key")
            assert key, f"module {name} entry without key"
            assert re.fullmatch(r"[A-Za-z0-9_-]+", key), f"invalid module key {key}"
            assert key not in seen, f"duplicate module key {key} in {name} and {seen.get(key)}"
            seen[key] = name


def test_functions_point_at_exported_handlers(manifest):
    for item in module_items(manifest, "function"):
        handler = item["handler"]
        file_part, export = handler.split(".", 1)
        candidates = [ROOT / f"{file_part}.js", ROOT / "src" / f"{file_part}.js"]
        source_path = next((path for path in candidates if path.exists()), None)
        assert source_path, f"{handler}: no source file at {candidates}"
        source = source_path.read_text(encoding="utf-8")
        assert re.search(
            rf"export\s+const\s+{re.escape(export)}\s*=", source
        ), f"{handler}: {export} is not exported by {file_part}.js"

def test_actions_reference_real_functions(manifest):
    functions = function_keys(manifest)
    keys = set()
    for item in module_items(manifest, "action"):
        key = item["key"]
        assert key not in keys, f"duplicate action key {key}"
        keys.add(key)
        assert len(key) < 64, f"action key {key} must be under 64 characters"
        assert item["function"] in functions, f"{key}: unknown function module {item['function']}"
        assert item["actionVerb"] in ALLOWED_ACTION_VERBS
        assert item["description"].strip(), f"{key}: description is used by the LLM, it cannot be empty"
        inputs = item.get("inputs")
        assert isinstance(inputs, dict) and inputs, f"{key}: Rovo actions must declare inputs"
        for input_name, spec in inputs.items():
            assert spec["type"] in ALLOWED_INPUT_TYPES, f"{key}.{input_name}: bad type {spec['type']}"
            assert isinstance(spec["required"], bool)
            assert spec["description"].strip()


def test_ui_modules_are_wired(manifest):
    resource_keys = {item["key"] for item in manifest["resources"]}
    for name in ("jira:projectPage", "jira:issuePanel"):
        for item in module_items(manifest, name):
            assert item["resource"] in resource_keys, f"{name}: unknown resource {item['resource']}"
            assert item["render"] == "native", f"{name}: expected UI Kit render"
            assert item["resolver"]["function"] in function_keys(manifest)
            resource = next(r for r in manifest["resources"] if r["key"] == item["resource"])
            entry = ROOT / resource["path"]
            if entry.is_dir():
                entry = entry / "index.jsx"
            assert entry.exists(), f"{name}: missing UI entry {entry}"
            assert entry.read_text(encoding="utf-8").count("export default") == 1


def test_icons_exist(manifest):
    resources = {item["key"]: item["path"] for item in manifest["resources"]}
    for name, items in manifest["modules"].items():
        for item in items:
            icon = item.get("icon")
            if not icon:
                continue
            match = re.fullmatch(r"resource:([A-Za-z0-9_-]+);(.+)", icon)
            assert match, f"{name}: unexpected icon reference {icon}"
            resource, path = match.groups()
            assert resource in resources, f"{name}: icon resource {resource} is not declared"
            assert (ROOT / resources[resource] / path).exists(), f"{name}: icon file missing {path}"


def test_mcp_module_exposes_existing_actions(manifest):
    mcp = module_items(manifest, "rovo:mcp")
    assert len(mcp) == 1, "at most one rovo:mcp module per app"
    actions = action_keys(manifest)
    tools = mcp[0]["tools"]
    assert 0 < len(tools) <= 50
    assert len(mcp[0]["name"]) <= 30
    for tool in tools:
        assert tool in actions, f"rovo:mcp tool {tool} is not an action"


def test_agent_references_existing_actions_and_skills(manifest):
    actions = action_keys(manifest)
    skills = {item["key"] for item in module_items(manifest, "rovo:skill")}
    for agent in module_items(manifest, "rovo:agent"):
        assert len(agent["name"]) <= 30, "agent name must fit 30 characters"
        assert agent["prompt"].strip()
        for action in agent.get("actions") or []:
            assert action in actions, f"agent action {action} is not declared"
        for skill in agent.get("skills") or []:
            assert skill in skills, f"agent skill {skill} is not declared"
        assert len(agent.get("conversationStarters") or []) >= 1


def test_skills_follow_the_agent_skills_format(manifest):
    actions = action_keys(manifest)
    for skill in module_items(manifest, "rovo:skill"):
        directory = ROOT / skill["source"]["dir"]
        skill_file = directory / "SKILL.md"
        assert skill_file.exists(), f"{skill['key']}: SKILL.md missing"
        text = skill_file.read_text(encoding="utf-8")
        assert text.startswith("---\n"), "SKILL.md needs YAML frontmatter"
        frontmatter = yaml.safe_load(text.split("---\n")[1])
        assert frontmatter["name"] == directory.name, "frontmatter name must match the directory name"
        assert re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", frontmatter["name"])
        assert len(frontmatter["name"]) <= 55
        assert 50 <= len(frontmatter["description"]) <= 1024
        for tool in (skill.get("dependencies") or {}).get("tools", []):
            assert tool in actions, f"{skill['key']}: dependency {tool} is not an action"
        assert len(text) > 400, "the skill body must actually explain the workflow"


def test_permissions_cover_every_api_the_app_uses(manifest):
    scopes = set(manifest["permissions"]["scopes"])
    assert REQUIRED_SCOPES <= scopes, f"missing scopes: {sorted(REQUIRED_SCOPES - scopes)}"
    for scope in scopes:
        assert scope.startswith(("read:", "write:", "storage:", "manage:")), f"unexpected scope {scope}"


def test_sources_do_not_reach_outside_forge(manifest):
    """The app claims no external egress; this keeps that claim true by construction."""
    offenders = []
    for path in (ROOT / "src").rglob("*.js"):
        text = path.read_text(encoding="utf-8")
        if re.search(r"\bfetch\s*\(", text) or "undici" in text or "axios" in text:
            offenders.append(str(path.relative_to(ROOT)))
    assert not offenders, f"unexpected network calls in {offenders}"
    assert "remotes" not in manifest


def test_every_bonus_category_the_submission_claims_is_backed(manifest):
    """The submission lists bonus categories; each one must have its module."""
    assert module_items(manifest, "rovo:agent"), "Best Agents needs rovo:agent"
    assert module_items(manifest, "rovo:mcp"), "Best app with Atlassian MCP needs rovo:mcp"
    twg_source = (ROOT / "src" / "services" / "twg.js").read_text(encoding="utf-8")
    assert "requestTeamworkGraph" in twg_source, "Teamwork Graph bonus needs a real graph call"
    assert "read:graph:issue:jira" in manifest["permissions"]["scopes"]
