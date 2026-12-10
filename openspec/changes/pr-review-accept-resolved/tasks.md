## 1. Pure logic (pr-lib.ts, tests first)

- [ ] 1.1 `lineKey`, accepted marker build/parse, `parseSuggestion`, `acceptedThreads`, `applyEdits`
- [ ] 1.2 `buildReview` skips accepted lines, notes applied/accepted counts and writes the accepted marker

## 2. Flow

- [ ] 2.1 `accept.ts` step: accepted threads, foreign-commit check, Git Data API commit, `accepted.json`
- [ ] 2.2 `claims.ts` waits until the fetched PR head equals the head from `accept`
- [ ] 2.3 `gates.ts` waits for pending CI (15 min max)
- [ ] 2.4 `feedback.ts` passes accepted keys to `buildReview`
- [ ] 2.5 `flow.yaml` (via `flow_write`): `accept` between `next` and `claims`; heads from `accept`

## 3. Docs and checks

- [ ] 3.1 `contribute.md` §5 and `merge-criteria.md`: resolving accepts
- [ ] 3.2 `check-all` and `openspec validate --strict` pass
- [ ] 3.3 Live run on PR #13: accepted suggestions applied in one commit, accepted lines not flagged again
