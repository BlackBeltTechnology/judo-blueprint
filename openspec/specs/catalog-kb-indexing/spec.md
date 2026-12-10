# catalog-kb-indexing Specification

## Purpose
Makes the catalog fully conformant with the pi-dashboard kb index format, so `kb_search`, `kb_get` and `kb_neighbors` retrieve the right entry without helper scripts, both in this repo and in consumer projects.

## Requirements

### Requirement: Single consumable catalog root
All released knowledge SHALL live under one catalog root containing `best-practices/`, `model-blueprints/` and `agent-docs/`. Non-catalog content SHALL live outside that root and SHALL be excluded from indexing. Non-catalog content means `skills/`, `tests/`, `openspec/` and `.pi/`.

#### Scenario: Consumer indexes only the catalog
- **WHEN** a consumer configures the kb git source with `subdir` set to the catalog root
- **THEN** kb indexes no file from `skills/`, `tests/` or `.pi/`

### Requirement: kb-parseable frontmatter
Every catalog markdown file SHALL start with frontmatter that kb's parser accepts:
- single-line scalars or flow/indented lists only, with no `|` or `>` block scalars;
- `title` and `description` present;
- `keywords` and `aliases` providing search terms;
- `tags` providing facets of the form `domain:<d>`, `layer:<l>`, `project:<p>`, `status:<s>` (agent-docs: `status:platform` and no `project:`).

Companions (`*.agent.md`) and generated `AGENTS.md` indexes carry no frontmatter.

#### Scenario: Block scalar rejected
- **WHEN** a file uses `description: >` followed by indented lines
- **THEN** docs-lint fails, because kb would drop the value

#### Scenario: Searchable by alias
- **WHEN** a blueprint declares `aliases: [event log]` and a user searches `kb_search "event log"`
- **THEN** that blueprint is ranked among the top 3 sources

### Requirement: Chunk-friendly headings
Each catalog file SHALL use descriptive headings that name the entry, not generic labels alone. No section body SHALL exceed kb's maximum chunk size (4000 characters) without a sub-heading.

#### Scenario: Oversized section
- **WHEN** a section body exceeds 4000 characters with no sub-heading
- **THEN** docs-lint fails and names the heading path

### Requirement: Companions for large files
Every catalog markdown file over 300 lines or 15000 bytes SHALL have a companion `<name>.agent.md` next to it, as kb's DOX contract requires: no frontmatter, first line `# <name>.md — index`, a `Source: <repo path>` line, one `##` per `##` of the source with identical heading text, at most 250 lines, and no fact that is not in the source. `entry-lint` checks presence, form and heading coverage; `check-all` fails on any `kb dox lint` finding except large-index advisories.

#### Scenario: Missing companion
- **WHEN** an agent-doc grows past 300 lines without a companion
- **THEN** `entry-lint` and `kb dox lint` fail and name the missing `<name>.agent.md`

#### Scenario: Stale companion
- **WHEN** a source's `##` heading is renamed and its companion is not updated
- **THEN** `entry-lint` fails and lists the uncovered section

### Requirement: Cross-entry links
`Related` and `alternatives` references SHALL be `[[id]]` wikilinks or relative markdown links that resolve to an existing catalog file.

#### Scenario: Dangling link
- **WHEN** a `Related` section links `[[missing-entry]]`
- **THEN** docs-lint fails

#### Scenario: Graph neighbours
- **WHEN** `kb_neighbors` is called on an entry with two alternatives
- **THEN** both alternative entries are returned

### Requirement: DOX AGENTS.md per catalog directory
Every catalog directory SHALL contain an `AGENTS.md` with a `| File | Purpose |` table. The table SHALL have one row per entry or file, and each Purpose SHALL be a one-line summary of the entry.

#### Scenario: Lint clean
- **WHEN** CI runs `kb dox lint`
- **THEN** it reports no missing, stale or empty-purpose rows

### Requirement: Retrieval quality gate
The repository SHALL hold a golden query set mapping realistic questions to expected entries. CI SHALL run `kb eval` against a fresh index and SHALL fail when recall@5 falls below the threshold recorded in the repository.

#### Scenario: Regression blocked
- **WHEN** a change lowers recall@5 below the recorded threshold
- **THEN** the docs-lint job fails and reports the metric

### Requirement: Local index hygiene
The project kb config SHALL index the catalog root plus repository docs, and SHALL exclude non-catalog paths. The kb index database SHALL be gitignored.

#### Scenario: Index DB not committable
- **WHEN** a developer runs `git status` after reindexing
- **THEN** no file under `.pi/dashboard/kb/` appears as untracked or modified

### Requirement: Documented kb setup
The repository README SHALL describe the kb setup: a complete consumer `knowledge_base.json` example with the project's own filesystem source and the catalog git source, how to choose a release tag or `develop`, when to re-index, how to check that `kb_search` returns catalog entries, and the kb configuration of this repository itself.

#### Scenario: New consumer follows the README
- **WHEN** a developer copies the README's kb setup into a project and re-indexes
- **THEN** `kb_search` with a domain query returns files under `catalog/` from the pinned revision

#### Scenario: Contributor after a merge
- **WHEN** a developer reads the README after their PR was merged
- **THEN** it tells them to run `kb index` (or reload pi) to see the merged content
