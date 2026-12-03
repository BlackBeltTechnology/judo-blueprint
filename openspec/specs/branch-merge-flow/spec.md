# branch-merge-flow Specification

## Purpose
A pi flow that turns a `project/<id>` contribution branch into an evidenced, generic-only merge candidate, with deterministic steps for mechanics and role agents for judgment.

## Requirements

### Requirement: Flow entry point
The repository SHALL ship a pi flow `judo:branch-merge` that takes a contribution branch name and runs from a checkout of `develop`. It SHALL refuse to start on a dirty working tree or when the branch has no commits ahead of `develop`.

#### Scenario: Start the flow
- **WHEN** the developer runs `/judo:branch-merge` with branch `project/rackinspect` on a clean `develop`
- **THEN** the flow fetches the branch, and the run report names the branch, the merge base and the commits judged

#### Scenario: Nothing to judge
- **WHEN** the branch has no commits ahead of `develop`
- **THEN** the flow ends with that reason and changes nothing

### Requirement: Deterministic mechanics
Diffing and classifying the branch, extracting claims from changed agent-docs and entries, resolving versions, updating the judo-ng docs index, fetching targeted code, running gates and writing the report SHALL be deterministic code steps, not agent steps.

#### Scenario: Claims extracted
- **WHEN** the branch adds sections to agent-docs files
- **THEN** a claims file lists one item per added or changed statement with file, heading and text, without an agent call

### Requirement: Agent results stored and checked by the flow
Role agents SHALL return verdicts, flags and the not-merged list as step outputs; deterministic steps SHALL write them to the run directory. The flow SHALL verify mechanically that every strip, reword or hold flag and every verify verdict was applied to the candidate before the gates can pass.

#### Scenario: Agent reports work it did not do
- **WHEN** a flagged excerpt is still in the candidate file after the rewrite step
- **THEN** the gate step fails with that excerpt named and routes back to the rewrite step

#### Scenario: Malformed agent output
- **WHEN** a validator returns lines that are not JSON or lack a well-formed citation
- **THEN** those lines are dropped and the affected claims are judged again, at most twice, then recorded as *verify*

### Requirement: Evidence validation by role agent
Each claim SHALL be judged by a review-role agent that follows the judo-ng evidence rules: docs index first, a targeted code check only where docs do not decide. Every verdict SHALL carry a citation or *verify*.

#### Scenario: Claim batch judged
- **WHEN** the validator finishes a batch
- **THEN** every claim in the batch has one verdict (supported, contradicted or verify) and supported or contradicted verdicts cite `repo@sha:path#heading` or `repo@sha:path:line`

### Requirement: Generic-only check
A review-role agent SHALL flag project names, client business words, project measurements, project-only facts and entries that only fit the contributing project. Flagged content SHALL be reworded generically or kept out of the merge candidate.

#### Scenario: Project measurement in agent-docs
- **WHEN** an agent-doc section states build times measured on the contributing project
- **THEN** the measurement is removed from the merge candidate and listed as not merged with the reason

#### Scenario: Reusable best practice
- **WHEN** a new best practice describes a mechanism other projects can apply
- **THEN** it stays in the merge candidate in generic wording, with the project only in `projects:`, `evidence:` and `project:` tags

### Requirement: Merge candidate on a local branch
A coding-role agent SHALL apply accepted content to a local branch `merge/<project-id>` created from `develop`: contradicted claims corrected, unverified claims marked *verify*, citations added, flagged content removed or reworded. It SHALL NOT change `develop`, the project branch or any remote.

#### Scenario: Candidate written
- **WHEN** the rewrite step ends
- **THEN** `merge/<project-id>` exists locally, `develop` and `project/<project-id>` point at the same commits as before

### Requirement: Gates with bounded fix loop
The flow SHALL run `check-all` and the generic and path lints on the merge candidate, and on failure loop back to the rewrite step at most three times before stopping with the failures listed.

#### Scenario: Gate fails twice then passes
- **WHEN** `check-all` fails on the first two candidates and passes on the third
- **THEN** the flow continues to approval with the passing candidate

### Requirement: Approval and record
The flow SHALL ask the user to approve before the candidate is merged into `develop` locally. The merge commit SHALL be titled `merge(<project-id>): <summary>` and its body SHALL list everything not merged with its reason. The flow SHALL NOT push.

#### Scenario: User declines
- **WHEN** the user rejects the candidate
- **THEN** `develop` is unchanged and the report and `merge/<project-id>` remain for review

#### Scenario: Run report
- **WHEN** the flow ends
- **THEN** a report lists the judo-ng SHAs used, the repos and paths fetched for code, the verdict per claim and what was not merged
