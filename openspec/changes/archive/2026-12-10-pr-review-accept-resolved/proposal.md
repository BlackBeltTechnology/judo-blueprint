## Why

Contributors and maintainers resolve review threads to say "yes, do that". Today a resolved thread without a pushed fix only triggers a new review, which flags the same lines again (PR #13: 29 threads resolved, 29 comments posted again). Resolving should mean accepting.

## What Changes

- A thread of our last review that is resolved (by anyone) and has no reply counts as **accepted**, as long as every commit after the reviewed head is the flow's own. A reply, or any commit by someone else, makes resolutions count as not accepted; the PR is then reviewed as before.
- Accepted threads with a suggestion: the flow applies the suggestions to the PR branch in one commit (GitHub Git Data API, fast-forward only) and reviews the new head in the same run.
- Accepted threads without a suggestion are accepted as they are: the flagged line is not flagged again while its text is unchanged. Accepted lines are recorded in a hidden marker of each review, so later runs know them.
- `gates` waits for pending CI (at most 15 minutes), so a PR whose accepted changes make it clean is labelled `catalog:review-clean` with the merge-ready mention in the same run.
- **BREAKING (rule):** the flow changes PR content: only by applying suggestions that a person accepted by resolving the thread. It still never merges.

## Capabilities

### New Capabilities

### Modified Capabilities
- `pr-review-flow`: accepted suggestions, accepted-as-is lines, CI wait, review marker with accepted lines.

## Impact

- `.pi/flows/flows/judo/pr-review/`: new `accept` step (`accept.ts`), `pr-lib.ts`, `claims.ts`, `gates.ts`, `feedback.ts`, `flow.yaml`.
- `tests/flows/pr-lib.test.ts`.
- `skills/judo-blueprint/references/contribute.md` §5, `skills/judo-catalog-maintain/references/merge-criteria.md`.

## Discipline Skills

`security-hardening` (writes to contributor branches with the runner's GitHub credentials), `doubt-driven-review` (the flow starts changing PR content).
