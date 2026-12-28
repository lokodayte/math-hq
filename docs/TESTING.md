# Testing

| Command | What it does |
| --- | --- |
| `npm run lint`, `npm run typecheck` | code rules and types |
| `npm run validate:content` | completeness of the lesson files; recalculates every generated answer |
| `npm run test` | unit tests, and the database rules in a real Postgres engine inside Node |
| `npm run test:e2e` | the built app in Chrome, with and without accounts |
| `npm run test:browsers` | the learner's app in Firefox and WebKit |
| `npm run test:all` | everything except the Firefox and WebKit run |

For `test:browsers` on your own computer, first download the two browsers:

```bash
npx playwright install firefox webkit
```

GitHub runs all of this on every push, and publishes only when everything passes.

## What the browser tests cover

- **Learner:** first steps, daily plan, four map views, lesson, exercise, five help steps, fresh problem after a solution, scratchpad, check, later review, tests, diagnostic, end of the day, export and import, offline use, update.
- **Laboratory:** all 58 figures with every slider at both ends. The formulas behind them have their own unit tests.
- **Mentor:** linking, the student's pages seen live without changing anything, assignment, answers, reports, messages, planner, shared scratchpad, removal of access, second sign-in step. Strangers and signed-out visitors are refused by the database.
- **Every screen** at 360, 768 and 1440 px, light and dark: no errors, no sideways scrolling, no requests to other sites. The main screens also at 320 px and in landscape.
- **Accessibility:** names of all controls, one main heading, unique ids, size of targets, text contrast, keyboard use, reduced motion.

## What they cannot show

- Nobody has used the app with a real screen reader yet.
- WebKit is the engine of Safari, not Safari itself. Real phones and tablets were not used.
- Sign-in, live updates and email ran against a local stand-in, not a real Supabase project.
- Contrast of text over a drawing is checked by eye, not measured.
