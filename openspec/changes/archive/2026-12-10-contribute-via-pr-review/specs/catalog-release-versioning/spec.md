# Spec Delta

## MODIFIED Requirements

### Requirement: Consumer pinning
A consumer project SHALL be able to pin one release tag for both the catalog and the skills:
- in its kb config, as a `git` source with `pin: v<version>` and `subdir: catalog`;
- as a pi package, with `pi install git:<repo>@v<version>`.

Both SHALL resolve to exactly the tagged tree. A contributing project SHALL also be able to pin its kb source to `develop`, a moving pin that follows merged pull requests after each re-index.

#### Scenario: Pin a feature build
- **WHEN** a rackinspect worktree pins `v1.0.0.20261110_101500_ab12cd3_feature_JNG_6380_cli_guidance` and runs `kb index`
- **THEN** its kb results come from that tagged catalog, and the indexed revision equals `ab12cd3`

#### Scenario: Skills at the same tag
- **WHEN** the consumer installs the pi package at the same tag
- **THEN** the installed skills' scripts match that tag's `skills/` tree

#### Scenario: Upgrade is explicit
- **WHEN** a newer build is tagged
- **THEN** the consumer's index does not change until its `pin` is edited

#### Scenario: Contributor follows develop
- **WHEN** a project pinned to `develop` runs `kb index` after a PR was merged
- **THEN** its kb results include the merged content
