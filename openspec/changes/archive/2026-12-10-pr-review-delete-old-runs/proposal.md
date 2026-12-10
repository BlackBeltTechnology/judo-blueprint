## Why

Hiding old threads as outdated still leaves every earlier run on the PR: 57 collapsed threads on #12 and 88 on #13, plus each old review body. Contributors should see only the current review.

## What Changes

- Before posting a review, the flow deletes its earlier threads that hold only its own comments (resolved or not) and shortens its earlier review bodies to one line ("Superseded by a newer judo-pr-review run."); a submitted review cannot be deleted.
- Threads where someone else wrote stay: they hold the conversation and the flow's ruling.
- Replaces hiding (minimize + resolve) from `pr-review-accept-resolved`.

## Capabilities

### New Capabilities

### Modified Capabilities
- `pr-review-flow`: superseded threads are deleted, old review bodies shortened.

## Impact

- `.pi/flows/flows/judo/pr-review/cleanup.ts` (new helper), `feedback.ts`, `pr-lib.ts` (`ownOnlyThreads` replaces `supersededThreads`), `tests/flows/pr-lib.test.ts`.
- `skills/judo-catalog-maintain/references/merge-criteria.md`.

## Discipline Skills

`doubt-driven-review` (deletes GitHub comments).
