// Shared helpers for the Dockify scripts. Node 18+, no dependencies.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** Knowledge areas a test covers. Order is the order shown in the results. */
export const AREAS = ["purpose", "architecture", "flows", "behaviour", "stack", "conventions", "risks"];
export const DIFFICULTIES = ["easy", "medium", "hard"];

/** Test sizes. `cert` is a long, certification-style exam. */
export const MODES = {
  quick: { min: 20, max: 30, target: 25 },
  cert: { min: 50, max: 60, target: 55 },
};

// Never read into a prompt: secrets, keys, credentials. Checked on every path, at scan and validate time.
// Errs on the safe side: any file whose name mentions "secret" or "credential" is skipped, even code.
const SECRET =
  /(^|\/)(\.env(\..*)?|\.envrc|\.netrc|\.npmrc|\.pypirc|\.pgpass|\.htpasswd|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|.*\.(pem|key|p12|pfx|crt|cer|keystore|jks|kdbx|asc|gpg)|[^/]*(secret|credential)[^/]*|.*\.tfstate(\.backup)?|service-account.*\.json)$/i;
const GENERATED_DIR =
  /(^|\/)(node_modules|dist|build|out|coverage|vendor|target|\.git|\.next|\.nuxt|\.svelte-kit|\.turbo|\.cache|\.venv|venv|__pycache__|\.dockify|bin|obj)\//i;
const LOCKFILE =
  /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|bun\.lockb?|npm-shrinkwrap\.json|Cargo\.lock|poetry\.lock|Pipfile\.lock|uv\.lock|go\.sum|composer\.lock|Gemfile\.lock|packages\.lock\.json)$/i;
const BINARY_EXT =
  /\.(png|jpe?g|gif|webp|avif|ico|bmp|tiff?|svg|mp[34]|wav|ogg|webm|mov|avi|pdf|zip|tar|gz|tgz|bz2|7z|rar|jar|war|exe|dll|so|dylib|wasm|class|o|a|lib|bin|dat|db|sqlite3?|woff2?|ttf|otf|eot|psd|ai|sketch|fig|xlsx?|docx?|pptx?)$/i;
const MINIFIED = /\.min\.(js|css)$|\.map$|\.snap$/i;

export const MAX_FILE_BYTES = 300_000;

/** Whether a path must never be read (secrets, keys, credentials). */
export const isSecret = (path) => SECRET.test(path);

/** Whether a tracked file is worth studying: not secret, not generated, not binary, not a lockfile. */
export function isStudyable(path) {
  return !(isSecret(path) || GENERATED_DIR.test(path) || LOCKFILE.test(path) || BINARY_EXT.test(path) || MINIFIED.test(path));
}

/** Files that describe the stack. The Researcher reads them first. */
const MANIFEST =
  /(^|\/)(package\.json|pnpm-workspace\.yaml|tsconfig(\.[\w-]+)?\.json|pyproject\.toml|setup\.py|requirements[\w.-]*\.txt|Pipfile|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|settings\.gradle(\.kts)?|composer\.json|Gemfile|\w+\.csproj|\w+\.sln|mix\.exs|pubspec\.yaml|Dockerfile|docker-compose[\w.-]*\.ya?ml|compose\.ya?ml|Makefile|\.github\/workflows\/[\w.-]+\.ya?ml|\.gitlab-ci\.yml|vite\.config\.\w+|next\.config\.\w+|astro\.config\.\w+|turbo\.json|nx\.json)$/;
export const isManifest = (path) => MANIFEST.test(path);

/** Docs that explain the project in the team's own words. */
const DOC = /(^|\/)(README|ARCHITECTURE|CONTRIBUTING|AGENTS|CLAUDE|DESIGN|CHANGELOG)[\w.-]*\.(md|mdx|rst|txt)$|(^|\/)(docs?|adr|adrs|decisions)\/.+\.(md|mdx|rst)$/i;
export const isDoc = (path) => DOC.test(path);

/** Runs git in `root`. Returns stdout, or `undefined` when git fails (not a repo, no commits…). */
export function git(root, args) {
  try {
    return execFileSync("git", ["-C", root, ...args], {
      encoding: "utf8",
      maxBuffer: 512 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return undefined;
  }
}

/** `origin` as a browsable https URL (GitHub, GitLab, Bitbucket…) with credentials removed. */
export function browsableRemote(remote) {
  const url = (remote ?? "").trim();
  if (!url) return undefined;
  const ssh = /^(?:ssh:\/\/)?git@([^:/]+)[:/](.+?)(?:\.git)?$/.exec(url);
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`;
  if (/^https?:\/\//.test(url)) return url.replace(/\/\/[^@/]+@/, "//").replace(/\.git$/, "");
  return undefined;
}

export const readJson = (path) => JSON.parse(readFileSync(path, "utf8").replace(/^﻿/, ""));

/** Tiny `--flag value` / `--flag` parser. Positionals go to `_`. */
export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      out._.push(arg);
      continue;
    }
    const [key, inline] = arg.slice(2).split("=", 2);
    if (inline !== undefined) out[key] = inline;
    else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) out[key] = argv[++i];
    else out[key] = true;
  }
  return out;
}

/** Lowercase, accents and punctuation removed: for duplicate detection. */
export const normalize = (text) =>
  String(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
