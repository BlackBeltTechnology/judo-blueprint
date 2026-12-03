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
| `openspec/specs/` | Main specs (8 capabilities) |
| `openspec/changes/archive/2026-11-16-restructure-blueprints-for-kb/` | The archived restructure change: proposal, design, `tasks.md` (follow-ups at the end), sweep and gap records |
| `.pi/flows/flows/judo/branch-merge/` | Flow `/judo:branch-merge`: judges a `project/*` branch (judo-ng evidence, generic-only), builds `merge/<id>`, gates, asks, merges into local `develop`; agents in `.pi/flows/agents/` |
| `skills/judo-catalog-maintain/scripts/judo-ng` | judo-ng evidence tool: `sync` (docs-only), `search`/`get`, `resolve`, `fetch` (single files) |
| `.pi/skills/judo-catalog-expand/` | Maintainer workflows that grow the catalog with background agents (gap analysis, compliance, evidence, generic wording); not indexed by kb |
| `.pi/skills/judo-catalog-maintain/references/PROJECTS.md` | Registry of source projects (swept SHA, weight); maintenance data, not indexed by kb |
| `target/` | Ignored: CLI jar, scratch models, batch work folders, read-only judo-ng clones |

## Gates

Run `skills/judo-catalog-maintain/scripts/check-all` before committing catalog changes. It must pass. After adding or renaming catalog files, run `skills/judo-blueprint-author/scripts/dox-agents` to regenerate the `AGENTS.md` indexes.

## Hard rules

- **Pushing.** The developer of this repository pushes only the working `feature/*` branch and merges it into `develop` through a PR once CI passes; the local `pre-push` hook (untracked, `.git/hooks/pre-push`) allows `feature/*` only. Never push `master`, tags or a `project/*` branch from here. Contributors push only their own `project/<project-id>` branch (see `skills/judo-blueprint/references/contribute.md`); project branches reach `develop` only through `/judo:branch-merge` and the merge criteria.
- **judo-ng is read-only and never pulled whole.** Use `skills/judo-catalog-maintain/scripts/judo-ng`: docs of every subrepo (sparse, cache `target/judo-ng/`), then single code files on demand. Fixes go only into local docs in this repo.
- **No machine-specific paths** in `skills/`, `.pi/skills/` or `.pi/flows/` (`path-lint`, in `check-all`); use repository-relative paths or environment variables.
- No model files in this repo: diagrams are plain Mermaid (`judo-model-mermaid` renders them from real models).
- Platform claims must be backed by `catalog/agent-docs`; otherwise write *verify*.
- **agent-docs are add-or-correct only.** Never rename, reorder or remove headings or shorten correct text, also not for format or kb work; correct wrong sentences in place. `content-guard` (in `check-all`) enforces it.
  - One tested format rule: a line that is only a bold label (`**Usage:**`) is written as a sub-heading one level below its enclosing heading, without the colon. It cut kb calls by about 9 % at equal answer quality ([kb structure A/B](reports/research/kb-structure-ab.md)); `entry-lint` enforces it. Other format changes for kb stay forbidden until an A/B test proves them.
- **No finding is dropped silently.** Findings passes run through `.pi/skills/judo-catalog-expand/scripts/findings-ledger`; `reconcile` must report 0 unaccounted, and every exclusion is reported with counts. Approved changes are applied in the same session.

## Writing Instructions

- Lead with the answer, then the detail. One idea per section, descriptive headings.
- Plain, direct language. Present tense, active voice. Consistent terms.
- Concrete examples, commands and paths over abstraction. Code samples minimal and runnable.
- Surgical edits: change only what the request needs; note adjacent issues instead of rewriting them.
- Read the edited section end to end and check every link, path and command you touched.

## Diagrams

Use Mermaid (```mermaid blocks) for diagrams, not ASCII art.
