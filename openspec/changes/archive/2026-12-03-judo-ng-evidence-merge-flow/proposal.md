# Proposal

## Why

Merging a contribution branch (first case: `project/rackinspect`, 6 commits that document the YAML pipeline and an epsilon-runtime fix) needs platform evidence and a generic-only filter. Today that work runs in a skill that only works on the maintainer's machine: prompts hard-code `/Users/bmiller/...` and `~/Projects/...`, assume read-only judo-ng worktrees in `target/judo-ng-read/wt/` that untracked scripts built from a local superproject checkout, and call those worktrees "latest develop" when they are weeks old. The merge criteria also still let single-project entries reach `develop`.

A spike measured the alternative (`target/kb-judo-ng-spike/`, method and numbers in `design.md`):
- **Docs coverage:** a kb index over the docs of all 102 judo-ng subrepos builds in under 2 minutes. On 26 claims with known code verdicts it decided 19% correctly, pointed at the right file for 35% more, and was never wrong.
- **Code is out of reach:** the kb engine indexes only markdown/AsciiDoc and never recurses submodules, so code evidence needs a targeted fetch.

## What Changes

- **judo-ng evidence pipeline:** a tracked, machine-independent script that never pulls judo-ng whole.
  - It reads the superproject's `.gitmodules`.
  - It sparse-fetches only docs (`*.md`, `*.adoc`) of every subrepo at its current SHA and indexes them into a separate kb database.
  - It fetches code only for the repos and paths that a claim's kb hits point at, at the cited version.
- **Docs first, code only if necessary:** a claim is settled by a judo-ng behaviour doc (per-file `AGENTS.md`, `openspec/specs`, reference `.adoc`) when one decides it. Plans, change proposals and archives never count as evidence. Otherwise a targeted code check settles it. If neither does, the claim gets *verify*.
- **Version resolver:** a version string or class name in a claim maps to `repo@sha`. The resolver searches tags across the subrepos, then reads the published POM's `<scm>`. The rackinspect pipeline build `…603b8be0` is not a tag in the obvious repos.
- **Merge flow** `judo:branch-merge`, replacing the skill workflow for this job:
  - **Deterministic code steps:** diff and classify, claim extraction, resolution, targeted fetch, gates, commit.
  - **Role agents:** `@review` docs/code validator, `@review` generic-wording checker, `@coding` rewriter.
  - **Loops and approval:** a bounded verify/fix loop on the gates and a user approval fork before anything reaches `develop`.
  - **Output:** the merged version contains only generic, evidenced knowledge.
- **BREAKING (merge policy):** only generic knowledge is merged. An entry or fact reaches `develop` when other projects can reuse it, worded without project names, project measurements or project-only facts. Content that only fits the contributing project stays in the project branch. The decision is about generality, not the number of projects; `status` still counts projects.
- **Portability cleanup:**
  - No absolute or home paths and no machine-specific checkouts in `skills/` and `.pi/skills/`.
  - A lint enforces this.
  - `contribute.md` and `merge-criteria.md` describe the flow and how a contributor cites judo-ng.

## Capabilities

### New Capabilities
- `judo-ng-evidence`: how platform claims are verified against judo-ng. Docs-only partial fetch of all subrepos, a separate docs kb, docs-first verdicts with code fallback, kb-guided targeted code fetch (never the whole of judo-ng), version-to-`repo@sha` resolution and the citation formats.
- `branch-merge-flow`: the pi flow that turns a `project/<id>` branch into a generic-only, evidenced merge candidate. Covers its deterministic steps, role agents, verify/fix loop, approval and the record of what was not merged.

### Modified Capabilities
- `catalog-contribution-branches`: the merge criteria merge only generic knowledge, and project-only content stays in the branch. A judo-ng behaviour-doc citation counts as platform evidence. The branch review runs as the merge flow. The contributor guide explains how to cite judo-ng without a local checkout.
- `agent-docs-catalog`: judo-ng verification becomes reusable, flow-driven work instead of one-time work. Evidence may be a behaviour-doc citation as well as code. Skills and prompts carry no machine-specific paths.

## Impact

- **New:**
  - `.pi/flows/flows/judo/branch-merge.yaml` with its code handlers and agents under `.pi/flows/agents/`.
  - A judo-ng fetch/index/resolve script under `skills/judo-catalog-maintain/scripts/`.
  - A separate kb config and database under `target/judo-ng/` (ignored).
- **Changed:**
  - `merge-criteria.md`, `contribute.md`, `.pi/skills/judo-catalog-expand/SKILL.md` §4.
  - Seven prompt files in `.pi/skills/judo-catalog-expand/references/`.
  - `branch-review` (reused by the flow).
  - `check-all` (new path lint).
- **Retired:** the untracked `target/judo-ng-read/` tooling and the dependency on a personal judo-ng checkout and a private generated application (now optional through an environment variable).
- **Repository rule:** the developer may push the working feature branch and merge it to `develop` through a PR. `master`, tags and `project/*` stay protected.
- **Unchanged:** this repo's own kb (`.pi/dashboard/knowledge_base.json`) and the catalog consumers. The judo-ng index is never mixed into the catalog kb.
- **First run:** `project/rackinspect`.

## Discipline Skills

`security-hardening` (fetching and executing against untrusted remote content, branch text from contributors), `doubt-driven-review` (the merge-policy break and the step that writes to `develop`), `observability-instrumentation` (flow run report: what was fetched, verdict per claim, what was not merged).
