# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Contributions arrive through project branches`
- TO: `### Requirement: Contributions arrive as pull requests`

## MODIFIED Requirements

### Requirement: Contributions arrive as pull requests
Distilled candidates for a project SHALL be authored on a `contrib/<project-id>/<topic>` branch and opened as a pull request into `develop` (see capability `catalog-contribution-branches`), reviewed by the `judo:pr-review` flow and merged by a maintainer under the published merge criteria. There is no separate consent record; redaction and review still apply.

#### Scenario: Distilled candidates for a project
- **WHEN** a distillation run on a project's sessions yields accepted candidates
- **THEN** they are committed to a `contrib/<project-id>/<topic>` branch, pass `redact-check` and `check-all`, and reach `develop` only through a PR that `judo:pr-review` labelled clean and a maintainer merged
