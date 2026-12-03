# Spec Delta

## MODIFIED Requirements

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
