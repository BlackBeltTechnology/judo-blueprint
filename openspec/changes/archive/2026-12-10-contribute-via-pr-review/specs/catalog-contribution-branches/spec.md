# Spec Delta

## ADDED Requirements

### Requirement: Contributions are pull requests into develop
Every catalog contribution SHALL reach `develop` only as a pull request merged on GitHub. Contributors SHALL push a branch `contrib/<project-id>/<topic>` (or a fork branch) created from `develop` and open the PR against `develop`. `<project-id>` is the project's lowercase repository name. Nobody SHALL push to `develop`, `master` or tags.

#### Scenario: New contribution
- **WHEN** a project's agent finds a missing platform fact
- **THEN** the contributor branches `contrib/<project-id>/<topic>` from the current `develop`, commits `catalog(<project-id>): <what>`, runs `check-all`, pushes the branch and opens a PR into `develop`

#### Scenario: Protected branches
- **WHEN** anyone pushes from a clone of this repository
- **THEN** `develop`, `master` and tags are unchanged; they change only through merged PRs and release CI

### Requirement: Project kb reads develop or a tag
`judo-blueprint/scripts/pin-source` SHALL write a git kb source with `subdir: catalog` pinned to `develop` for contributing projects or to a release tag or SHA for consume-only projects. It SHALL reject `master`, `main`, `HEAD` and any other branch name.

#### Scenario: Contributor setup
- **WHEN** `pin-source develop --project <app>` runs
- **THEN** `<app>/.pi/dashboard/knowledge_base.json` has one judo-blueprint git source with `pin: develop` and `subdir: catalog`, and earlier judo-blueprint sources are replaced

#### Scenario: Branch other than develop
- **WHEN** `pin-source contrib/alpha/topic` runs
- **THEN** it exits with a usage error and writes nothing

#### Scenario: Re-index after a merge
- **WHEN** a PR is merged into `develop`
- **THEN** `kb index` (or a pi reload) in a project pinned to `develop` makes the merged content searchable

### Requirement: Project-only knowledge stays in the project
Content a review flags as project-specific SHALL NOT be merged. The contribution guide SHALL tell contributors to remove it from the PR or move it into their own project's documentation, which their kb indexes through its own filesystem source.

#### Scenario: Flagged measurement
- **WHEN** a review flags a build time measured on the project
- **THEN** the contributor removes it from the PR or moves it to the project's own docs, and pushes again

### Requirement: Review runs through the flow
Pull requests SHALL be reviewed by the `judo:pr-review` flow, which posts evidence and generic-only feedback on the PR. A maintainer merges a PR on GitHub only after the flow labelled it `catalog:review-clean` and CI passed. The contribution guide SHALL name the flow, explain how to answer its comments, and show how to cite judo-ng without a local checkout.

#### Scenario: Contributor answers a review
- **WHEN** the contributor commits the suggested rewordings and pushes
- **THEN** the next flow run reviews the PR again because its head changed

#### Scenario: Contributor cites judo-ng
- **WHEN** a contributor adds a platform fact
- **THEN** the guide shows the evidence tool commands that search the judo-ng docs index and fetch only the cited file, and the citation formats to use

## MODIFIED Requirements

### Requirement: Contributors align with the catalog's methods
The contribution guide (`judo-blueprint/references/contribute.md`) SHALL tell contributors how to add what is missing in their pull request: platform facts with evidence or *verify*; new entries through `judo-blueprint-author`; their project's evidence on existing entries; a different method as a variation or alternative rather than a replacement; generic wording. Contributors run `check-all` before pushing.

#### Scenario: Different method
- **WHEN** a project solves a covered problem differently
- **THEN** the PR adds the method under `## Variations` or as a new entry with mutual `alternatives:`, and the existing method stays

### Requirement: Published merge criteria
`judo-catalog-maintain/references/merge-criteria.md` SHALL list the hard gates (CI green on the PR, catalog-only scope, platform evidence or *verify*, generic-only content, real evidence paths, no model files, no loss of other projects' citations, a clean `judo:pr-review` review on the current head) and the principles for new entries, added evidence, differing methods, corrections, conflicting PRs and status. Contributors, the review flow and the maintainer use the same document.

#### Scenario: Out-of-scope change
- **WHEN** a PR changes `skills/`, `.pi/`, `tests/` or CI
- **THEN** that change is reviewed separately and never merged together with catalog content

#### Scenario: Status grows with usage
- **WHEN** a PR from a third project adds real evidence to an entry and it is merged
- **THEN** the entry's status becomes `emerging` (2 to 3 projects), and `established` at 4 or more

#### Scenario: Project-only content stays in the branch
- **WHEN** a PR adds a project measurement, a project-only fact or an entry that only fits that project
- **THEN** the review flags it on the PR with the reason, and the PR is not merged until it is removed

#### Scenario: Reusable entry from one project
- **WHEN** a PR adds a best practice that other projects can apply, backed by one project
- **THEN** it may be merged in generic wording with `status: single-project`

#### Scenario: Doc citation as platform evidence
- **WHEN** a platform claim is backed by a judo-ng behaviour doc at a recorded SHA
- **THEN** a `repo@sha:path#heading` citation satisfies the evidence gate; a plan or change proposal does not

## REMOVED Requirements

### Requirement: One contribution branch per project
**Reason**: Long-lived `project/*` branches drift from `develop` and hide the filtering from contributors.
**Migration**: Open a pull request into `develop` from `contrib/<project-id>/<topic>`; see "Contributions are pull requests into develop". Existing `project/*` branches are opened as one PR each and then deleted.

### Requirement: Project kb reads its own branch
**Reason**: There are no project branches; every contributor reads the shared `develop`.
**Migration**: Run `pin-source develop --project <app>` and re-index.

### Requirement: Branch review tool
**Reason**: The `judo:pr-review` flow selects and reviews open PRs and posts the result on GitHub.
**Migration**: Use `/judo:pr-review` (or the PR list on GitHub) instead of `branch-review`.

### Requirement: Merge runs through the flow
**Reason**: Merging moves to GitHub; the flow only reviews.
**Migration**: See "Review runs through the flow".
