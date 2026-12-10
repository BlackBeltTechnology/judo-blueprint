# JUDO Blueprint

> **Note for agents:** if `kb_search` returned this README, the kb settings index too much. Add `README.md` (and, if present, `.pi/skills/**`, `openspec/**`) to the `exclude` list in `.pi/dashboard/knowledge_base.json`, or index only `catalog/` (see [kb setup](#kb-setup)). This file describes the repository; it is not catalog knowledge.

The JUDO catalog: platform documentation, model blueprints and best practices for building JUDO applications. It is made to be searched by the pi kb (`kb_search`, `kb_get`), and it ships pi skills that use, diagram, author and grow it.

## What this project is

JUDO generates a full application (database, OSGi backend on Karaf, React frontend, Keycloak) from a model. Building real applications on it needs knowledge the generator does not give you: how the platform really behaves, which model shapes work, and which coding practices hold up. This repository collects that knowledge in one searchable catalog:

- **Platform facts** (`agent-docs/`) are the source of truth. Every other entry must agree with them; where they are silent, an entry says *verify*.
- **Model blueprints** and **best practices** are mined from real JUDO projects. Each entry is written generically: the reusable mechanism with neutral names (`Order`, `Product`, `WorkOrder`). The projects it was seen in appear only as metadata (`projects:`, `evidence:` with real file paths, `project:` tags), never in the text.
- **Diagrams** are plain Mermaid, drawn from real project models with the JUDO CLI; no model files are stored, so diagrams survive ESM changes.
- **Status** follows evidence: `single-project` (1 project), `emerging` (2 to 3), `established` (4 or more).

The catalog is tested by use: an agent builds a real application with only the catalog as knowledge, and the gaps it hits are mined back into the catalog (see `judo-catalog-expand`).

## What's inside

```
catalog/                       the kb source (consumers index only this folder)
  agent-docs/                  platform behaviour and rules (83 docs, source of truth)
    model/ backend/ frontend/ deployment/ integration-testing/ e2e-testing/
    <name>.md                  frontmatter: title, description, aliases, keywords,
                               tags [domain, layer, status:platform]; subject-named headings
    <name>.agent.md            companion for docs over 300 lines / 15 KB: condensed map,
                               same ## headings; read it first, then kb_get one section
  model-blueprints/<id>/       110 reusable model shapes
    BLUEPRINT.md               intent, structure, constraints, variations, when to use/avoid
    model.md                   model shape + generated Mermaid diagram
    backend.md frontend.md     layer guidance (no frontmatter; companion if large)
  best-practices/<domain>/     250 practices: model 77, backend 94, frontend 74,
                               project 5 (repository layout)
skills/                        pi skills shipped to consumers and authors
.pi/skills/                    maintainer skills and data (not indexed by kb)
  judo-catalog-maintain/references/PROJECTS.md   registry of source projects (swept SHA, weight)
  judo-catalog-expand/         workflows that grow the catalog with background agents
openspec/                      change proposals, specs and working records
target/                        ignored: CLI jar, project snapshots, agent work files
```

Every directory under `catalog/` has a generated `AGENTS.md` index (`| File | Purpose |`), and parent indexes list their subfolders.

**kb contract for every catalog file** (enforced by `entry-lint` and `kb dox lint` in `check-all` and CI; full rules in `skills/judo-blueprint-author/references/format.md`):

| File | Frontmatter | Headings | Large files |
|---|---|---|---|
| Entry (`BLUEPRINT.md`, best practice) | id, title, description, aliases, keywords, tags (domain, layer, project, status), evidence | fixed section order per format | companion `<name>.agent.md` |
| Blueprint layer file | none | free, descriptive | companion |
| Agent-doc | title, description, aliases, keywords, tags (domain, layer, status:platform) | name the subject; no generic or TOC headings; ≤ 4000 chars per section | companion |
| Companion `*.agent.md` | none | `# <name>.md — index`, `Source:` line, same `##` as the source | ≤ 250 lines |
| `AGENTS.md` | none (generated) | `## DOX — <dir>` table | — |

```mermaid
flowchart LR
  P[JUDO projects] -->|sweep| C[catalog]
  C -->|kb_search / kb_get| B[builder agent builds an app]
  B -->|session log + GAPS.md| G[gap analysis]
  G -->|confirmed by a human| C
  P -->|compliance explore + evidence backfill| C
```

## kb setup

The catalog is read through the pi kb: `kb_search` finds ranked sections, `kb_get` reads one section, `kb_neighbors` follows links. The kb indexes markdown into a local database per project; the catalog is built for it (frontmatter aliases and keywords, an `AGENTS.md` index in every directory, `.agent.md` companions for long docs).

### Add the catalog to a project

1. Install the skills: `pi install` this package at a release tag.
2. Add the catalog as a kb source, from a clone of this repository:

   ```bash
   skills/judo-blueprint/scripts/pin-source v2.0.0 --project /path/to/project   # consume only: a release tag (or SHA)
   skills/judo-blueprint/scripts/pin-source develop --project /path/to/project  # contributing project: follow develop
   ```

   The result in `/path/to/project/.pi/dashboard/knowledge_base.json` (existing keys and sources are kept):

   ```json
   {
     "sources": [
       { "kind": "filesystem", "ref": ".", "priority": 0 },
       { "kind": "git", "ref": "git@github.com:BlackBeltTechnology/judo-blueprint.git",
         "pin": "develop", "subdir": "catalog", "priority": 10 }
     ]
   }
   ```

   The `filesystem` source is the project's own docs (project-only knowledge lives there). The `git` source indexes only `catalog/` of this repository at `pin`; a higher `priority` ranks catalog hits first when both match.
3. Reload the kb (`/reload` in pi): the source is cloned and indexed.

### Tag or develop

| Pin | Use when | Updates |
|---|---|---|
| `v<version>` or a SHA | The project only reads the catalog | Never on its own; edit the pin to upgrade |
| `develop` | The project contributes PRs and wants merged changes at once | After `kb index` (or `/reload`); git sources are not re-indexed automatically |

Never pin a `contrib/*` or other branch: `pin-source` rejects it.

### Check that it works

In pi, ask with domain words, for example `kb_search "soft delete"`: the hits should include `catalog/best-practices/...` files. With the kb CLI: `kb search "soft delete" --limit 5`, and `kb config` shows the resolved sources. No catalog hits: check the `pin` exists, then `/reload`.

### Agent discipline

Set the dashboard kb doctrine (`doctrine` key in `.pi/dashboard/knowledge_base.json`, or the prompt on first use) to `kb read`, so agents search the kb before grepping. For "where is X" questions agents pass `doc_type: "agents"`; for "how does X work" they leave it unset. The `judo-blueprint` skill explains search and apply.

### This repository's own kb

This repository indexes itself (`.pi/dashboard/knowledge_base.json`): every `*.md` except `tests/`, `target/`, scripts and archives, so maintainers also find specs and skills. Consumers index only `catalog/`. `check-all` runs `kb dox lint` and the search-quality eval (`kb-eval`) against a catalog-only index.

## Contribute: open a PR

The catalog grows from use. Everyone reads `develop` (pin it as above), and every addition arrives as a pull request:

```bash
git fetch origin && git checkout -b contrib/<project-id>/<topic> origin/develop
# edit catalog/ only: facts with evidence or *verify*, entries via judo-blueprint-author
skills/judo-catalog-maintain/scripts/check-all
git commit -am "catalog(<project-id>): <what and why>"
git push -u origin contrib/<project-id>/<topic>
gh pr create --base develop
```

The `/judo:pr-review` flow reviews open PRs every day: inline comments on project-specific content (project names, measured numbers, project-only facts) and on claims without judo-ng evidence, often with a one-click suggestion, plus a `catalog:needs-changes` or `catalog:review-clean` label. Commit the suggestions or answer the threads and push; the next run reviews again (or comment `/judo-review`). Project-only knowledge goes into your project's own docs. A maintainer merges clean PRs with green CI; then `kb index` in your app. Guide: [contribute.md](skills/judo-blueprint/references/contribute.md); criteria: [merge-criteria.md](skills/judo-catalog-maintain/references/merge-criteria.md).

## Skills

| Skill | For |
|---|---|
| `judo-blueprint` | Consumers: search the catalog, apply a blueprint or practice, pin the kb source |
| `judo-model-mermaid` | Draw a Mermaid diagram of a scope of a real JUDO model |
| `judo-blueprint-author` | Write or update one entry (format, `entry-lint`, `spec-check`, `claim-check`, `dox-agents`) |
| `judo-catalog-maintain` | `check-all` (every gate in one run), project sweeps, `judo-ng` evidence tool, merge criteria for catalog PRs |
| `.pi/skills/judo-catalog-expand` | Maintainers: build-session gap analysis, project compliance explore, then one catalog pass (evidence, neutral wording, generic renames) with parallel background agents and helper scripts |
| `judo-session-distill` | Planned: turn development sessions into catalog candidates (not implemented yet) |

## Checks

```bash
./mvnw validate -P download-model-cli                 # pinned JUDO CLI → target/judo-cli.jar (never tracked)
skills/judo-catalog-maintain/scripts/check-all        # all gates
```

`check-all` runs `entry-lint`, `spec-check`, `claim-check`, the `AGENTS.md` freshness check, the project registry check, unit tests, no tracked jars, no legacy entries, `kb dox lint`, and the kb search-quality eval (`kb-eval`).

## Rules for contributors

- Platform facts come from `catalog/agent-docs`. A catalog entry never contradicts them; when the docs are silent, the entry says *verify*.
- No project-specific content in entry bodies: no project names (`entry-lint` rejects them), no client business words, no single-project counts. Use neutral names and generic ids.
- Evidence is a real path in the project snapshot, never `unrecorded` when the code is available.
- Diagrams are plain Mermaid under `## Structure diagram`; keep them consistent with `## Model shape`.
- Contributors push only `contrib/<project-id>/<topic>` branches (or forks) and open a PR into `develop`; nobody pushes `develop`, `master` or tags. Different methods are added as variations or alternatives, never as replacements.
- The old `.claude/` agents, commands and scoring scripts are retired. They remain readable at the local tag `archive/pre-kb-restructure`.
