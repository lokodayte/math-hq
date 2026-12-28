# Implementation status

Version 2, as of 27 December 2026. "Tested" means an automated test or a check in a real browser.

## Finished and tested

**Learner (Armenian, no account needed)**
- First steps with a revisitable choice of grade, goal, daily time and learning style; diagnostic with a first-week plan.
- Home page with one main action, the day's road and the reason for it. A closing page says what was learnt today.
- Knowledge map in four views: own journey, grades, whole map, connections of one topic.
- All 136 lessons in five steps, with the learner's own earlier mistakes and the place of the topic in the whole.
- Exercise workspace: hint, solved example, beginning of the solution and full solution, one at a time. After a full solution comes a different problem.
- Scratchpad with pen, shapes, text, eraser, undo and redo. It stays on the device unless the learner attaches it to a help request, and can be taken back.
- Laboratory of 58 figures, linked from 82 lessons ([list](docs/LABORATORY.md)).
- Achievements only from stored answers. No streaks and no comparison with others.
- Reviews after 1, 3, 7, 14, 30 and 60 days, tests, mistakes, glossary, export and import, offline use, light and dark themes.

**Mentor (Armenian and English)**
- Overview, activity, shared map with layers and topic detail, mistakes with evidence and confidence, assignments, assessments, planner, messages.
- Reports for a day, week, month or chosen dates. A weekly summary answers six questions and marks what is measured and what is estimated.

**Accounts:** one or more mentors per student, sign-in, password reset, two-step sign-in, invitation with guardian approval, removal of access, export, retention, deletion.

**Database:** four migrations with row-level access rules. A mentor cannot change or delete answers.

## Test results on this computer

| Check | Result |
| --- | --- |
| Lint, types, content files | pass |
| Unit and database security tests | 173 of 173 (31 for the database) |
| Browser tests in Chrome | 37 of 37 |
| Generated answers recalculated | 2208 of 2208 match |
| Supplied content files | unchanged |

Firefox and WebKit run on GitHub with every push; see the [Actions page](https://github.com/lokodayte/math-hq/actions). What the tests cannot show: [docs/TESTING.md](docs/TESTING.md).

## Not done, needs the owner

- **The published site is connected to a real Supabase project** (28 December 2026). The four database files ran, signed-out visitors are refused, and public sign-up is off.
- **Signing in, syncing, live updates and email are not yet tested there**, only against a local stand-in. Do step 11 of [SUPABASE_SETUP.md](SUPABASE_SETUP.md) once the accounts exist.
- **A teacher should review the content.** 34 questions are withdrawn, 46 lessons cannot be confirmed for lack of questions, and 13 answers need a person to compare. See [CONTENT_ISSUES.md](CONTENT_ISSUES.md).
- **A native speaker who teaches mathematics should review the Armenian**, including the interface wording written for this app.

## Known limits

- The material is not checked against the complete 2026 state programme.
- 54 lessons have no interactive figure.
- The guardian PIN records agreement; it does not prove identity.
- Two-step sign-in is recommended to the mentor and enforced only after it is turned on.
- The mentor's alert thresholds and theme are kept in one browser. Date pickers follow the browser's language.
- Causes of mistakes are rule-based guesses with a confidence level; the mentor can correct them.
- Real phones, Safari itself and screen readers were not tested.
