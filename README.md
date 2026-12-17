# Dockify

> **How well do you know the project you are working on?**

AI writes code faster than teams can read it. Dockify is a [Claude Code](https://claude.com/claude-code)
skill that studies a codebase and gives you a **multiple-choice test about it**, in a single HTML
file: purpose and domain, architecture, flows, behaviour, stack, conventions and delicate areas.
Every answer is checked against the code and links to the `file:lines` that prove it.

- **Quick** test: 20–30 questions. **Cert** test: 50–60, certification-exam style.
- **Practice** mode (feedback after each question) or **Exam** mode (feedback at the end).
- Score per area, so you see where you are weak. Retry only the questions you failed.
- Works offline, no server, no account. Nothing leaves your machine except what your Claude Code session
  already sends to the model.

## Install

Copy (or symlink) `skills/dockify` into your skills folder:

```bash
# for every project
cp -r skills/dockify ~/.claude/skills/
# or only for one project
cp -r skills/dockify <project>/.claude/skills/
```

The repo is also laid out as a Claude Code plugin (`.claude-plugin/plugin.json`), so it can be added
from a plugin marketplace. Requirements: Node 18+ and git.

## Use

Inside the project, in Claude Code:

```
/dockify              quick test, in the language you write in
/dockify cert         50–60 questions
/dockify quick es     quick test in Spanish
/dockify cert en src/payments   certification test focused on a folder
```

The test lands in `.dockify/quiz-<mode>-<date>.html`. Open it in any browser. `.dockify/` is added to
`.git/info/exclude`, so it never ends up in a commit.

**The model matters.** Questions are only as good as the model and reasoning effort that write and review
them; both are printed on the test's first screen. Use your strongest model for cert tests.

**Cost.** Each run starts several subagents that read your code. Measured: about 1.8M tokens for a cert
test on a ~60k-line project, more than half of them on a cheaper model (Researchers and
Reviewers run on Sonnet when you are on Opus). A quick test on a small project costs well under half.

## How it works

```
scan.mjs ──► Researchers ──► Teacher ──► Examiners ──► validate.mjs ──► Reviewers ──► render.mjs
(safe file    (map of the     (what to    (questions     (deterministic   (each answer   (one HTML
 inventory)    project, with   know, per   with sources)  rules)           checked        file)
               file:lines)     area)                                       against code)
```

- **Scripts do what must not depend on the model** (`skills/dockify/scripts`, plain Node, no
  dependencies):
  - `scan.mjs` lists the files agents may read. It never includes `.env*`, keys, certificates or
    credential files, and it skips lockfiles, generated and binary files.
  - `validate.mjs` enforces the rules: 4–5 options, exactly one correct, cited lines exist, no
    line-number trivia, no "all of the above", no near-duplicates, test size per mode.
  - `render.mjs` builds the HTML.
- **Subagents do the thinking:**
  - Researchers map the project.
  - The main agent plans the objectives per area.
  - Examiners write questions from the code.
  - Independent Reviewers, on a different model, reject anything the code does not prove. The main
    agent fixes small problems itself and a fresh Examiner rewrites the rest; questions get at most two
    rounds of fixes before they are dropped.

The quality rules live in [`skills/dockify/reference/question-guide.md`](skills/dockify/reference/question-guide.md).

Answers are embedded in the HTML: it is a self-study tool, not a proctored exam.

## Develop

```bash
npm test        # node --test, no install needed
npm run check   # syntax check of the scripts
```

The test UI is `skills/dockify/assets/quiz.html` (vanilla HTML, CSS and JS).

## License

[MIT](LICENSE)
