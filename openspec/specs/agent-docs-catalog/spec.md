# agent-docs-catalog Specification

## Purpose
agent-docs are owned by this repository: the JUDO project template no longer ships them. They are imported once from the template's last version, made kb-conformant, and verified against the judo-ng platform code. The operator reviews every finding before any doc changes.

## Requirements

### Requirement: One-time import from the last template version
The catalog SHALL contain every non-`domain/` agent-doc of the template at `5bddd8b^`, rendered to static markdown, with catalog-only content preserved. No sync with the template SHALL remain afterwards.

#### Scenario: Import complete
- **WHEN** the import has run
- **THEN** every template `agent-docs/<path>.hbs` outside `domain/` has a `catalog/agent-docs/<path>`, and catalog-only sections from before the import are still present

#### Scenario: No sync tooling left
- **WHEN** CI inspects the repository after P1b
- **THEN** no skill or CI job reads agent-docs from the template

### Requirement: Static, harness-neutral docs
agent-docs SHALL contain:
- no Handlebars outside code fences;
- no `SKILL.md` links, `.claude/` paths, judospec or skill frontmatter;
- no sample project names;
- no `domain/` directory.

#### Scenario: Helper leftover
- **WHEN** a doc contains `{{ lowerCase model.name }}` in prose
- **THEN** entry lint fails

#### Scenario: JSX not flagged
- **WHEN** a doc contains `sx={{ mr: 2 }}` inside a `tsx` fence
- **THEN** entry lint passes

### Requirement: kb-conformant agent-docs
agent-docs SHALL:
- have kb frontmatter: `title`, one-sentence `description`, `aliases`, `keywords`, `tags` (`domain:`, `layer:`, `status:platform`);
- have a companion `<name>.agent.md` when over 300 lines or 15000 bytes;
- keep each section within one kb chunk;
- have a DOX `AGENTS.md` per directory;
- be covered by golden queries.

Format work only adds; it SHALL NOT rewrite existing text or headings.

#### Scenario: Agent-doc frontmatter
- **WHEN** an agent-doc lacks `aliases`, `keywords` or `tags`
- **THEN** `entry-lint` fails and names the key

#### Scenario: Stale companion
- **WHEN** a doc gains a `##` section its companion does not list
- **THEN** `entry-lint` fails and names the section

#### Scenario: Golden query
- **WHEN** `kb eval` runs the agent-docs golden queries
- **THEN** each expected doc is in the top 5

### Requirement: Verified against judo-ng, operator-reviewed
Each agent-docs change SHALL be checked against judo-ng at recorded SHAs, docs first and code where the docs do not decide. Every finding SHALL cite a judo-ng behaviour doc (`repo@sha:path#heading`) or code (`repo@sha:path:line`), or say *verify*. Every finding SHALL be accepted, rejected or edited by the operator, and only accepted findings SHALL change docs.

#### Scenario: Wrong claim found
- **WHEN** a backend doc states a dispatcher behaviour that `judo-runtime-core` does not implement
- **THEN** a finding with verdict `wrong`, `repo@sha:path:line` evidence and a proposed text appears in the review file

#### Scenario: Unreviewed change rejected
- **WHEN** a PR changes an agent-doc without a matching accepted finding
- **THEN** review fails

#### Scenario: Docs decide
- **WHEN** a judo-ng per-file `AGENTS.md` at a recorded SHA states the behaviour a claim describes
- **THEN** the finding cites that doc and no code is fetched

### Requirement: Not part of any skill
The one-time agent-docs import SHALL stay in its archived change folder. Platform verification SHALL run only through the judo-ng evidence tooling and the `judo:branch-merge` flow, and skills and prompts SHALL NOT contain machine-specific paths or depend on a personal judo-ng checkout.

#### Scenario: Skills checked
- **WHEN** the `skills/` and `.pi/skills/` trees are searched for agent-docs import steps or absolute home paths
- **THEN** none are found

#### Scenario: Sweep finds a doc problem
- **WHEN** a project sweep notices an agent-docs error
- **THEN** it lists it for review in its PR body and does not edit agent-docs
