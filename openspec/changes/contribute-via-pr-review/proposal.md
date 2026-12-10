# Proposal

## Why

Contributions arrive on long-lived `project/<project-id>` branches, and `/judo:branch-merge` rewrites them into a generic-only candidate that it merges into local `develop`. Contributors never see why their content was cut (the first live run on `project/rackinspect` found 12 project-specific passages that only a maintainer saw), project branches drift from `develop`, and the local merge conflicts with the rule that `develop` changes only through merged PRs. Moving every contribution to a pull request against `develop`, with review feedback posted on the PR, makes the filtering visible to the people who can fix it and keeps one shared catalog for everyone.

## What Changes

- **BREAKING** Contributors no longer work on `project/<project-id>` branches. They open pull requests into `develop` from `contrib/<project-id>/<topic>` branches (or forks). Every user's kb reads `develop` (moving) or a release tag.
- **BREAKING** `/judo:branch-merge` and the `judo-merge-rewriter` agent are removed. A new flow `/judo:pr-review` reviews open PRs and never changes content or merges:
  - picks every open PR into `develop` that is "our turn": never reviewed, new commits since our review, all our review threads resolved or answered, or a re-review request / ready ping;
  - stops at once when no PR is our turn;
  - posts one GitHub review per PR: inline comments with `suggestion` blocks for generic rewordings, evidence verdicts with citations, out-of-scope files listed for a separate review;
  - labels the PR `catalog:needs-changes` or `catalog:review-clean`; on a clean PR it posts a summary comment that mentions the `gh` user who ran the review. A human merges on GitHub.
- The flow runs no PR code: gates run `develop`'s scripts against the PR's `catalog/` only, and CI status is read with `gh pr checks`. GitHub access uses `gh` from the dashboard tool registry (a vault-delivered `GH_TOKEN` wins over the keyring login); no token is committed; the flow fails fast when `gh auth status` fails.
- A dashboard automation `.pi/automation/judo-pr-review/automation.yaml` runs the flow daily at 16:00 on the maintainer's machine, hidden, archived on end.
- `pin-source` accepts `develop` as a pin; `--branch project/*` is removed. `branch-review` is removed (the flow's PR selection replaces it). CI push triggers move from `project/**` to `contrib/**`.
- README gains "Contribute: open a PR" and a "kb setup" section; `AGENTS.md` gains PR-opening instructions and a rewritten "Pushing" rule. `contribute.md`, `merge-criteria.md`, the `judo-blueprint` skill and `judo-catalog-expand` §4 follow the PR model.
- Migration: `project/rackinspect` is opened as the first PR and reviewed live, then `project/*` is retired.

## Capabilities

### New Capabilities
- `pr-review-flow`: the `/judo:pr-review` flow and its daily automation: PR selection by turn, fast-fail, evidence and generic-only review posted as GitHub feedback, labels and merge-ready mention, security boundary (no PR code, `gh` auth resolution).

### Modified Capabilities
- `catalog-contribution-branches`: contributions become pull requests into `develop` from `contrib/*` branches; kb reads `develop`; merge criteria judge PRs; human merge on GitHub; `branch-review` and project branches removed.
- `branch-merge-flow`: all requirements removed; the capability is replaced by `pr-review-flow`.
- `catalog-release-versioning`: consumer pinning also allows `develop` as a moving pin for contributing projects.
- `catalog-kb-indexing`: the README documents the kb setup for consumers and contributors.
- `agent-docs-catalog`: platform verification runs through `judo:pr-review` instead of `judo:branch-merge`.
- `session-knowledge-distillation`: distilled candidates arrive as pull requests, not on project branches.

## Impact

- Flow: `.pi/flows/flows/judo/branch-merge/` replaced by `.pi/flows/flows/judo/pr-review/`; `.pi/flows/agents/judo-merge-rewriter.md` removed; `judo-generic-checker.md` and `judo-evidence-validator.md` reworded for PRs.
- New: `.pi/automation/judo-pr-review/automation.yaml`.
- Scripts: `skills/judo-blueprint/scripts/pin-source`, `skills/judo-catalog-maintain/scripts/branch-review` (removed), `branch-claims` (docstring).
- CI: `.github/workflows/validate-blueprints.yml` trigger.
- Docs: `README.md`, `AGENTS.md`, `skills/judo-blueprint/SKILL.md`, `skills/judo-blueprint/references/contribute.md`, `skills/judo-catalog-maintain/references/merge-criteria.md`, `.pi/skills/judo-catalog-expand/SKILL.md`.
- External: GitHub API (reviews, labels, comments, GraphQL review threads) on the private `BlackBeltTechnology/judo-blueprint` repo; dashboard automation plugin and tool registry.
- Branches: `origin/project/rackinspect` becomes PR #1 of the new model, then is retired.

## Discipline Skills

`security-hardening` (untrusted PR content, GitHub token), `observability-instrumentation` (scheduled unattended job), `doubt-driven-review` (posting to GitHub, removing the merge flow).
