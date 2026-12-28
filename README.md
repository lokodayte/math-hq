# Մաթեմատիկայի ուղին · Math HQ

An Armenian-language mathematics app for grades 4–12: 136 lessons, worked examples, practice, independent checks, spaced review, a knowledge map, a daily plan, an exercise scratchpad and a laboratory of 58 interactive figures. It works offline, installs on a phone, and needs no account. An optional mentor workspace lets a trusted mentor follow the work from another country.

All lessons, questions, answers and explanations come from the supplied files in [content/](content/). The app never edits them; 34 defective questions are withheld from learners, and every suspected mistake is listed in [CONTENT_ISSUES.md](CONTENT_ISSUES.md). The material is provisional: it has not been checked against the complete 2026 state programme (see [SOURCES_AND_LIMITATIONS.md](SOURCES_AND_LIMITATIONS.md)).

## Run it

You need [Node.js](https://nodejs.org) 22.18 or newer.

```bash
npm ci
npm run dev
```

Open the address that is printed. To see the built version instead:

```bash
npm run build
npm run preview
```

## Check it

```bash
npm run test
```

runs the unit tests and the database security tests (they start a temporary Postgres inside Node). `npm run validate:content` checks the lesson files, `npm run test:e2e` drives the finished app in Google Chrome, and `npm run test:all` runs all of these. Firefox, Safari's engine and the limits of the tests: [docs/TESTING.md](docs/TESTING.md).

To try the mentor workspace without any cloud account, run `npm run dev:cloud`. It starts a temporary local database and prints two test sign-ins; everything disappears when you stop it.

## Publish it on GitHub Pages

1. On GitHub create an empty repository named `math-hq`.
2. In this folder run these, one at a time, with your own user name:

```bash
git init -b main
```

```bash
git add .
```

```bash
git commit -m "Math HQ"
```

```bash
git remote add origin https://github.com/<username>/math-hq.git
```

```bash
git push -u origin main
```

3. On GitHub open **Settings → Pages** and set **Source** to **GitHub Actions**.
4. Open the **Actions** tab. If the first run failed because Pages was not on yet, press **Re-run all jobs**.

The site appears at `https://<username>.github.io/math-hq/`. Every later push to `main` is tested and then published.

A free GitHub account can publish Pages only from a public repository, so never add real progress files, exports or keys to it. [.gitignore](.gitignore) already excludes the app's own export files and `.env` files.

## Accounts and the mentor workspace

They are off until you connect a Supabase project. Follow [SUPABASE_SETUP.md](SUPABASE_SETUP.md).

## Where things are

| Folder | What it holds |
| --- | --- |
| `content/` | Supplied lessons, questions, glossary and interface wording |
| `src/domain/` | Answer checking, mastery, planning and reports; no interface code |
| `src/features/` | The screens, including `mentor/` |
| `src/visuals/` | Laboratory: the mathematics, the figures and which lesson uses which |
| `src/art/`, `src/styles/` | Drawings and design tokens |
| `src/storage/`, `src/cloud/` | On-device storage and synchronization |
| `src/i18n/` | All interface text: Armenian, and English for the mentor |
| `supabase/migrations/` | Database tables, access rules and functions |
| `tests/` | Database security tests and browser tests |

## More

- [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md): what is finished and what is not
- [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md): colours, type, drawings, with [screenshots](docs/screenshots/)
- [docs/LABORATORY.md](docs/LABORATORY.md): all interactive figures and their lessons
- [docs/CONTENT_INTEGRATION.md](docs/CONTENT_INTEGRATION.md): adding corrections and new questions
- [docs/TESTING.md](docs/TESTING.md): what is tested and what is not
