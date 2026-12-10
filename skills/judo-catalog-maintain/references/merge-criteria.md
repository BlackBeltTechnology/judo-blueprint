# Merge criteria for catalog pull requests

Catalog contributions are pull requests into `develop`. The `/judo:pr-review` flow checks every PR against these principles and posts its findings on the PR; a maintainer merges a PR on GitHub when they hold. Contributors read the same list to align their changes before opening a PR. How a contributor works: [contribute.md](../../judo-blueprint/references/contribute.md).

## Hard gates (all must hold, otherwise no merge)

1. **Gates pass:** CI is green on the PR, and `develop`'s `check-all` (entry-lint, spec-check, claim-check, content-guard, dox-agents, projects, kb-eval) passes on the PR's catalog content. The review runs `develop`'s scripts, never the PR's.
2. **Scope:** catalog changes touch only `catalog/**` and the project's own row in `PROJECTS.md`. Changes to `skills/`, `.pi/`, `tests/` or CI are a separate PR and review, never merged with catalog content.
3. **Platform truth:** a new or changed platform claim in `agent-docs/` or an entry has evidence, or says *verify*. Evidence is a judo-ng behaviour doc (`repo@sha:path#heading`: per-file `AGENTS.md`, `openspec/specs`, reference docs), judo-ng code (`repo@sha:path:line`), or a reproducible check. Docs are checked first; code only where the docs do not decide. Plans, change proposals and archives are never evidence. An entry never contradicts `agent-docs`.
4. **Generic only:** only knowledge other projects can reuse is merged. No project names, client business words, project measurements or project-only facts in bodies; project only in `projects:`, `evidence:`, `project:` tags. A practice that only fits the contributing project stays out of the PR and goes into that project's own docs. Generality decides, not the number of projects: a reusable practice backed by one project merges as `single-project`.
5. **Real evidence:** the contributing project's evidence is a path that exists in its repository (at the swept or stated SHA), not `unrecorded`.
6. **No model files:** structure diagrams are plain Mermaid; no `.model` file is added anywhere in the repo.
7. **No loss:** a change does not delete another project's citation, variation or entry unless it is shown wrong, with evidence.
8. **Clean review:** the latest `/judo:pr-review` review is on the PR's current head and labelled the PR `catalog:review-clean`.

## Principles for judging content

| Change | Merge when | Otherwise |
|---|---|---|
| New entry | The mechanism is reusable beyond the project and not already covered (kb search by the reviewer finds no duplicate) | Fold it into the covering entry as a variation; or keep it in the project's own docs |
| Project added to an existing entry | Evidence path shows the same mechanism | Hold the PR until evidence exists |
| Different method for the same problem | Added as `## Variations` or a new entry with mutual `alternatives:`; *When to use / avoid* says how to choose | Never as a replacement of the existing method |
| Correction of an entry or agent-doc | Evidence shows the old text is wrong | Ask the contributor in the PR; mark *verify* |
| New project row in `PROJECTS.md` | URL and branch are real | Maintainer sets the weight on merge |

**Status follows usage:** each project that cites an entry with real evidence counts; 1 project `single-project`, 2 to 3 `emerging`, 4 or more `established`. Entries become stronger as more projects add their evidence; nothing else upgrades status.

**Two PRs change the same entry:** keep both projects' evidence; merge different methods as variations. When the two claims contradict, the one backed by agent-docs or judo-ng evidence wins; the other is noted under *When to avoid* or dropped with a reason in the PR.

## How a PR is reviewed and merged

A dashboard automation (`.pi/automation/judo-pr-review/automation.yaml`) runs the review on the maintainer's machine every day at 16:00; run it by hand with:

```
/judo:pr-review              # every open PR into develop that is our turn
/judo:pr-review #12          # one PR
/judo:pr-review #12 dry-run  # write target/pr-review/12/review.json, post nothing
```

A PR is our turn when it was never reviewed, has new commits since the last review, all threads of the last review are resolved or answered, a review was re-requested, or someone commented `/judo-review`. When no PR is our turn, the run stops at once. Before reviewing, it judges replies (an agent checks a reply's claimed behaviour in judo-ng or its generic argument; settled threads are answered and resolved, others answered and left open) and applies accepted threads: a thread of its reviews on the reviewed head that someone resolved without a reply, while no commit by anyone else followed. Their suggestions go to the PR branch in one commit (trailer `Judo-PR-Review: accepted`, fast-forward only); accepted lines without a suggestion are not flagged again, except evidence verdicts. For each PR the flow syncs the judo-ng docs index (docs only, never the whole of judo-ng), splits the PR into claims (`branch-claims`), has review agents judge every claim (docs first, then the one code file the docs point at) and flag project-specific content, runs `develop`'s gates on the PR's catalog files, reads CI, and posts one review with inline comments and suggestions; evidence comments are red caution alerts over the checked paragraph, and a `no evidence found` comment suggests appending *verify*. Before posting, it deletes its earlier threads that hold only its own comments and shortens its earlier review bodies to one line, and after the last PR it selects again until no PR is our turn. It labels the PR `catalog:needs-changes` or `catalog:review-clean`; on a clean PR it mentions the maintainer who ran it with a summary of what the PR adds. It changes content only by applying accepted suggestions and never merges. Reports: `target/pr-review/RUN.md` and `target/pr-review/<n>/REPORT.md`. GitHub access is the local `gh` login, or a `GH_TOKEN` from the dashboard credential vault; no token is stored in the repository.

- The maintainer merges a clean PR with green CI on GitHub; after merging, `dox-agents` and `check-all` stay green on `develop` (CI).
- What was flagged and not fixed is visible in the PR's review threads; a flag the contributor disputes is decided by the maintainer in that thread.
