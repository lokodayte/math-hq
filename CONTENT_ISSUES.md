# Content issues

The supplied files were not changed. The app lists its decisions separately in [src/data/issue-registry.json](src/data/issue-registry.json). A teacher or the author of the files should decide on each item. How to add corrections: [docs/CONTENT_INTEGRATION.md](docs/CONTENT_INTEGRATION.md).

The automatic check confirmed that the files are complete (136 lessons, 2616 questions, 37 glossary entries). It recalculated all 2208 generated answers from their questions, and all of them match their own calculation. A correct calculation can still belong to an impossible question; those are below.

## Withdrawn questions: 34

Learners no longer receive these. Earlier answers stay in the record.

| Where | What is wrong | How earlier answers count |
| --- | --- | --- |
| MHQ-001, `g9-heron`, 22 of 24 generated questions: `g9-heron-v01`, `g9-heron-v02`, `g9-heron-v04`, `g9-heron-v05`, `g9-heron-v06`, `g9-heron-v07`, `g9-heron-v08`, `g9-heron-v09`, `g9-heron-v10`, `g9-heron-v11`, `g9-heron-v12`, `g9-heron-v13`, `g9-heron-v14`, `g9-heron-v16`, `g9-heron-v17`, `g9-heron-v18`, `g9-heron-v19`, `g9-heron-v20`, `g9-heron-v21`, `g9-heron-v22`, `g9-heron-v23`, `g9-heron-v24` | No triangle has the given half-perimeter and area. | Not at all |
| MHQ-002, `n5-fmul`, 12 multiplication questions: `n5-fmul-v02`, `n5-fmul-v04`, `n5-fmul-v05`, `n5-fmul-v06`, `n5-fmul-v07`, `n5-fmul-v12`, `n5-fmul-v15`, `n5-fmul-v16`, `n5-fmul-v18`, `n5-fmul-v19`, `n5-fmul-v21`, `n5-fmul-v23` | The hint explains division ("invert the second fraction"). | Only if solved without help |

`g9-heron` therefore keeps only two generated questions. It can be studied but not confirmed, although the supplier lists it as checkable. So 46 lessons cannot be confirmed now: this one and the 45 listed below.

## Noted, still in use

| Where | Remark |
| --- | --- |
| MHQ-003, `d12-normal`, 18 of 24: `d12-normal-v01`, `d12-normal-v02`, `d12-normal-v03`, `d12-normal-v06`, `d12-normal-v09`, `d12-normal-v10`, `d12-normal-v11`, `d12-normal-v12`, `d12-normal-v13`, `d12-normal-v16`, `d12-normal-v17`, `d12-normal-v18`, `d12-normal-v19`, `d12-normal-v20`, `d12-normal-v21`, `d12-normal-v22`, `d12-normal-v23`, `d12-normal-v24` | The standard score is beyond ±4. Correct, but unusual for real measurements. |

## Form of the answers

| Where | What looks wrong |
| --- | --- |
| `n6-dec`, `n6-decround` | Decimal questions have fraction keys and solutions, for example 4,50 + 6,43 = 1093/100. The app accepts 10,93 and shows the decimal value beside the supplied key. |
| `n4-mul`: 11 of 24 | The split into tens and units has an empty part, for example 22×3 = 22×0 + 22×3 (`n4-mul-v01`). |
| `g5-circle-e2` | The answer is written `7.5 սմ`; elsewhere the decimal sign is a comma. |
| `n6-rational`, `a8-root` | A plain hyphen is mixed with the minus sign (−). |

## Armenian wording

- The mean is called both «թվաբանական միջին» and «միջին թվաբանական».
- Some imperatives lack the emphasis mark («բեր», «վերլուծիր», «միացրու») while most have it. Example: `n5-frac`, second practice question.
- The motto in the version 2 request, «Հասկացիր, սովորիր…», also lacks the emphasis marks («Հասկացի՛ր, սովորի՛ր»). It is not used in the app.
- Every lesson is marked by the supplier as needing review by a native speaker who teaches mathematics. The interface wording added for this app needs the same review.

## What is missing

- **45 lessons are marked as having no independent-check evidence.** They can be studied and practised, but the app never calls them confirmed: `g4-angle`, `n5-divis`, `n5-prime`, `n5-compare`, `g6-coord`, `g6-sym`, `d6-logic`, `a7-factor`, `a7-set`, `g7-proof`, `g7-cong`, `g7-ineq`, `a8-sys`, `a8-negpow`, `a8-rat`, `a8-ineq`, `a8-abs`, `g8-trig`, `g8-vector`, `w8-compound`, `d8-quartile`, `a9-nlsys`, `a9-fprops`, `a9-parab`, `a9-qineq`, `a9-sign`, `g9-triangle`, `a9-ineqsys`, `a10-roots`, `a10-trig`, `a10-ident`, `a10-formula`, `a10-transform`, `a10-inverse`, `a10-triggraph`, `g10-space`, `a10-triggeneral`, `a11-derivrules`, `g11-rotate`, `a11-expineq`, `a12-combined`, `a12-param`, `g12-frustum`, `d12-logic`, `d12-condition`.
- `a8-negpow` and `a10-roots` have no review or diagnostic questions; `a10-radian` has no diagnostic questions.
- Lessons with a check have six check questions and a pass needs six correct. After a failed check the app offers another one from review questions the learner has not seen. When those run out it says so plainly, and the learner can move on.
- Six review questions give two fresh delayed reviews. Later reviews reuse known questions and are not counted as new evidence.
- No open-ended or proof tasks were supplied.
- The annex of the 2026 state programme could not be obtained by the supplier, so agreement with it is unverified.

## Answers to compare by hand

The app cannot safely mark every wording of these supplied practice answers. The student sees the supplied solution and compares; a mentor can grade them: `g6-coord-p2`, `a8-rat-p2`, `a8-root-p1`, `a9-fprops-p1`, `a9-sign-p3`, `a10-rad-p2`, `a10-triggraph-p3`, `a10-triggeneral-p1`, `a10-triggeneral-p2`, `a10-triggeneral-p3`, `a11-derivrules-p2`, `a11-derivrules-p3`, `a12-integral-p2`.
