# judo-blueprint

## Project Overview

The JUDO catalog (platform agent-docs, model blueprints, best practices) as a kb source, plus pi skills to use, diagram and author it. Consumers index only `catalog/`.

## Repo map

| Path | What |
|---|---|
| `catalog/agent-docs/` | Platform behaviour and rules. Source of truth for platform facts |
| `catalog/model-blueprints/<id>/` | `BLUEPRINT.md`, `model.md` (Mermaid diagram), `backend.md`, `frontend.md` |
| `catalog/best-practices/<domain>/<id>.md` | Practices for model, backend, frontend, project (repository layout) |
| `skills/` | `judo-blueprint`, `judo-model-mermaid`, `judo-blueprint-author`, `judo-catalog-maintain`, `judo-session-distill`, shared `_lib` |
| `openspec/specs/` | Main specs (10 capabilities) |
| `openspec/changes/archive/2026-11-16-restructure-blueprints-for-kb/` | The archived restructure change: proposal, design, `tasks.md` (follow-ups at the end), sweep and gap records |
| `.pi/flows/flows/judo/pr-review/` | Flow `/judo:pr-review`: reviews open catalog PRs into `develop` (judo-ng evidence, generic-only, `develop`'s gates on the PR's catalog, CI), posts one review with inline suggestions and a `catalog:needs-changes` / `catalog:review-clean` label; judges replies and resolves settled threads, commits only suggestions accepted by resolving their thread without a reply, loops until no PR is pending, never merges. Agents in `.pi/flows/agents/` |
| `.pi/automation/judo-pr-review/` | Dashboard automation: runs `/judo:pr-review` daily at 16:00 on the maintainer's machine (hidden, archived on end) |
| `skills/judo-catalog-maintain/scripts/judo-ng` | judo-ng evidence tool: `sync` (docs-only), `search`/`get`, `resolve`, `fetch` (single files) |
| `.pi/skills/judo-catalog-expand/` | Maintainer workflows that grow the catalog with background agents (gap analysis, compliance, evidence, generic wording); not indexed by kb |
| `.pi/skills/judo-catalog-maintain/references/PROJECTS.md` | Registry of source projects (swept SHA, weight); maintenance data, not indexed by kb |
| `target/` | Ignored: CLI jar, scratch models, batch work folders, read-only judo-ng clones |

## Gates

Run `skills/judo-catalog-maintain/scripts/check-all` before committing catalog changes. It must pass. After adding or renaming catalog files, run `skills/judo-blueprint-author/scripts/dox-agents` to regenerate the `AGENTS.md` indexes.

## Hard rules

- **Pushing.** Nobody pushes `develop`, `master` or tags; they change only through merged PRs (and release CI). The developer of this repository pushes only the working `feature/*` branch and merges it into `develop` through a PR once CI passes; the local `pre-push` hook (untracked, `.git/hooks/pre-push`) allows `feature/*` only. Contributors push `contrib/<project-id>/<topic>` branches (or forks) and open catalog PRs (see [Opening a catalog PR](#opening-a-catalog-pr)); `/judo:pr-review` reviews them and a maintainer merges clean ones on GitHub.
- **judo-ng is read-only and never pulled whole.** Use `skills/judo-catalog-maintain/scripts/judo-ng`: docs of every subrepo (sparse, cache `target/judo-ng/`), then single code files on demand. Fixes go only into local docs in this repo.
- **No machine-specific paths** in `skills/`, `.pi/skills/` or `.pi/flows/` (`path-lint`, in `check-all`); use repository-relative paths or environment variables.
- No model files in this repo: diagrams are plain Mermaid (`judo-model-mermaid` renders them from real models).
- Platform claims must be backed by `catalog/agent-docs`; otherwise write *verify*.
- **agent-docs are add-or-correct only.** Never rename, reorder or remove headings or shorten correct text, also not for format or kb work; correct wrong sentences in place. `content-guard` (in `check-all`) enforces it.
  - One tested format rule: a line that is only a bold label (`**Usage:**`) is written as a sub-heading one level below its enclosing heading, without the colon. It cut kb calls by about 9 % at equal answer quality ([kb structure A/B](reports/research/kb-structure-ab.md)); `entry-lint` enforces it. Other format changes for kb stay forbidden until an A/B test proves them.
- **No finding is dropped silently.** Findings passes run through `.pi/skills/judo-catalog-expand/scripts/findings-ledger`; `reconcile` must report 0 unaccounted, and every exclusion is reported with counts. Approved changes are applied in the same session.

## Opening a catalog PR

Catalog changes (`catalog/**`, plus a new project's `PROJECTS.md` row) go to `develop` as a PR; skills, flows, scripts and CI changes go in a separate PR.

```bash
git fetch origin && git checkout -b contrib/<project-id>/<topic> origin/develop
skills/judo-catalog-maintain/scripts/check-all          # must pass
git commit -m "catalog(<project-id>): <what and why>"
git push -u origin contrib/<project-id>/<topic>
gh pr create --base develop --title "catalog(<project-id>): <what>"
```

Answer the `/judo:pr-review` review in the PR: commit its suggestions or reply in its threads, push, or comment `/judo-review`. Project-only knowledge (measurements, facts that hold only for one project) goes into that project's own docs, not the PR. Full guide: `skills/judo-blueprint/references/contribute.md`; criteria: `skills/judo-catalog-maintain/references/merge-criteria.md`.

## Writing Instructions

- Lead with the answer, then the detail. One idea per section, descriptive headings.
- Plain, direct language. Present tense, active voice. Consistent terms.
- Concrete examples, commands and paths over abstraction. Code samples minimal and runnable.
- Surgical edits: change only what the request needs; note adjacent issues instead of rewriting them.
- Read the edited section end to end and check every link, path and command you touched.

## Diagrams

Use Mermaid (```mermaid blocks) for diagrams, not ASCII art.
