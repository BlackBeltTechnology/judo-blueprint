## 1. Pure logic (pr-lib.ts, tests first)

- [x] 1.1 `lineKey`, accepted marker build/parse, `parseSuggestion`, `acceptedThreads`, `applyEdits`
- [x] 1.2 `buildReview` skips accepted lines, notes applied/accepted counts and writes the accepted marker

## 2. Flow

- [x] 2.1 `accept.ts` step: accepted threads, foreign-commit check, Git Data API commit, `accepted.json`
- [x] 2.2 `claims.ts` waits until the fetched PR head equals the head from `accept`
- [x] 2.3 `gates.ts` waits for pending CI (15 min max)
- [x] 2.4 `feedback.ts` passes accepted keys to `buildReview`
- [x] 2.5 `flow.yaml` (via `flow_write`): `accept` between `next` and `claims`; heads from `accept`

## 3. Replies, superseding, loop, evidence anchors

- [x] 3.1 `answeredThreads`, `parseRulings`, `supersededThreads`, `paragraphRange`, our-turn "new reply" (tests first)
- [x] 3.2 `judo-reply-judge` agent and `rulings.ts` (reply in every judged thread, resolve settled ones)
- [x] 3.3 `feedback.ts` supersedes untouched threads before posting; `rescan` branch back to `pick`; `pick.ts` passes
- [x] 3.4 `judo-evidence-validator` returns a verbatim `excerpt`; evidence comments are red CAUTION alerts over the paragraph

- [x] 3.5 Every inline comment ends with "How to resolve"; the validator returns its `searched` terms
- [x] 3.6 One run for every PR: task `all` or `#<n> #<m>` (forced in the first pass)

## 4. Docs and checks

- [x] 4.1 `contribute.md` §5 and `merge-criteria.md`: resolving accepts
- [x] 4.2 `check-all` and `openspec validate --strict` pass
- [x] 4.3 Live run on PR #13: accepted suggestions applied in one commit, accepted lines not flagged again
