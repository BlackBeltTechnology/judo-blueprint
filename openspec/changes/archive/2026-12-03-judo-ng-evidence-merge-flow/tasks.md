# Tasks

## 1. judo-ng evidence tool (TDD)

- [x] 1.1 Write `tests/scripts/test_judo_ng.py`: `.gitmodules` parsing, version SHA-suffix extraction, plan-heading detection, `X.java.AGENTS.md` → `X.java` mapping, sparse patterns contain only docs. Verify: the tests fail before 1.2.
- [x] 1.2 Implement `skills/judo-catalog-maintain/scripts/judo-ng` with `sync`, `status`, `search`, `get`, `resolve` and `fetch` per design D1–D7. Verify: `python3 -m unittest tests/scripts/test_judo_ng.py` passes.
- [x] 1.3 Live check: `judo-ng sync` from an empty cache leaves only `.md`/`.adoc` files in the subrepo clones. `judo-ng fetch judo-meta-rdbms develop CheckRdbmsModelCompatibility` writes one file under `code/` and prints the matching lines. `judo-ng search` returns hits and marks plans. Verify: the commands' output and a `find` of non-doc files under `repos/` returns 0.

## 2. Claim extraction and path lint (TDD)

- [x] 2.1 Add tests for claim extraction from a branch diff in a temporary git repo (added lines grouped by heading, `.agent.md` skipped) and for the home-path lint. Verify: they fail first.
- [x] 2.2 Implement `skills/judo-catalog-maintain/scripts/branch-claims` (claims.jsonl + batches) and `skills/judo-catalog-maintain/scripts/path-lint`, and add the `no-home-paths` gate to `check-all`. Verify: the tests pass and `check-all` lists the new gate.

## 3. Portability cleanup

- [x] 3.1 Replace the hard-coded home paths, `~/Projects/...`, `target/judo-ng-read/...` and "latest develop" wording in the seven `.pi/skills/judo-catalog-expand/references/*-prompt.md` files with the `judo-ng` tool, plus the optional `$JUDO_APP_DIR` for a generated application. Verify: `path-lint` and `grep -rn judo-ng-read .pi/skills skills` find nothing.
- [x] 3.2 Update `merge-criteria.md` (generic-only gate, doc citations as evidence, merge through the flow), `contribute.md` (citing judo-ng with the tool, no checkout needed) and `judo-catalog-expand/SKILL.md` §4 (run the flow). Verify: `check-all` passes and the docs name `/judo:branch-merge`.
- [x] 3.3 Update `AGENTS.md`: the repository rule from design D11 plus the flow in the repo map and gates, and limit the local `pre-push` hook to `feature/*`. Verify: the AGENTS.md text, and the hook blocks `develop` but allows `feature/*`.

## 4. Flow `judo:branch-merge`

- [x] 4.1 Write agents `judo-evidence-validator` (@review), `judo-generic-checker` (@review) and `judo-merge-rewriter` (@coding) with `flow_agents`. Verify: each write validates.
- [x] 4.2 Write `.pi/flows/flows/judo/branch-merge/flow.yaml` per design D8 with `flow_write`. Verify: it validates and `/judo:branch-merge` is registered.
- [x] 4.3 Implement the code handlers (`prepare`, `sync`, `review`, `collect`, `gates`, `merge`, `report`). Verify: no drift warnings, and a dry run on a branch with no commits ahead ends at `report` with "nothing to judge".

- [x] 4.4 Store agent results in code steps (agents return JSONL / markdown outputs; `collect` and `gates` write the files) and check mechanically in `gates` that flags and verify markers were applied; repo-relative `target:` for `collect`. Verify: simulated `collect` redoes malformed and missing verdicts and finalises them as verify; `gates.applied` reports an unapplied strip and missing `*verify*` markers on the rackinspect candidate.

- [x] 4.5 Report builder in `report-lib.ts` (named exports survive the runtime's default-export interop that broke `gates`), and `not-merged.md` built from the generic flags instead of the rewriter's summary. Verify: all handlers and `report-lib` load with `interopDefault: true`; the not-merged list of the rackinspect run lists the 9 strip/reword flags.

## 5. Ship

- [x] 5.1 Run `check-all` and the full unit suite. Verify: everything passes.
- [x] 5.2 Commit on `feature/JNG-6380_cli_guidance`, push, and open a PR to `develop`. Verify: CI checks are green.
- [x] 5.3 Merge the PR into `develop`. Verify: `origin/develop` contains the merge.

- [x] 5.4 Ship the 4.4 fix like 5.2 and 5.3 (push, PR, CI green, merge). Verify: `origin/develop` contains it.

## 6. First run

- [x] 6.1 On a clean `develop`, run `/judo:branch-merge` for `project/rackinspect`. Verify: the `target/branch-merge/rackinspect/REPORT.md` report lists a verdict with a citation or *verify* for every claim, plus the fetched paths and what was not merged. Approval at the fork stays with the user.

## Workflow follow-up

- First run result (`584dc0c`): 21 statements, 11 supported, 1 contradicted (the `stages:` YAML shape, corrected), 9 *verify*; 10 project-specific items held back; one validator miss (property resolution) corrected at the approval review. The flow ran prepare through gates in-session; after the gate fix, gates, merge and report were run with the same handler code in a fresh Node process because pi-flows imports handlers with a plain `import()`, which Node caches for the life of the pi process (edited handlers need a pi reload). Report this to pi-flows.

- Archive the change after the first run with `/opsx-archive`.
