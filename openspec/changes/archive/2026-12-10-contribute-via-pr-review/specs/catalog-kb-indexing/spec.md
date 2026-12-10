# Spec Delta

## ADDED Requirements

### Requirement: Documented kb setup
The repository README SHALL describe the kb setup: a complete consumer `knowledge_base.json` example with the project's own filesystem source and the catalog git source, how to choose a release tag or `develop`, when to re-index, how to check that `kb_search` returns catalog entries, and the kb configuration of this repository itself.

#### Scenario: New consumer follows the README
- **WHEN** a developer copies the README's kb setup into a project and re-indexes
- **THEN** `kb_search` with a domain query returns files under `catalog/` from the pinned revision

#### Scenario: Contributor after a merge
- **WHEN** a developer reads the README after their PR was merged
- **THEN** it tells them to run `kb index` (or reload pi) to see the merged content
