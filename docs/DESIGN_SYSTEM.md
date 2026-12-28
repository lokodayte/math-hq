# Design system

The look is called "The Mathematical Explorer": warm stone and paper, forest green, Armenian mountains, and one road that shows where the learner is. Screens as they are now: [screenshots/](screenshots/) (all made with a simulated learner).

## Colour

Every colour lives in [src/styles/tokens.css](../src/styles/tokens.css). A test refuses colours anywhere else and checks contrast in both themes.

| Token | Light | Meaning |
| --- | --- | --- |
| `--background`, `--surface`, `--surface-secondary` | `#FAF8F0`, `#FFFEFA`, `#EEEBDC` | page, sheet, quiet area |
| `--primary`, `--primary-hover`, `--primary-soft` | `#254D39`, `#1C3D2C`, `#DDE8D5` | main actions, chosen items |
| `--accent`, `--accent-strong`, `--accent-soft` | `#D96C36`, `#994623`, `#F5DEC8` | "you are here"; `-strong` for text |
| `--gold`, `--gold-soft`, `--sage` | `#F2C66D`, `#F3E6C9`, `#829C74` | come back to this; landscape |
| `--text`, `--text-secondary`, `--border` | `#292E27`, `#62675D`, `#E0DDD0` | text and lines |
| `--success`, `--warning`, `--danger` | `#346B47`, `#916019`, `#A43E32` | always with an icon or words |

- The dark theme has its own chosen values. Light is the default; the learner can choose light, dark or "like the device".
- Blue appears only as `--figure-c`, to tell a second object apart inside a mathematical figure.
- `--level-*` is one green ramp for how far a topic has come. `--series-1` and `--series-2` are the only two chart series colours.

## Type

Noto Sans Armenian for reading and Noto Serif Armenian for headings, both stored with the app. Page titles 30–36 px (25–30 on phones), section headings 20–24, lesson text 17–19 with line height 1.65, exercise questions 20–24, labels from 13.

## Shape and movement

Corners 8, 12 or 18 px. Thin borders, almost no shadow. Movement is short, and is switched off when the device asks for reduced motion.

## Drawings

All original vector drawings, in [src/art/](../src/art/): the hero panorama, seven regions, map-view symbols and six achievement signs. They use the colour tokens, so they follow the theme.

## Parts

| Part | Where |
| --- | --- |
| Buttons, choices, fields, dialogs, notices | `src/components/ui.tsx` |
| Charts with a table view | `src/components/charts.tsx` |
| Exercise workspace, help steps, scratchpad | `src/components/Runner.tsx`, `Scratchpad.tsx` |
| Laboratory figures and sliders | `src/visuals/kit.tsx` |
| Learner bar and mentor side rail | `src/app/Layout.tsx` |

## Rules for new screens

1. One main action per screen. Few numbers on the learner's home page.
2. Never show a state by colour alone.
3. Words go into `src/i18n/`; a test refuses Armenian text inside components.
4. Say what is missing. Never fill a gap with invented material.
5. Check 320, 390, 768 and 1280 px, and both themes.
