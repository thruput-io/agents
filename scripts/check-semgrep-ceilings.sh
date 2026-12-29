#!/usr/bin/env bash
set -euo pipefail

node -e '
const fs = require("node:fs");
const path = require("node:path");

const [rulesFile, refJsonFile, refRoot, headRoot] = process.argv.slice(1);
const allowed = new Set(
  fs.readFileSync(rulesFile, "utf8").split(/\r?\n/u).filter(Boolean),
);
const refResults = JSON.parse(fs.readFileSync(refJsonFile, "utf8")).results;
const headResults = JSON.parse(fs.readFileSync(0, "utf8")).results;

const TOP_DECL =
  /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function|class|interface|type|const|let|enum)\s+([A-Za-z0-9_$]+)/u;
const YAML_DECL = /^([A-Za-z0-9_.-]+):/u;

const bucketOf = (filePath) => {
  if (filePath.startsWith("schemas/")) return "schemas";
  if (filePath.startsWith("rules/")) return "rules";
  if (filePath.startsWith("tools/pr-review/")) return "pr-review-tool-new";
  if (filePath.startsWith("skills/pr-review/")) return "pr-review-tool-old";
  return "repo";
};

const makeSourceReader = (root) => {
  const cache = new Map();
  return (relPath) => {
    if (!cache.has(relPath)) {
      const bytes = fs.readFileSync(path.join(root, relPath));
      const text = bytes.toString("utf8");
      cache.set(relPath, { bytes, lines: text.split(/\r?\n/u) });
    }
    return cache.get(relPath);
  };
};

const declarationAt = (lines, lineNo) => {
  for (let i = Math.min(lineNo - 1, lines.length - 1); i >= 0; i -= 1) {
    const line = lines[i];
    const tsMatch = TOP_DECL.exec(line);
    if (tsMatch) return tsMatch[1];
    const yamlMatch = YAML_DECL.exec(line);
    if (yamlMatch) return yamlMatch[1];
  }
  return "<module>";
};

const indexFindings = (results, readSource) => {
  const byUnit = new Map();
  const byBucket = new Map();
  for (const hit of results) {
    if (!allowed.has(hit.check_id)) continue;
    const src = readSource(hit.path);
    const bucket = bucketOf(hit.path);
    const decl = declarationAt(src.lines, hit.start.line);
    const snippet = src.bytes
      .subarray(hit.start.offset, hit.end.offset)
      .toString("utf8")
      .trim();
    const unitKey = [bucket, decl, hit.check_id, snippet].join("\0");
    const bucketKey = [bucket, hit.check_id].join("\0");
    const unitList = byUnit.get(unitKey) ?? [];
    unitList.push(hit);
    byUnit.set(unitKey, unitList);
    byBucket.set(bucketKey, (byBucket.get(bucketKey) ?? 0) + 1);
  }
  return { byUnit, byBucket };
};

const refIndex = indexFindings(refResults, makeSourceReader(refRoot));
const headIndex = indexFindings(headResults, makeSourceReader(headRoot));
const errors = [];

for (const hit of headResults) {
  if (!allowed.has(hit.check_id)) {
    errors.push(
      hit.path + ":" + hit.start.line + ": " + hit.check_id + ": " + hit.extra.message,
    );
  }
}

for (const [unitKey, hits] of headIndex.byUnit.entries()) {
  const limit = (refIndex.byUnit.get(unitKey) ?? []).length;
  if (hits.length > limit) {
    const [bucket, decl, checkId] = unitKey.split("\0");
    for (const hit of hits.slice(limit)) {
      errors.push(
        hit.path + ":" + hit.start.line + ": " + checkId +
          " [" + bucket + "/" + decl + " " + hits.length + " > " + limit + "]: " +
          hit.extra.message,
      );
    }
  }
}

for (const [bucketKey, count] of headIndex.byBucket.entries()) {
  const limit = refIndex.byBucket.get(bucketKey) ?? 0;
  if (count > limit) {
    const [bucket, checkId] = bucketKey.split("\0");
    errors.push(bucket + ": " + checkId + ": " + count + " > " + limit);
  }
}

if (errors.length > 0) {
  for (const line of [...new Set(errors)].sort()) {
    process.stderr.write(line + "\n");
  }
  process.exit(1);
}
' -- "$1" "$2" "$3" "$PROJECT_ROOT"
