# Spec Delta

## MODIFIED Requirements

### Requirement: Published merge criteria
`judo-catalog-maintain/references/merge-criteria.md` SHALL list the hard gates (check-all on branch plus develop, catalog-only scope, platform evidence or *verify*, generic-only content, real evidence paths, no model files, no loss of other projects' citations) and the principles for new entries, added evidence, differing methods, corrections, conflicting branches and status. Contributors and the maintainer use the same document.

#### Scenario: Out-of-scope change
- **WHEN** a project branch changes `skills/`, `.pi/`, `tests/` or CI
- **THEN** that change is reviewed separately and never merged together with catalog content

#### Scenario: Status grows with usage
- **WHEN** a third project branch adds real evidence to an entry and it is merged
- **THEN** the entry's status becomes `emerging` (2 to 3 projects), and `established` at 4 or more

#### Scenario: Project-only content stays in the branch
- **WHEN** a branch adds a project measurement, a project-only fact or an entry that only fits that project
- **THEN** it is not merged, and the merge commit body lists it with the reason

#### Scenario: Reusable entry from one project
- **WHEN** a branch adds a best practice that other projects can apply, backed by one project
- **THEN** it may be merged in generic wording with `status: single-project`

#### Scenario: Doc citation as platform evidence
- **WHEN** a platform claim is backed by a judo-ng behaviour doc at a recorded SHA
- **THEN** a `repo@sha:path#heading` citation satisfies the evidence gate; a plan or change proposal does not

## ADDED Requirements

### Requirement: Merge runs through the flow
Merging a contribution branch SHALL run through the `judo:branch-merge` flow, which uses the branch review, judges evidence and generic wording, and records what was not merged. The contribution guide SHALL name the flow and tell contributors how to cite judo-ng without a local checkout.

#### Scenario: Contributor cites judo-ng
- **WHEN** a contributor adds a platform fact
- **THEN** the guide shows the evidence tool commands that search the judo-ng docs index and fetch only the cited file, and the citation formats to use
