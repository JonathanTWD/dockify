# Question guide (Examiner and Reviewer)

Read this before writing or reviewing questions. The test measures how well someone knows **this
project**. A good question is one a person who has worked on the project answers correctly and a person
who only skimmed the file names gets wrong.

## Format

Each file in `.dockify/work/questions/` is JSON:

```json
{
  "questions": [
    {
      "area": "flows",
      "difficulty": "medium",
      "question": "A user uploads a file larger than the configured limit. What happens?",
      "options": [
        { "text": "The API rejects it with 413 before reading the body", "correct": true, "why": "`uploadLimit` middleware checks Content-Length first." },
        { "text": "It is stored, then deleted by the nightly cleanup job", "correct": false, "why": "The cleanup job only removes expired drafts." },
        { "text": "It is split into chunks and uploaded in parts", "correct": false, "why": "Chunked upload exists only in the desktop client." },
        { "text": "The upload succeeds but the file is truncated", "correct": false, "why": "Nothing truncates bodies; the request never reaches storage." }
      ],
      "explanation": "The upload route mounts `uploadLimit` before the body parser, so oversized requests end with 413 and never touch storage.",
      "sources": [{ "path": "src/api/uploads.ts", "start": 12, "end": 30 }]
    }
  ]
}
```

- `area`: `purpose`, `architecture`, `flows`, `behaviour`, `stack`, `conventions` or `risks`.
- `difficulty`: `easy`, `medium` or `hard`.
- `options`: 4 or 5, **exactly one** with `"correct": true`. Every option has a `why`. Do not order them
  in any pattern: the HTML shuffles them.
- `sources`: paths exactly as in `scan.json`, with the line range that proves the answer (keep it short,
  usually under 40 lines). A question may cite several sources.
- Write `question`, `text`, `why` and `explanation` in the test language. Use `backticks` for code; a
  short fenced block is fine when the question shows code.

## What to ask

| Area | Good questions are about |
|---|---|
| purpose | what problem the project solves, for whom, domain concepts and rules, what it deliberately does not do |
| architecture | which part owns a responsibility, how parts communicate, where data lives, why it is split this way |
| flows | what happens step by step for a request/command/job, ordering, what runs first, where a flow can fail |
| behaviour | what a function returns for a given input, error handling, defaults, edge cases, side effects |
| stack | what a dependency or tool is used for *in this project*, why it was chosen, how it is configured |
| conventions | how to add a feature/test/migration/endpoint here, build and CI steps, project rules |
| risks | what breaks if X changes, security-sensitive paths, subtle logic, what must change together |

Difficulty: **easy** = one fact stated plainly in the code or docs. **medium** = connect two places or
predict a behaviour. **hard** = a realistic scenario, a consequence of a change, or a trade-off that needs
several parts of the code.

## Rules (the Reviewer rejects any question that breaks one)

1. **The code proves it.** The correct answer follows from the cited lines. No facts from memory about
   libraries or "how projects usually work". If the code is ambiguous, do not ask.
2. **Exactly one defensible answer.** Every wrong option is wrong *according to the code*, not just
   less good: its `why` points at what the code does instead ("the code does not say so" is not
   enough). When behaviour is decided in more than one layer (config, permissions, middleware, a hook,
   the code itself), check them all, or ask about one layer by name.
3. **No trivia.** Never ask for a line number, a file name or a variable name to recall, or anything
   answerable by reading identifiers. Ask what the thing does, why, or what happens.
4. **Plausible distractors.** Wrong options are real misreadings: the behaviour of a neighbouring
   function, a step in the wrong order, a default from another config, what a common framework would do
   that this project does differently. No joke options, no "all/none of the above".
5. **No giveaways.** The correct option is not longer, more detailed or more hedged than the others,
   and the question does not contain its answer.
6. **Consistent explanations.** `explanation` and every `why` agree with the code and with each other.
7. **Stays true.** Avoid facts that change every commit (counts of files, exact versions) unless the
   version matters for behaviour.
8. **Self-contained.** The question makes sense without seeing the code; when it needs code, it shows the
   few relevant lines in a fenced block.
9. **No duplicates.** Two questions must not test the same fact.

## Review output

Reviewers return, per question file, a JSON list:

```json
[{ "file": "flows.json", "index": 3, "verdict": "reject", "reasons": ["`retry` is called twice: option B is also correct (src/jobs/run.ts:40-52)"] }]
```

Read each cited range with some lines around it; open more only when the question needs it. Make
reasons precise enough that a fix needs no new research: quote the lines and say what to change.

Accept good questions without reasons. Do not reject for style alone; reject for correctness, ambiguity,
trivia or giveaways.
