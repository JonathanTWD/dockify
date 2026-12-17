import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { browsableRemote, isSecret, isStudyable } from "../skills/dockify/scripts/lib.mjs";
import { renderHtml } from "../skills/dockify/scripts/render.mjs";
import { checkQuestion, checkQuiz } from "../skills/dockify/scripts/validate.mjs";

const files = new Map([
  ["src/api/uploads.ts", 60],
  ["README.md", 20],
]);

const good = () => ({
  area: "flows",
  difficulty: "medium",
  question: "A user uploads a file larger than the limit. What happens?",
  options: [
    { text: "The API rejects it with 413", correct: true, why: "uploadLimit runs first." },
    { text: "It is stored and deleted later", correct: false, why: "Cleanup only removes drafts." },
    { text: "It is uploaded in chunks", correct: false, why: "Only the desktop client chunks." },
    { text: "It is silently truncated", correct: false, why: "Nothing truncates bodies." },
  ],
  explanation: "The upload route mounts uploadLimit before the body parser.",
  sources: [{ path: "src/api/uploads.ts", start: 12, end: 30 }],
});

describe("safe file selection", () => {
  it("never selects secrets, keys or credentials", () => {
    for (const path of [".env", "config/.env.production", "deploy/server.key", "id_ed25519", "aws/credentials", "infra/prod.tfstate", "config/prod-secrets.yaml", "client_secret.json", ".git-credentials", ".pgpass"]) {
      assert.equal(isSecret(path), true, path);
      assert.equal(isStudyable(path), false, path);
    }
  });
  it("skips generated, binary and lock files but keeps code and docs", () => {
    for (const path of ["node_modules/a/index.js", "dist/app.js", "logo.png", "pnpm-lock.yaml", "app.min.js"]) {
      assert.equal(isStudyable(path), false, path);
    }
    for (const path of ["src/index.ts", "docs/adr/0001.md", "Dockerfile", "package.json"]) {
      assert.equal(isStudyable(path), true, path);
    }
  });
  it("turns remotes into browsable URLs without credentials", () => {
    assert.equal(browsableRemote("git@github.com:acme/app.git"), "https://github.com/acme/app");
    assert.equal(browsableRemote("https://user:token@gitlab.com/acme/app.git"), "https://gitlab.com/acme/app");
    assert.equal(browsableRemote("C:/backups/app.bundle"), undefined);
  });
});

describe("checkQuestion", () => {
  it("accepts a well-formed question", () => {
    assert.deepEqual(checkQuestion(good(), files).errors, []);
  });
  it("requires 4-5 options with exactly one correct", () => {
    const q = good();
    q.options[1].correct = true;
    assert.match(checkQuestion(q, files).errors.join(), /exactly one correct/);
    q.options = q.options.slice(0, 3);
    assert.match(checkQuestion(q, files).errors.join(), /4 or 5 options/);
  });
  it("rejects line-number trivia and catch-all options", () => {
    const q = good();
    q.question = "Which line of uploads.ts checks the size limit?";
    q.options[3].text = "None of the above";
    const errors = checkQuestion(q, files).errors.join();
    assert.match(errors, /line numbers/);
    assert.match(errors, /all\/none of the above/);
  });
  it("checks sources against the readable files", () => {
    const q = good();
    q.sources = [
      { path: "src/api/uploads.ts", start: 50, end: 90 },
      { path: "src/missing.ts", start: 1, end: 2 },
      { path: ".env", start: 1, end: 1 },
    ];
    const errors = checkQuestion(q, files).errors.join();
    assert.match(errors, /only 60 lines/);
    assert.match(errors, /not a readable project file/);
    assert.match(errors, /secret file/);
  });
  it("warns when the correct option gives itself away by length", () => {
    const q = good();
    q.options[0].text = "The API rejects it with HTTP 413 Payload Too Large before reading the body, because the limit middleware runs first";
    assert.match(checkQuestion(q, files).warnings.join(), /much longer/);
  });
});

describe("checkQuiz", () => {
  it("enforces the size of each mode unless drafting", () => {
    const qs = Array.from({ length: 10 }, (_, i) => ({ ...good(), question: `Question number ${i} about uploads ${"x".repeat(i)}` }));
    assert.match(checkQuiz(qs, "quick").errors.join(), /20-30 questions/);
    assert.deepEqual(checkQuiz(qs, "quick", { draft: true }).errors.filter((e) => /questions,/.test(e)), []);
  });
  it("finds near-duplicate questions", () => {
    const a = good();
    const b = { ...good(), question: "A user uploads a file larger than the limit: what happens?" };
    assert.match(checkQuiz([a, b], "quick", { draft: true }).errors.join(), /near-duplicates/);
  });
});

describe("renderHtml", () => {
  it("embeds the quiz so no text can close the script tag", () => {
    const template = readFileSync(new URL("../skills/dockify/assets/quiz.html", import.meta.url), "utf8");
    const quiz = { meta: { project: "demo" }, questions: [{ ...good(), id: "q1", question: "What does </script><script>alert(1)</script> do?" }] };
    const html = renderHtml(quiz, template);
    assert.equal(html.includes("</script><script>alert(1)"), false);
    const json = /<script type="application\/json" id="dockify-data">([\s\S]*?)<\/script>/.exec(html)[1];
    assert.equal(JSON.parse(json).questions[0].question, quiz.questions[0].question);
  });
});
