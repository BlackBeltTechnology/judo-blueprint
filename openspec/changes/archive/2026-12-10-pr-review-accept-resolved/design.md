## Context

`judo:pr-review` posts one review per PR and never touched content. Thread resolution only made a PR "our turn" again.

## Decisions

- **Accepted = resolved, no reply, no foreign commit.** Threads are read from our latest review (the one with the head marker). Commits between the marker SHA and the current head must all carry the trailer `Judo-PR-Review: accepted`; otherwise nothing is accepted and the PR is reviewed normally. A marker SHA that is no ancestor of the head (force push) counts as foreign.
- **Apply only on the reviewed head.** Suggestions are applied only when the head equals the marker SHA, so the thread's `originalLine` is the line to edit. Edits run bottom-up per file; an empty suggestion deletes the line.
- **Git Data API, not a local push.** One tree (base = head tree) plus one commit (parent = head) in the PR's head repository, then `PATCH refs/heads/<branch>` with `force: false`. No worktree, no local hooks, nothing checked out; forks work when maintainers may edit. A rejected update (branch moved) applies nothing; the threads stay accepted-but-not-applied and are flagged again.
- **Accepted lines persist in review bodies.** Key = FNV-1a of `path + "\n" + trimmed line text`. Each review body carries `<!-- judo-pr-review-accepted k1 k2 … -->` with every key accepted so far; `buildReview` drops inline comments whose line key is accepted, and they do not block a clean result. A line whose text changes gets a new key and is judged again.
- **CI wait.** `gates` polls `gh pr checks` every 30 s while any check is pending, at most 15 minutes.

## Risks

- Waiving by line text also hides a later, different flag on the same unchanged line. Accepted: the person who resolved saw that line.
- The flow writes to contributor branches with the runner's credentials: only suggestion text the flow itself generated (from our own review comment, author = runner) is applied, never text from other comments.
