# Implementation status

As of 27 December 2026. "Tested" means an automated test or a check in a real browser on this computer.

## Finished and tested

**Student app (Armenian, no account needed):** first-run setup, daily plan with printable version, zoomable knowledge map with list view, all 136 lessons in five steps, diagnostic, reviews, mistakes, tests, library, glossary, progress, settings, sources. Exact question and half-typed answer survive a reload. Export, import and reset. Offline use and update message. Phone, tablet, desktop, light, dark, keyboard and reduced motion.

**Mentor workspace (Armenian and English):** overview with alerts, activity, map, mistakes and causes, assignments, assessments, planner, reports (CSV, JSON, print to PDF), messages, settings.

**Accounts:** sign-in, password reset, two-step sign-in, invitation with guardian approval, revocation, sign-out on all devices, private copy removed on sign-out, export, retention, account deletion. Offline answers are queued and sent once.

**Database:** three migrations with row-level access rules. Answers cannot be changed or deleted by a mentor.

## Test results

| Check | Result |
| --- | --- |
| Lint, types, content files | pass |
| Unit tests | 63 of 63 |
| Database security tests | 28 of 28 |
| Browser tests | 23 of 23 |
| Supplied content files | unchanged (`docs/content-checksums.json`) |

## Not done, needs the owner

- **Not published.** No repository was created and nothing was pushed. Steps: [README.md](README.md). The GitHub workflow has never run on GitHub.
- **No real Supabase project was used.** The migrations and access rules ran in a real Postgres engine inside the tests, and sign-in and live updates ran against a local stand-in. Repeat step 11 of [SUPABASE_SETUP.md](SUPABASE_SETUP.md) after connecting the real one.

## Known limits

- The material is provisional and not checked against the complete 2026 programme. 45 lessons have no independent-check evidence. See [CONTENT_ISSUES.md](CONTENT_ISSUES.md).
- A native speaker who teaches mathematics should review the Armenian, including the interface wording written for this app.
- The guardian PIN records agreement; it does not prove identity.
- Two-step sign-in is recommended to the mentor and enforced by the database only after it is turned on.
- The mentor's alert thresholds are kept in one browser. Date pickers in mentor pages follow the browser's language.
- Causes of mistakes are rule-based guesses, labelled with a confidence level; the mentor can correct them.
- Browser tests used Google Chrome only. Safari, Firefox and real phones were not tested.
