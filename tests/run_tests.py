#!/usr/bin/env python3
"""
Runs the JavaScript tests for Airworthiness Radar without Node.

The Forge functions are ES modules; this runner loads them into QuickJS with a
small, deliberately dumb transform that only strips `import`/`export` syntax
(regex-level, no bundling) and then executes the very same source that Forge
bundles. If a module cannot be loaded, the run fails loudly instead of skipping.

Usage:  python3 tests/run_tests.py [-v]
"""

from __future__ import annotations

import json
import pathlib
import sys

import quickjs

ROOT = pathlib.Path(__file__).resolve().parent.parent
TEST_DIR = "tests/js"


def read_source(path: str) -> str:
    target = ROOT / path
    if not target.exists():
        return ""
    return target.read_text(encoding="utf-8")


BOOTSTRAP = r"""
var __cache = {};
var __results = [];
var __pending = [];
var __isDone = false;

function __dirname(path) {
  var index = path.lastIndexOf('/');
  return index === -1 ? '' : path.slice(0, index);
}

function __normalize(path) {
  var parts = path.split('/');
  var out = [];
  for (var i = 0; i < parts.length; i += 1) {
    var part = parts[i];
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) throw new Error('Cannot resolve path outside the project: ' + path);
      out.pop();
      continue;
    }
    out.push(part);
  }
  return out.join('/');
}

function __transform(src) {
  var found = [];
  var text = src.replace(/export\s+async\s+function\s+([A-Za-z0-9_$]+)/g, function (_, name) {
    found.push(name);
    return 'async function ' + name;
  });
  text = text.replace(/export\s+function\s+([A-Za-z0-9_$]+)/g, function (_, name) {
    found.push(name);
    return 'function ' + name;
  });
  text = text.replace(/export\s+const\s+([A-Za-z0-9_$]+)/g, function (_, name) {
    found.push(name);
    return 'const ' + name;
  });
  text = text.replace(/export\s+let\s+([A-Za-z0-9_$]+)/g, function (_, name) {
    found.push(name);
    return 'let ' + name;
  });
  text = text.replace(
    /import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"];?/g,
    function (_, names, spec) {
      var cleaned = names
        .split(',')
        .map(function (item) { return item.trim(); })
        .filter(function (item) { return item.length > 0; })
        .join(', ');
      return 'const { ' + cleaned + ' } = require(' + JSON.stringify(spec) + ');';
    },
  );
  if (/\bimport\s+/.test(text)) {
    throw new Error('Unsupported import syntax left after transform:\n' + text.slice(0, 200));
  }
  if (found.length === 0) return text;
  return text + '\nreturn { ' + found.join(', ') + ' };\n';
}

function __compile(path) {
  var src = __readSource(path);
  if (!src) throw new Error('Module not found or empty: ' + path);
  var body = __transform(src);
  return new Function('require', body);
}

function __require(baseDir, spec) {
  if (spec.charAt(0) !== '.') {
    throw new Error('Only relative imports are supported in these tests, got: ' + spec);
  }
  var path = __normalize(baseDir + '/' + spec);
  if (Object.prototype.hasOwnProperty.call(__cache, path)) return __cache[path];
  var factory = __compile(path);
  var requireFromHere = function (next) { return __require(__dirname(path), next); };
  var exported = factory(requireFromHere) || {};
  __cache[path] = exported;
  return exported;
}

function __runTestFile(path) {
  var source = __readSource(path);
  if (!source) throw new Error('Test file not found: ' + path);
  var factory = new Function('require', source);
  factory(function (spec) { return __require(__dirname(path), spec); });
}

function test(name, fn) {
  try {
    var result = fn();
    if (result && typeof result.then === 'function') {
      __pending.push(
        result.then(
          function () { __results.push({ name: name, ok: true }); },
          function (error) {
            __results.push({ name: name, ok: false, error: String((error && error.message) || error) });
          },
        ),
      );
      return;
    }
    __results.push({ name: name, ok: true });
  } catch (error) {
    __results.push({ name: name, ok: false, error: String((error && error.message) || error) });
  }
}

function assertTrue(value, message) {
  if (!value) throw new Error(message || 'expected a truthy value, got ' + String(value));
}

function assertEqual(actual, expected, message) {
  var a = JSON.stringify(actual);
  var b = JSON.stringify(expected);
  if (a !== b) throw new Error((message || 'values differ') + '\n  expected: ' + b + '\n  actual:   ' + a);
}

function assertIncludes(haystack, needle, message) {
  if (String(haystack).indexOf(needle) === -1) {
    throw new Error((message || 'missing substring') + '\n  needle: ' + needle + '\n  in:     ' + String(haystack));
  }
}

function assertThrows(fn, message) {
  var threw = false;
  try {
    fn();
  } catch (error) {
    threw = true;
  }
  if (!threw) throw new Error(message || 'expected the call to throw');
}
"""


def main() -> int:
    verbose = "-v" in sys.argv
    context = quickjs.Context()
    context.add_callable("__readSource", read_source)
    context.eval(BOOTSTRAP)

    test_files = sorted(
        str(path.relative_to(ROOT)) for path in (ROOT / TEST_DIR).glob("*.test.js")
    )
    if not test_files:
        print("No test files found.")
        return 1

    for path in test_files:
        context.eval(f"__runTestFile({json.dumps(path)});")

    context.eval("Promise.all(__pending).then(function () { __isDone = true; });")
    for _ in range(50000):
        if context.eval("__isDone"):
            break
        context.execute_pending_job()
    if not context.eval("__isDone"):
        print("Timed out waiting for asynchronous tests to finish.")
        return 1

    results = json.loads(context.eval("JSON.stringify(__results)"))
    failures = [item for item in results if not item["ok"]]

    for item in results:
        if item["ok"] and not verbose:
            continue
        mark = "PASS" if item["ok"] else "FAIL"
        print(f"{mark}  {item['name']}")
        if not item["ok"]:
            print(f"      {item['error']}")

    print()
    print(f"{len(results) - len(failures)} passed, {len(failures)} failed, {len(results)} total")
    return 0 if failures else 1


if __name__ == "__main__":
    sys.exit(main())
