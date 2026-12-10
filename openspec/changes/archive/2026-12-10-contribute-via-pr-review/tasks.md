# Tasks

## 1. Flow skeleton and shared logic

- [x] 1.1 `git mv .pi/flows/flows/judo/branch-merge .pi/flows/flows/judo/pr-review`; delete `merge.ts`, `*.ts.default` of removed nodes and `.pi/flows/agents/judo-merge-rewriter.md`; verify `git status` shows renames for `lib.ts`, `collect.ts`, `sync.ts`, `report-lib.ts`
- [x] 1.2 Add pure module `pr-review/pr-lib.ts` (our-turn decision from a PR snapshot, marker build/parse, excerpt-to-diff-line mapping, suggestion building, text sanitising that strips HTML comments and truncates to 500 chars, merge-ready summary from claims); write `tests/flows/pr-lib.test.ts` first covering every scenario of spec "Our-turn selection", the marker, an out-of-diff flag and a forged marker in PR text; verify `node --test tests/flows/` fails before and passes after
- [x] 1.3 Add gate `unit-ts` (`node --test tests/flows/`) to `skills/judo-catalog-maintain/scripts/check-all`; verify `check-all` runs and passes it

## 2. Selection, auth and fast fail

- [x] 2.1 Code step `auth`: resolve `gh` through the tool registry (fallback PATH), run `gh auth status`, return `no-auth` with reason on failure, record only the login; verify with `GH_TOKEN=invalid` that the flow ends `no-auth` before any agent
- [x] 2.2 Code step `pick`: list open non-draft PRs into `develop` touching `catalog/`, one GraphQL query per PR (latest own review + marker, review threads, re-request events, `/judo-review` comments), apply `pr-lib` our-turn, write `queue.json` with reason per PR, `nothing` when empty; optional task `#<n>` forces one PR; verify against the live repo in `dry_run` that a PR with no review is selected and the report lists the reason
- [x] 2.3 Code step `next` (code-decision, `max_iterations` 20): pop one PR, create `target/pr-review/<n>/`, branch `done` when the queue is empty or the cap is hit (reported); verify with a 2-entry `queue.json` fixture that both run and the loop ends
- [x] 2.4 Leave the checkout alone: no branch/clean precondition, no checkout or fast-forward; fetch `origin/develop` and use it as base; verify by running `auth` on a feature branch with an uncommitted file and checking `git status` and `HEAD` are unchanged

## 3. Per-PR review

- [x] 3.1 Code step `fetch`: `git fetch origin pull/<n>/head:refs/judo-pr/<n>`, derive `project_id` from `contrib/<id>/...` or the `catalog(<id>):` commit prefix; run `branch-claims` on `develop...refs/judo-pr/<n>` into the PR run dir; verify claims exist for the rackinspect PR
- [x] 3.2 Keep `sync` once per run (skip when already synced in this run); verify the second PR in a run does not re-sync
- [x] 3.3 Reword `judo-generic-checker.md` and `judo-evidence-validator.md` for PRs (`hold` = "not merged; move to your project's docs"), inputs `pr`, `ref`; verify `flow_agents` op `list` shows no validation errors
- [x] 3.4 Reuse `collect` for validation and redo (max 2); add the "excerpt occurs verbatim in the PR file" check; verify a fixture flag with a non-matching excerpt lands in the report as unverifiable
- [x] 3.5 Code step `gates`: temp worktree of `develop`, replace `catalog/` and `PROJECTS.md` with `git archive refs/judo-pr/<n>` output, run `develop`'s `check-all`; read `gh pr checks`; never check out the PR ref; verify with a test PR that edits `check-all` (e.g. adds `exit 1`) that the gate result is unaffected
- [x] 3.6 Code step `feedback`: build one review (inline comments with `suggestion` blocks, evidence verdicts, out-of-diff and not-judged items and out-of-scope files in the body, CI summary, marker), POST with `commit_id` = head and event `COMMENT`, swap labels (`gh label create --force` on first use), post the `@<login>` merge-ready summary only when clean; in `dry_run` write `review.json` only; verify in `dry_run` on the rackinspect PR that `review.json` contains the 12 passages found in the explore sweep
- [x] 3.7 Code step `report`: write `target/pr-review/<n>/REPORT.md` (selection reason, verdicts, flags, gates, CI, review URL) and a run summary line `nothing | no-auth | reviewed N`; verify no file under `target/pr-review/` contains `gho_`/`ghp_`/`github_pat_`
- [x] 3.8 Rewrite `flow.yaml` (auth -> pick -> next -> fetch -> sync -> claims -> validate-a/b + generic -> collect -> gates -> feedback -> next; report), name `pr-review`, input `dry_run`; verify `flow_write` validation passes and `flow_open` shows the graph

## 4. Automation

- [x] 4.1 Read the `flows.run` action payload keys from the automation plugin; add `.pi/automation/judo-pr-review/automation.yaml` (cron `0 16 * * *`, `flows.run` `judo:pr-review`, `visibility: hidden`, `concurrency: queue`); verify the automation appears in the dashboard and a manual trigger with no open PR ends `nothing` and is archived

## 5. Scripts, CI and contributor docs

- [x] 5.1 `pin-source`: accept a tag, SHA or literal `develop`; remove `--branch`; reject other branch names; update its docstring; add `tests/scripts/test_pin_source.py` for `develop`, a tag and `contrib/x/y`; verify `check-all` unit gate passes
- [x] 5.2 Delete `skills/judo-catalog-maintain/scripts/branch-review`; update `branch-claims` docstring; verify `rg -n "branch-review|project/<" skills .pi/skills .pi/flows` returns only intended hits
- [x] 5.3 CI: change push trigger `project/**` to `contrib/**` in `.github/workflows/validate-blueprints.yml`; verify on the feature PR that checks run
- [x] 5.4 `skills/judo-blueprint/references/contribute.md`: rewrite for PRs (branch, commit, `check-all`, `gh pr create --base develop`, reading the review, committing suggestions, moving project-only content to the project's docs, `/judo-review`, judo-ng citation); verify every command and link in it
- [x] 5.5 `skills/judo-catalog-maintain/references/merge-criteria.md`: gates for PRs (CI green, clean review on current head), maintainer merges on GitHub, no merge commit records; verify links
- [x] 5.6 `skills/judo-blueprint/SKILL.md` and `.pi/skills/judo-catalog-expand/SKILL.md` §4: PR model and `/judo:pr-review`; verify `path-lint` and `content-guard` pass in `check-all`
- [x] 5.7 README: replace "Contribute: your own project branch" with "Contribute: open a PR", update the contributor rule on pushing, add "kb setup" (consumer `knowledge_base.json` example, tag vs `develop`, re-index, verify query, doctrine, this repo's config; link it from the "Note for agents" banner); verify the example config by running `pin-source develop --project <tmp> --dry-run --json` and comparing
- [x] 5.8 AGENTS.md: rewrite the "Pushing" hard rule (`feature/*` maintainers, `contrib/*` contributors, `develop`/`master`/tags only via PR), add "Opening a catalog PR", replace the repo-map flow row and add `.pi/automation/`; run `skills/judo-blueprint-author/scripts/dox-agents` and verify `check-all` passes

## 6. Integration

- [x] 6.1 Open a PR from `project/rackinspect` into `develop`; run `/judo:pr-review #<n>` with `dry_run`, inspect `review.json`, then run live; verify the review, label and inline suggestions appear on GitHub and a second run skips the PR (not our turn)
- [x] 6.2 Comment `/judo-review` on the rackinspect PR (lighter live check agreed with the user; resolving all threads would hide the open feedback); verify the next scan selects it with reason "/judo-review comment". The thread rule is covered by `tests/flows/pr-lib.test.ts`
- [x] 6.3 Run `skills/judo-catalog-maintain/scripts/check-all` on the feature branch and `openspec validate contribute-via-pr-review --strict`; both pass

## Workflow follow-up

- After the rackinspect PR is merged or closed, delete `project/rackinspect` on GitHub and enable the automation.
- Archive the change after review.
