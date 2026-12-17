#!/usr/bin/env node
// Step 1 of the Dockify skill: a safe inventory of the project.
//
//   node scan.mjs [--repo <path>] [--out <dir>]
//
// Writes <out>/scan.json: the files the agents may read (secrets, generated files, lockfiles and
// binaries are left out), stack manifests, docs, git facts and change hotspots. Reads no file contents
// except to count lines. Default out: <repo>/.dockify/work
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import {
  browsableRemote,
  git,
  isDoc,
  isManifest,
  isSecret,
  isStudyable,
  MAX_FILE_BYTES,
  parseArgs,
} from "./lib.mjs";

const args = parseArgs(process.argv.slice(2));
const root = resolve(args.repo ?? process.cwd());
const out = resolve(args.out ?? join(root, ".dockify", "work"));
if (!existsSync(root)) fail(`Repository not found: ${root}`);

const inGit = git(root, ["rev-parse", "--is-inside-work-tree"])?.trim() === "true";
const top = inGit ? resolve(git(root, ["rev-parse", "--show-toplevel"]).trim()) : root;

// Tracked files when the project is a git repo (respects .gitignore), a filtered walk otherwise.
const candidates = inGit
  ? git(top, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"])
      .split("\0")
      .filter(Boolean)
  : walk(top);

let skippedSecrets = 0;
let skippedOther = 0;
const files = [];
for (const path of candidates) {
  if (isSecret(path)) {
    skippedSecrets++;
    continue;
  }
  if (!isStudyable(path)) {
    skippedOther++;
    continue;
  }
  const full = join(top, path);
  let size;
  try {
    const stat = statSync(full);
    if (!stat.isFile()) continue;
    size = stat.size;
  } catch {
    continue; // deleted but still in the index
  }
  if (size === 0 || size > MAX_FILE_BYTES) {
    skippedOther++;
    continue;
  }
  const content = readFileSync(full);
  if (content.includes(0)) {
    skippedOther++; // binary without a known extension
    continue;
  }
  const text = content.toString("utf8");
  const lines = text.length === 0 ? 0 : text.split(/\r?\n/).length - (text.endsWith("\n") ? 1 : 0);
  files.push({ path, lines });
}
files.sort((a, b) => a.path.localeCompare(b.path));

const commit = inGit ? git(top, ["rev-parse", "HEAD"])?.trim() : undefined;
const scan = {
  project: basename(top),
  root: top,
  generatedAt: new Date().toISOString(),
  git: inGit
    ? {
        commit: commit || undefined,
        branch: git(top, ["rev-parse", "--abbrev-ref", "HEAD"])?.trim(),
        remote: browsableRemote(git(top, ["remote", "get-url", "origin"])),
        dirty: (git(top, ["status", "--porcelain"]) ?? "").trim().length > 0,
        commits: Number(git(top, ["rev-list", "--count", "HEAD"])?.trim() ?? 0) || 0,
      }
    : undefined,
  totals: {
    files: files.length,
    lines: files.reduce((n, f) => n + f.lines, 0),
    skippedSecrets,
    skippedOther,
  },
  manifests: files.filter((f) => isManifest(f.path)).map((f) => f.path),
  docs: files.filter((f) => isDoc(f.path)).map((f) => f.path),
  hotspots: inGit && commit ? hotspots(top, new Set(files.map((f) => f.path))) : [],
  folders: folders(files),
  files,
};

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "scan.json"), `${JSON.stringify(scan, null, 2)}\n`);
if (inGit) excludeDockify(top);

const kloc = (scan.totals.lines / 1000).toFixed(1);
console.log(`Project: ${scan.project}${scan.git?.commit ? ` @ ${scan.git.commit.slice(0, 12)}` : " (not a git repo)"}`);
console.log(`Readable files: ${scan.totals.files} (${kloc}k lines) · skipped: ${skippedSecrets} secret, ${skippedOther} generated/binary/lock`);
console.log(`Manifests: ${scan.manifests.length} · docs: ${scan.docs.length} · hotspots: ${scan.hotspots.length}`);
console.log(`Top folders: ${scan.folders.slice(0, 8).map((f) => `${f.path} (${f.files})`).join(", ")}`);
console.log(`Wrote ${relative(process.cwd(), join(out, "scan.json")) || join(out, "scan.json")}`);

/** Most changed files in the last 500 commits: where the action is. */
function hotspots(repo, readable) {
  const log = git(repo, ["log", "--no-merges", "-n", "500", "--name-only", "--format="]) ?? "";
  const counts = new Map();
  for (const line of log.split(/\r?\n/)) {
    if (readable.has(line)) counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 25)
    .map(([path, commits]) => ({ path, commits }));
}

/** Size of each folder up to two levels deep, biggest first: a first map of the project. */
function folders(list) {
  const sizes = new Map();
  for (const { path, lines } of list) {
    const parts = path.split("/").slice(0, -1);
    const key = parts.length === 0 ? "." : parts.slice(0, 2).join("/");
    const entry = sizes.get(key) ?? { path: key, files: 0, lines: 0 };
    entry.files++;
    entry.lines += lines;
    sizes.set(key, entry);
  }
  return [...sizes.values()].sort((a, b) => b.lines - a.lines);
}

/** Keeps Dockify output out of commits without touching tracked files (.git/info/exclude is local). */
function excludeDockify(repo) {
  const gitDir = git(repo, ["rev-parse", "--git-dir"])?.trim();
  if (!gitDir) return;
  const exclude = join(resolve(repo, gitDir), "info", "exclude");
  try {
    const current = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
    if (!/^\/?\.dockify\/?$/m.test(current)) {
      mkdirSync(join(resolve(repo, gitDir), "info"), { recursive: true });
      appendFileSync(exclude, `${current && !current.endsWith("\n") ? "\n" : ""}.dockify/\n`);
    }
  } catch {
    // Not fatal: the user can ignore .dockify/ themselves.
  }
}

function walk(dir, base = dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const rel = relative(base, full).split(sep).join("/");
    if (entry.isDirectory()) {
      if (!isStudyable(`${rel}/x`)) continue;
      walk(full, base, acc);
    } else if (entry.isFile()) acc.push(rel);
  }
  return acc;
}

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}
