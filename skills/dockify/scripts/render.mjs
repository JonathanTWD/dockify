#!/usr/bin/env node
// Last step of the Dockify skill: turns a validated quiz.json into one self-contained HTML file.
//
//   node render.mjs <quiz.json> [--out <file.html>] [--open]
//
// The HTML has no dependencies and works offline. Default out: quiz-<project>-<mode>-<date>.html next
// to quiz.json. --open opens it in the default browser.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs, readJson } from "./lib.mjs";

const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "quiz.html");
const PLACEHOLDER = '"__DOCKIFY_DATA__"';

/** Embeds the quiz in the template. `<` is escaped so no text can close the script tag. */
export function renderHtml(quiz, template = readFileSync(TEMPLATE, "utf8")) {
  if (!template.includes(PLACEHOLDER)) throw new Error("template has no data placeholder");
  const json = JSON.stringify(quiz)
    .replace(/</g, "\\u003c")
    .replaceAll(String.fromCharCode(0x2028), "\\u2028")
    .replaceAll(String.fromCharCode(0x2029), "\\u2029");
  return template.replace(PLACEHOLDER, () => json);
}

/** Opens a file in the default browser without a shell. Never fails the run: it only reports. */
function openInBrowser(file) {
  const [cmd, cmdArgs] =
    process.platform === "win32" ? ["explorer.exe", [file]] : [process.platform === "darwin" ? "open" : "xdg-open", [file]];
  try {
    const child = spawn(cmd, cmdArgs, { detached: true, stdio: "ignore" });
    child.on("error", () => console.log("Could not open a browser here; open the file above by hand."));
    child.unref();
  } catch {
    console.log("Could not open a browser here; open the file above by hand.");
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const input = args._[0];
  if (!input) {
    console.error("Usage: node render.mjs <quiz.json> [--out file.html] [--open]");
    process.exit(2);
  }
  const quiz = readJson(input);
  if (!Array.isArray(quiz?.questions) || quiz.questions.length === 0) {
    console.error("✖ quiz.json has no questions; run validate.mjs with --out first");
    process.exit(1);
  }
  const date = (quiz.meta?.generatedAt ?? new Date().toISOString()).slice(0, 10);
  const slug = String(quiz.meta?.project ?? "project")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const out = resolve(
    typeof args.out === "string" ? args.out : join(dirname(resolve(input)), `quiz-${slug}-${quiz.meta?.mode ?? "quick"}-${date}.html`),
  );
  writeFileSync(out, renderHtml(quiz));
  console.log(`✔ ${quiz.questions.length} questions → ${out}`);
  console.log(pathToFileURL(out).href);
  if (args.open) openInBrowser(out);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
