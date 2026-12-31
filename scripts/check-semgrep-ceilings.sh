#!/usr/bin/env bash
set -euo pipefail

node -e '
const fs = require("node:fs");
const path = require("node:path");

const [rulesFile, refJsonFile, refRoot, prevJsonFile, prevAstRaw, refAstRaw, headAstRaw, headRoot] =
  process.argv.slice(1);
const parseAst = (raw) => {
  const [prod, test, pts] = raw.trim().split(/\s+/u).map(Number);
  return { prod, test, pts };
};
const prevAst = parseAst(prevAstRaw);
const refAst = parseAst(refAstRaw);
const headAst = parseAst(headAstRaw);

const weights = new Map();
let defaultWeight = 50;
for (const line of fs.readFileSync(rulesFile, "utf8").split(/\r?\n/u).filter(Boolean)) {
  const [id, pts] = line.trim().split(/\s+/u);
  if (id === "*") defaultWeight = Number(pts);
  else weights.set(id, Number(pts));
}
const weightOf = (id) => weights.get(id) ?? defaultWeight;
const prevResults = JSON.parse(fs.readFileSync(prevJsonFile, "utf8")).results;
const refResults = JSON.parse(fs.readFileSync(refJsonFile, "utf8")).results;
const headResults = JSON.parse(fs.readFileSync(0, "utf8")).results;

const TOP_DECL =
  /^(?:export\s+)?(?:default\s+)?(?:abstract\s+)?(?:async\s+)?(?:function|class|interface|type|const|let|enum)\s+([A-Za-z0-9_$]+)/u;
const CLASS_DECL =
  /^(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z0-9_$]+)/u;
const MEMBER_DECL =
  /^(?:\t|  )(?!extends\b|implements\b)(?:(?:declare|private|protected|public|static|readonly|override|abstract|async|get|set)\s+)*([A-Za-z0-9_$#]+)\s*(?:\?\s*:|[<(:=;])/u;
const MODULE_STMT = /^(?:import\b|export\s*(?:type\s*)?\{|export\s*\*)/u;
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
      const full = path.join(root, relPath);
      if (!fs.existsSync(full)) return null;
      const bytes = fs.readFileSync(full);
      const lines = bytes.toString("utf8").split(/\r?\n/u);
      const units = [];
      const sliceOwners = [];
      const slices = new Map();
      const moduleLines = new Set();
      let curUnit = "<module>";
      let curSlice = "<module>";
      let curClass = null;
      for (const line of lines) {
        const cm = CLASS_DECL.exec(line);
        const tm = cm ? null : (TOP_DECL.exec(line) ?? YAML_DECL.exec(line));
        if (cm) {
          curUnit = curSlice = cm[1];
          curClass = /\{\s*\}/u.test(line) ? null : cm[1];
        } else if (tm) {
          curUnit = curSlice = tm[1];
          curClass = null;
        } else if (MODULE_STMT.test(line)) {
          curUnit = curSlice = "<module>";
          curClass = null;
        } else if (curClass !== null) {
          const mm = /^\}/u.test(line) ? null : MEMBER_DECL.exec(line);
          if (/^\}/u.test(line)) { curSlice = curClass; curClass = null; }
          else if (mm) curSlice = curClass + "." + mm[1];
        }
        units.push(curUnit);
        sliceOwners.push(curSlice);
        if (curSlice === "<module>") {
          const t = line.trim();
          if (t) moduleLines.add(t);
        } else slices.set(curSlice, (slices.get(curSlice) ?? "") + line + "\n");
      }
      cache.set(relPath, { bytes, lines, units, sliceOwners, slices, moduleLines });
    }
    return cache.get(relPath);
  };
};

const sumSmellPoints = (results) =>
  results.reduce((acc, hit) => acc + weightOf(hit.check_id), 0);

const indexFindings = (results, readSource) => {
  const byUnit = new Map();
  const byBucket = new Map();
  for (const hit of results) {
    const src = readSource(hit.path);
    const bucket = bucketOf(hit.path);
    const decl = src.units[Math.min(hit.start.line - 1, src.units.length - 1)] ?? "<module>";
    const snippet = src.bytes.subarray(hit.start.offset, hit.end.offset).toString("utf8").trim();
    const unitKey = [bucket, decl, hit.check_id, snippet].join("\0");
    const bucketKey = [bucket, hit.check_id].join("\0");
    const unitList = byUnit.get(unitKey) ?? [];
    unitList.push(hit);
    byUnit.set(unitKey, unitList);
    byBucket.set(bucketKey, (byBucket.get(bucketKey) ?? 0) + 1);
  }
  return { byUnit, byBucket, readSource };
};

const refIndex = indexFindings(refResults, makeSourceReader(refRoot));
const headIndex = indexFindings(headResults, makeSourceReader(headRoot));
const errors = [];

for (const hit of headResults) {
  if (!weights.has(hit.check_id)) {
    errors.push(hit.path + ":" + hit.start.line + ": " + hit.check_id + " [0 allowed]: " + hit.extra.message);
    continue;
  }
  const h = headIndex.readSource(hit.path);
  const r = refIndex.readSource(hit.path);
  const slice = h.sliceOwners[Math.min(hit.start.line - 1, h.sliceOwners.length - 1)] ?? "<module>";
  const trimmedHitLine = (h.lines[hit.start.line - 1] ?? "").trim();
  const touched = slice === "<module>"
    ? !r || !r.moduleLines.has(trimmedHitLine)
    : !r || (r.slices.get(slice) ?? "").trim() !== (h.slices.get(slice) ?? "").trim();
  if (touched) {
    errors.push(hit.path + ":" + hit.start.line + ": " + hit.check_id + " [touched " + bucketOf(hit.path) + "/" + slice + ": 0 allowed]: " + hit.extra.message);
  }
}

for (const [unitKey, hits] of headIndex.byUnit.entries()) {
  const limit = (refIndex.byUnit.get(unitKey) ?? []).length;
  if (hits.length > limit) {
    const [bucket, decl, checkId] = unitKey.split("\0");
    for (const hit of hits.slice(limit)) {
      errors.push(hit.path + ":" + hit.start.line + ": " + checkId + " [" + bucket + "/" + decl + " " + hits.length + " > " + limit + "]: " + hit.extra.message);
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

const listScoredTs = (root, dirs = ["tools/pr-review/src", "tools/pr-review/integration-test", "tools/pr-review/mock-server"], out = []) => {
  for (const dir of dirs) {
    const full = path.join(root, dir);
    if (!fs.existsSync(full)) continue;
    for (const e of fs.readdirSync(full, { withFileTypes: true })) {
      const rel = path.posix.join(dir, e.name);
      if (e.isDirectory() && e.name !== "generated") listScoredTs(root, [rel], out);
      else if (e.isFile() && e.name.endsWith(".ts") && !e.name.endsWith(".g.ts") && !e.name.startsWith("architecture")) out.push(rel);
    }
  }
  return out.sort();
};
const prevSmells = sumSmellPoints(prevResults);
const refSmells = sumSmellPoints(refResults);
const headSmells = sumSmellPoints(headResults);
const prevPoints = prevAst.pts + prevSmells;
const refPoints = refAst.pts + refSmells;
const headPoints = headAst.pts + headSmells;
const rFiles = listScoredTs(refRoot);
const hFiles = listScoredTs(headRoot);
const codeChanged = rFiles.join("\n") !== hFiles.join("\n") || hFiles.some((f) => !fs.readFileSync(path.join(refRoot, f)).equals(fs.readFileSync(path.join(headRoot, f))));
const pointCeiling = codeChanged && refSmells > 0 ? Math.max(refPoints - 1, prevPoints - 400) : refPoints;
process.stderr.write(
  "Debt points: prev=" + prevPoints + ", ref=" + refPoints + ", head=" + headPoints +
    ", ceiling=" + pointCeiling +
    " (prod AST @2pt: " + refAst.prod + "->" + headAst.prod +
    ", test AST @1pt: " + refAst.test + "->" + headAst.test +
    ", smells: " + refSmells + "->" + headSmells + ")\n",
);
if (headSmells > refSmells) errors.push("smell-points: " + headSmells + " > " + refSmells);
if (headPoints > pointCeiling) {
  errors.push("debt-points: " + headPoints + " > " + pointCeiling + " (max(ref - 1, prev - 400))");
}

if (errors.length > 0) {
  for (const line of [...new Set(errors)].sort()) {
    process.stderr.write(line + "\n");
  }
  process.exit(1);
}
' -- "$1" "$2" "$3" "$4" "$5" "$6" "$7" "$PROJECT_ROOT"
