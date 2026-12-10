# Design

## Context

See proposal.md for motivation. Current state the design builds on:

- `.pi/flows/flows/judo/branch-merge/` already has the deterministic parts the review needs: `prepare` (refuses a dirty tree), `sync` (judo-ng docs index), `review` (claims via `branch-claims`, two batches), `collect` (validates agent JSONL, re-asks at most twice), `report-lib` (report). Agents `judo-evidence-validator` and `judo-generic-checker` return JSONL as step outputs and never write.
- `lib.ts` `run()` resolves commands through the dashboard tool registry (`Symbol.for("pi-dashboard.flow-tools")`) and falls back to `child_process`; `gh` works through it.
- `gates.ts` runs `check-all` inside a worktree that holds the branch's files, i.e. the branch's own scripts.
- The repository is private on GitHub (`BlackBeltTechnology/judo-blueprint`); the maintainer's `gh` is logged in with `repo` scope and admin rights. The local `pre-push` hook allows only `feature/*`.
- The dashboard automation plugin reads `.pi/automation/<name>/automation.yaml`, supports cron triggers, a `flows.run` action, `visibility: hidden`, and archives automation sessions on end (`archiveOnEnd`).

## Goals / Non-Goals

**Goals:**
- Reuse the claim extraction, judo-ng sync, agents and output validation unchanged where possible; replace only selection (PRs), the rewrite/merge tail (GitHub feedback) and the gate sandbox.
- Unattended daily runs that cost nothing when no PR is our turn.

**Non-Goals:**
- No GitHub Action runs the review: it needs pi agents and the local judo-ng cache.
- No auto-merge and no approval reviews.
- No review of non-catalog files (they are listed, not judged).
- No change to `check-all`, `branch-claims` logic or the agents' judging rules.

## Decisions

### D1 Flow shape: a per-PR loop inside one run

```
auth --(no-auth)--------------------------------------------> report
  |
pick --(nothing)--------------------------------------------> report
  |  writes queue.json (PRs that are our turn, oldest first)
  v
next --(done)-----------------------------------------------> report
  |  pops one PR, run_dir target/pr-review/<n>/
  v
fetch -> sync(once) -> claims -> [validate-a | validate-b | generic] -> collect(+redo x2)
                                                                          |
                                                                     gates (develop scripts on PR catalog)
                                                                          |
                                                                     feedback (build + post review, label, mention)
                                                                          |
                                                                          +--> next
```

`next` is a `code-decision` with `max_iterations` (cap 20 PRs per run, reported when hit). The existing `gates -> rewrite` loop proves back edges with `max_iterations` work in this flow engine. Alternative: one PR per run and let the automation fire more often. Rejected: the user wants all PRs in one daily run, and `sync` should run once.

### D2 Our-turn detection with one GraphQL query per PR

`pick` lists open PRs with `gh pr list --base develop --state open --json number,isDraft,headRefOid,files,...` and, for each non-draft PR touching `catalog/`, runs one `gh api graphql` query for: our latest review (author = `gh api user` login) and its body marker, `reviewThreads { isResolved, comments { author } }`, `ReviewRequestedEvent` timeline items and issue comments after our review. Our turn = never reviewed OR head ≠ marker SHA OR every thread we started is resolved or has a later comment by someone else OR a review re-request OR a comment starting with `/judo-review` after our review. Alternative: labels as the state machine. Rejected: labels do not see pushes or thread replies.

### D3 Marker, labels and mention

Each review body ends with `<!-- judo-pr-review sha=<head> run=<runId> -->`. Labels `catalog:needs-changes` / `catalog:review-clean` are created on first use (`gh label create --force`) and swapped atomically per review. The merge-ready comment is an issue comment `@<gh user login>` with a summary built deterministically from the claims file (entries added/changed, agent-doc sections added/changed, evidence counts). Reviews use event `COMMENT`: GitHub rejects `REQUEST_CHANGES` and `APPROVE` on one's own PRs, and the label carries the verdict.

### D4 Inline comments and suggestions

`feedback` locates each flag's verbatim excerpt in the PR's file (`git show refs/judo-pr/<n>:<file>`), maps it to a line, and checks that the line is an added/changed line of the PR diff (`gh pr diff`). In-diff flags become review comments (`side: RIGHT`, `line`); a `reword` flag's suggestion is wrapped in a ```` ```suggestion ```` block replacing that line; `strip` suggests the line without the excerpt when the excerpt is a whole sentence. Out-of-diff flags and not-judged claims go into the review body. Evidence verdicts: `contradicted` → comment with the citation; `unverified` → comment asking for a citation or *verify*. One `POST /repos/{o}/{r}/pulls/{n}/reviews` per PR with `commit_id` = head, so comments stay anchored. Alternative: one comment per flag. Rejected: noisy notifications and no atomicity.

### D5 Security boundary: no PR code, no PR checkout of scripts

`fetch` runs `git fetch origin pull/<n>/head:refs/judo-pr/<n>` (works for fork PRs). `gates` creates a temporary worktree of local `develop`, deletes its `catalog/`, and extracts the PR's data files with `git archive refs/judo-pr/<n> catalog .pi/skills/judo-catalog-maintain/references/PROJECTS.md | tar -x` (markdown only, never executed, so a new project's registry row is checked too). `check-all` from `develop` then runs on that tree. `.gitattributes`/hooks of the PR are never active because nothing is checked out from the PR ref. Agents keep read-only tools with the existing bash deny list; they read PR files only through `git show`. PR text is untrusted: agents only return JSON, and only `feedback` talks to GitHub, with content limited to validated flags (excerpts must match the file; free text is truncated to 500 chars and HTML comments are stripped so a PR cannot forge our marker). Private repo lowers exposure but the boundary stays, because any repo member can open a PR. Alternative: run the PR's `check-all` (simplest). Rejected by the user.

### D6 GitHub auth resolution

`auth` step: resolve `gh` via the tool registry (`tools.has("gh")`), else PATH; run `gh auth status`; on failure end with outcome `no-auth`. `gh` itself prefers `GH_TOKEN` (credential vault delivery) over the keyring. The flow never reads, logs or writes the token; reports record only the login. Alternative: a token file under `.pi/`. Rejected: secrets on disk in the repo tree.

### D7 Automation and the checkout

The automation runs `mode: local` in the maintainer's main checkout, which is usually on a feature branch at 16:00. The flow therefore never changes the checkout: no branch check, no checkout, no fast-forward of `develop`. It fetches `origin/develop` and uses it as the base for claims, diffs and the gate worktree; it writes only under `target/pr-review/` (ignored) and to `refs/judo-pr/*`. Trusted scripts (`branch-claims`, `judo-ng`) run from the checkout; PR files are never executed. Alternatives: a dedicated `develop` worktree registered in the dashboard (rejected: the tracked `.pi/automation/` file would fire in both folders) or `mode: worktree` (rejected: branch of the throwaway worktree is not controllable).

`.pi/automation/judo-pr-review/automation.yaml`: trigger `schedule` with cron `0 16 * * *`, action `flows.run` with payload `flow: judo:pr-review` and an empty task, `mode: local`, `visibility: hidden`, `concurrency: queue`. Archive on end is the engine default. The flow's outcome line (`nothing`, `no-auth`, `reviewed N`) becomes the run's `result.md`.

### D8 Removals and renames

Directory `branch-merge/` becomes `pr-review/` (git mv keeps history for `collect.ts`, `sync.ts`, `lib.ts`, `report-lib.ts`). `rewrite`, `approve`, `merge`, `merge.ts`, `judo-merge-rewriter.md` and `.ts.default` scaffolds of removed nodes are deleted. `branch-review` is deleted; `pin-source` keeps tag/SHA and adds the literal `develop`, dropping `--branch`.

### D9 Docs

README: "Contribute: open a PR" (branch, commit prefix, `check-all`, `gh pr create --base develop`, answering the review, `/judo-review`) and "kb setup" (example config, tag vs `develop`, re-index, verify query, doctrine, this repo's own config; the existing "Note for agents" banner links to it). AGENTS.md: "Pushing" rule rewritten for `feature/*` (maintainers) and `contrib/*` (contributors), a short "Opening a catalog PR" section, repo-map rows for `pr-review/` and `.pi/automation/`.

## Risks / Trade-offs

- [Prompt injection from PR text into agents] → agents return JSON only, have no write/post tools; `feedback` posts only validated excerpts and bounded text.
- [Wrong "our turn" → duplicate or missed reviews] → marker keyed by head SHA; `dry_run` for the first runs; report records the selection reason per PR.
- [Dashboard not running at 16:00] → the run is simply missed; next day picks everything up (state lives on GitHub, not locally).
- [GitHub rate limits / partial failure mid-review] → one review POST per PR is atomic; a failed POST leaves no marker, so the PR is retried next run.
- [Suggestion blocks replace whole lines] → only offered when the flagged excerpt lies on one line; otherwise plain comment.
- [Cap of 20 PRs per run] → reported in the outcome; the next run continues.
- [Removing the merge flow loses the automated rewrite] → contributors get one-click suggestions instead; accepted by the user.

## Migration Plan

1. Land the flow, automation and docs on a `feature/*` branch through a PR (CI green).
2. Open a PR from `project/rackinspect` into `develop`; run `/judo:pr-review #<n>` with `dry_run`, inspect `review.json`, then run it live. Expected: the 12 passages from the explore sweep come back as comments.
3. After rackinspect's PR is merged or closed, delete `origin/project/rackinspect` (maintainer action on GitHub; the local hook blocks pushes, deletion is done in the GitHub UI) and remove `project/**` from CI.
4. Enable the automation.

Rollback: disable the automation (`disabled: true`); the old flow stays in git history (`git show <sha>:.pi/flows/flows/judo/branch-merge/`).

## Open Questions

- Exact payload keys of the `flows.run` automation action (flow name, task) — read from the automation plugin's action registration when writing the YAML; does not change the design.
- Whether the flow engine exposes `flows.run` task text as `${{task}}` for an empty task — default to no task = scan mode.
