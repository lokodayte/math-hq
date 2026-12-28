# Adding corrections and new questions

The supplied files in `content/` are never edited. A test compares them with [content-checksums.json](content-checksums.json). Corrections and additions go through a separate, checked file.

## Withdraw a question

Add an entry to [src/data/issue-registry.json](../src/data/issue-registry.json) with `"action": "quarantine"`, and raise `registryVersion`. The learner no longer receives the question. Old answers stay in the record. `evidence` says how they count:

| Value | Meaning |
| --- | --- |
| `void` | the question was impossible, so its answers prove nothing |
| `unaided` | only answers given without help count |
| `valid` | answers count as usual |

`"action": "note"` records a remark and changes nothing for the learner.

## Correct or add questions

1. For a correction, get the fingerprint of the withdrawn question:

```bash
node scripts/import-content.ts --hash g9-heron-v01
```

2. Write a JSON file with a list of questions:

```json
[{
  "id": "g9-heron-r01", "lessonId": "g9-heron", "pool": "practice",
  "question": "…", "answer": "…", "solution": "…", "hint": "…",
  "difficulty": "standard", "answerMode": "rational",
  "replaces": "g9-heron-v01", "originalHash": "the fingerprint from step 1",
  "reviewedBy": "name of the teacher", "reviewedOn": "2027-01-31", "version": "1"
}]
```

`pool` is `practice`, `mastery`, `review` or `diagnostic`. `difficulty` is `basic`, `standard` or `transfer`. For a new question set `replaces` and `originalHash` to `null`. The file ends up in a public repository, so agree on what `reviewedBy` says.

3. Check it, then import it:

```bash
node scripts/import-content.ts corrections.json
```

```bash
node scripts/import-content.ts corrections.json --write
```

Either everything is imported or nothing is. The script refuses an id that is already used, a correction written for another text, wording that is already in use, and an answer the app itself would mark wrong. It cannot judge whether the mathematics or the Armenian is good: a teacher must do that first.

4. Run `npm run validate:content` and `npm run test`, then commit.

A changed question always gets a new id. Answers to the old one keep pointing at the old one.

## What is most needed

New check questions (`mastery`) for the 46 lessons that cannot be confirmed. They are listed in [CONTENT_ISSUES.md](../CONTENT_ISSUES.md). A lesson becomes checkable when at least six reviewed ones are imported for it; twelve allow a second check.
