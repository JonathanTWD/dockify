#!/usr/bin/env node
// Deterministic quality gate for the questions written by the Examiner.
//
//   node validate.mjs <questions.json | dir> --scan <scan.json> --mode quick|cert
//        [--out <quiz.json>] [--model <id>] [--effort <level>] [--language es|en] [--draft]
//
// Merges every question file, checks each question (see `checkQuestion`) and the test as a whole
// (size for the mode, duplicates, area coverage). Prints one line per problem with the question's
// file and index so it can be fixed, and exits 1 on errors. With --out, writes the merged quiz with ids
// and metadata, ready for render.mjs. --draft skips the size check (validate one area at a time).
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { AREAS, DIFFICULTIES, isSecret, MODES, normalize, parseArgs, readJson } from "./lib.mjs";

const NAME_OR_LINE_QUESTION =
  /\b(which|what) line\b|\bline numbers?\b|\bon line \d|\bn[uú]mero de l[ií]nea|\bqu[eé] l[ií]nea\b|\ben la l[ií]nea \d|\bl[ií]neas? \d+\s*[-–]\s*\d+/i;
const LINE_ONLY_OPTION = /^\s*(line|l[ií]nea)s?\s*\d+(\s*[-–]\s*\d+)?\s*\.?\s*$/i;
const CATCH_ALL_OPTION =
  /\b(all|none) of the (above|others)\b|\b(todas|ninguna) (de )?las (anteriores|dem[aá]s)\b|\bboth [a-e] and [a-e]\b/i;

/** Problems with one question. `files` maps readable paths to their line count (from scan.json). */
export function checkQuestion(q, files) {
  const errors = [];
  const warnings = [];
  if (!q || typeof q !== "object") return { errors: ["not an object"], warnings };

  if (!AREAS.includes(q.area)) errors.push(`area must be one of ${AREAS.join(", ")}`);
  if (!DIFFICULTIES.includes(q.difficulty)) errors.push(`difficulty must be one of ${DIFFICULTIES.join(", ")}`);
  if (typeof q.question !== "string" || q.question.trim().length < 15) errors.push("question text is missing or too short");
  if (typeof q.explanation !== "string" || q.explanation.trim().length < 20)
    errors.push("explanation (why the correct answer is right, with what the code shows) is missing or too short");

  if (typeof q.question === "string" && NAME_OR_LINE_QUESTION.test(q.question))
    errors.push("asks about line numbers: ask about behaviour, design or consequences instead");

  const options = Array.isArray(q.options) ? q.options : [];
  if (options.length < 4 || options.length > 5) errors.push(`needs 4 or 5 options, has ${options.length}`);
  const correct = options.filter((o) => o?.correct === true).length;
  if (correct !== 1) errors.push(`needs exactly one correct option, has ${correct}`);
  const texts = options.map((o) => (typeof o?.text === "string" ? o.text.trim() : ""));
  if (texts.some((t) => t.length === 0)) errors.push("every option needs a text");
  if (new Set(texts.map(normalize)).size !== texts.length) errors.push("two options say the same thing");
  if (texts.some((t) => CATCH_ALL_OPTION.test(t))) errors.push('no "all/none of the above" options');
  if (texts.some((t) => LINE_ONLY_OPTION.test(t))) errors.push("options must not be bare line numbers");
  if (options.some((o) => typeof o?.why !== "string" || o.why.trim().length < 5))
    errors.push("every option needs a `why` (why it is right or wrong)");

  // A correct option much longer than the rest gives the answer away.
  const correctText = options.find((o) => o?.correct === true)?.text ?? "";
  const others = texts.filter((t) => t !== correctText.trim());
  const avg = others.reduce((n, t) => n + t.length, 0) / Math.max(1, others.length);
  if (correctText.length > 40 && correctText.length > avg * 1.6)
    warnings.push("the correct option is much longer than the others; balance their length");

  const sources = Array.isArray(q.sources) ? q.sources : [];
  if (sources.length === 0) errors.push("needs at least one source {path, start, end}");
  for (const s of sources) {
    const where = `${s?.path}:${s?.start}-${s?.end}`;
    if (typeof s?.path !== "string" || !s.path) {
      errors.push("source without path");
      continue;
    }
    if (isSecret(s.path)) {
      errors.push(`source ${s.path} is a secret file and must not be cited`);
      continue;
    }
    if (!files.has(s.path)) {
      errors.push(`source ${s.path} is not a readable project file (check the path against scan.json)`);
      continue;
    }
    const lines = files.get(s.path);
    if (!Number.isInteger(s.start) || !Number.isInteger(s.end) || s.start < 1 || s.end < s.start)
      errors.push(`source ${where}: start/end must be line numbers with start <= end`);
    else if (s.end > lines) errors.push(`source ${where}: the file has only ${lines} lines`);
    else if (s.end - s.start > 80) warnings.push(`source ${where} spans ${s.end - s.start + 1} lines; cite the part that proves the answer`);
  }
  return { errors, warnings };
}

/** Problems of the whole test: size for the mode, duplicates, coverage. */
export function checkQuiz(questions, mode, { draft = false } = {}) {
  const errors = [];
  const warnings = [];
  const limits = MODES[mode];
  if (!limits) errors.push(`unknown mode "${mode}" (use ${Object.keys(MODES).join(" or ")})`);
  else if (!draft && (questions.length < limits.min || questions.length > limits.max))
    errors.push(`${mode} tests have ${limits.min}-${limits.max} questions, this one has ${questions.length}`);

  const seen = new Map();
  questions.forEach((q, i) => {
    const key = normalize(q?.question ?? "");
    if (!key) return;
    for (const [other, j] of seen) {
      if (other === key || similarity(other, key) > 0.85) {
        errors.push(`questions #${j + 1} and #${i + 1} are near-duplicates: keep one`);
        return;
      }
    }
    seen.set(key, i);
  });

  if (!draft) {
    const used = new Set(questions.map((q) => q?.area));
    const missing = ["purpose", "architecture", "flows", "behaviour", "stack"].filter((a) => !used.has(a));
    if (missing.length > 0) warnings.push(`no questions about: ${missing.join(", ")}`);
    const counts = DIFFICULTIES.map((d) => questions.filter((q) => q?.difficulty === d).length);
    if (questions.length >= 20 && counts[2] < questions.length * 0.15)
      warnings.push(`only ${counts[2]} hard questions; aim for at least 20%`);
  }
  return { errors, warnings };
}

/** Jaccard similarity of word sets. */
function similarity(a, b) {
  const x = new Set(a.split(" "));
  const y = new Set(b.split(" "));
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared / (x.size + y.size - shared);
}

/** Reads one question file: `{ questions: [...] }` or a bare array. */
function loadFile(path) {
  const data = readJson(path);
  const list = Array.isArray(data) ? data : data?.questions;
  if (!Array.isArray(list)) throw new Error(`${path}: expected { "questions": [...] } or an array`);
  return list;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const input = args._[0];
  if (!input || !args.scan) {
    console.error("Usage: node validate.mjs <questions.json|dir> --scan <scan.json> --mode quick|cert [--out quiz.json]");
    process.exit(2);
  }
  const mode = args.mode ?? "quick";
  const scan = readJson(args.scan);
  const files = new Map(scan.files.map((f) => [f.path, f.lines]));

  const inputPath = resolve(input);
  const sources = statSync(inputPath).isDirectory()
    ? readdirSync(inputPath)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => join(inputPath, f))
    : [inputPath];

  const questions = [];
  const origin = [];
  let errorCount = 0;
  let warningCount = 0;
  for (const file of sources) {
    let list;
    try {
      list = loadFile(file);
    } catch (error) {
      console.log(`✖ ${error.message}`);
      errorCount++;
      continue;
    }
    list.forEach((q, i) => {
      const { errors, warnings } = checkQuestion(q, files);
      const label = `${file.split(/[\\/]/).at(-1)} #${i + 1}${q?.area ? ` [${q.area}]` : ""}`;
      for (const e of errors) console.log(`✖ ${label}: ${e}`);
      for (const w of warnings) console.log(`⚠ ${label}: ${w}`);
      errorCount += errors.length;
      warningCount += warnings.length;
      questions.push(q);
      origin.push(label);
    });
  }

  const quiz = checkQuiz(questions, mode, { draft: Boolean(args.draft) });
  for (const e of quiz.errors) console.log(`✖ test: ${e.replace(/#(\d+)/g, (_, n) => origin[n - 1] ?? `#${n}`)}`);
  for (const w of quiz.warnings) console.log(`⚠ test: ${w}`);
  errorCount += quiz.errors.length;
  warningCount += quiz.warnings.length;

  const byArea = Object.fromEntries(AREAS.map((a) => [a, questions.filter((q) => q?.area === a).length]));
  console.log(
    `${errorCount === 0 ? "✔" : "✖"} ${questions.length} questions · ${errorCount} errors · ${warningCount} warnings · ` +
      Object.entries(byArea)
        .filter(([, n]) => n > 0)
        .map(([a, n]) => `${a} ${n}`)
        .join(", "),
  );

  if (errorCount === 0 && args.out) {
    const quizJson = {
      meta: {
        project: typeof args.project === "string" && args.project.trim() ? args.project.trim() : scan.project,
        commit: scan.git?.commit,
        branch: scan.git?.branch,
        remote: scan.git?.remote,
        dirty: scan.git?.dirty ?? false,
        mode,
        model: typeof args.model === "string" ? args.model : "unknown",
        effort: typeof args.effort === "string" ? args.effort : "unknown",
        language: typeof args.language === "string" ? args.language : "en",
        generatedAt: new Date().toISOString(),
      },
      questions: questions.map((q, i) => ({ id: `q${i + 1}`, ...q })),
    };
    writeFileSync(resolve(args.out), `${JSON.stringify(quizJson, null, 2)}\n`);
    console.log(`Wrote ${args.out}`);
  }
  process.exit(errorCount === 0 ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();

export { loadFile };
