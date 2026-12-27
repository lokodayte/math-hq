# Մաթեմատիկայի ուղին — Claude Code starter package

1. Extract the ZIP into a new folder on your computer. Keep the `content` folder and `CLAUDE_CODE_PROMPT.md` together.
2. Open that folder in Claude Code (not the old Finals HQ folder). Paste exactly:

> Read CLAUDE_CODE_PROMPT.md completely and execute it. Use the supplied educational files as the only source of lessons, questions and answers. Build the working application from scratch in this directory, run all tests, prepare GitHub Pages deployment, and report any real blockers. Do not invent missing educational content.

3. Claude Code should create the application files, install dependencies and test them. Read its final report. Create a new GitHub repository `math-hq`, push the project, and enable GitHub Actions in Settings → Pages. The expected URL for the same GitHub username as Finals HQ would be `https://lokodayte.github.io/math-hq/` — not active until deployed.
4. On your brother's device, open the site and select grade or diagnostic. The website will be accessible from any device; progress is local, so export/import is needed to transfer it. Never commit a child's progress export to GitHub.

## Files
- `CLAUDE_CODE_PROMPT.md`: engineering requirements and acceptance tests.
- `SOURCES_AND_LIMITATIONS.md`: provenance, official 2026 amendment and unavailable annex, coverage and language caveats.
- `content/curriculum.json`: all lesson units with prerequisite graph, Armenian explanations, worked examples and original practice items.
- `content/variants.json`: additional deterministic numerical practice/check/review/diagnostic questions with keys, hints and solutions.
- `content/manifest.json`: exact counts and data version.
- `content/glossary.json`, `content/ui.hy.json`: Armenian math glossary and application labels.
- `content/lessons.txt`, `build_content.py`: editable content source and deterministic variant generation. Run `python build_content.py` to regenerate the three main JSON files; do not modify JSON separately if regenerating.

This is a substantial first educational release covering grades 4–12, not a fully validated textbook or a completed website. The full 2026 annex and native math-teacher review are still needed. All fixed examples and exercises are original, not wholesale textbook reproduction. See SOURCES_AND_LIMITATIONS for gaps. The software agent must not fill these with invented material.
