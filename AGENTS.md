# AGENTS.md

Dockify is a Claude Code skill (`skills/dockify/`) that quizzes a developer on the project they work
on and outputs one self-contained HTML multiple-choice test. See `README.md`.

## Layout

| Path | What |
|---|---|
| `skills/dockify/SKILL.md` | The workflow the agent follows: scan → research → plan → examine → validate → review → render |
| `skills/dockify/reference/question-guide.md` | Question format and quality rules, read by Examiner and Reviewer subagents |
| `skills/dockify/scripts/` | Deterministic steps in plain Node (no dependencies): `scan`, `validate`, `render`, `lib` |
| `skills/dockify/assets/quiz.html` | The test UI template (vanilla HTML/CSS/JS, data injected by `render.mjs`) |
| `tests/` | `node --test` tests for the scripts |
| `.claude-plugin/plugin.json` | Plugin manifest |

## Rules

- **No runtime dependencies.** Scripts must run with a bare Node 18+ and git; the HTML must work offline
  from `file://`. Ask before adding any dependency.
- **Secrets are never read.** `lib.mjs` decides what is readable; never widen it to `.env*`, keys or
  credentials, and keep the tests that prove it.
- **Rules that do not need judgement go in `validate.mjs`, not in prompts.** Prompts (`SKILL.md`,
  `question-guide.md`) cover what needs judgement.
- **The HTML never uses `innerHTML` with quiz text**: question text comes from a repo and is untrusted.
- Run `npm test && npm run check` before saying a task is done.
- Conventional Commits, signed off (`git commit -s`). Do not push or open PRs unless asked.
