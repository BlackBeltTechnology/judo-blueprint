# pr-review-flow Specification

## Purpose
Reviews open catalog pull requests against the merge criteria and judo-ng evidence, and returns the result as GitHub feedback that contributors act on, without changing content or merging.

## Requirements

### Requirement: Flow entry point
The repository SHALL ship a pi flow `judo:pr-review`. It SHALL run in any checkout of this repository without changing it, take an optional PR number, and otherwise review every open PR into `develop` that is our turn, one after another in the same run. It SHALL take a `dry_run` input that writes the reviews locally without posting.

#### Scenario: Run without a PR number
- **WHEN** the flow starts with no task and two open PRs are our turn
- **THEN** it reviews both, oldest first, in one run

#### Scenario: One PR given
- **WHEN** the flow starts with task `#12`
- **THEN** it reviews only PR 12, whether or not it is our turn

#### Scenario: Dry run
- **WHEN** the flow runs with `dry_run` set
- **THEN** each review is written to `target/pr-review/<n>/review.json` and nothing is posted to GitHub

#### Scenario: Checkout left alone
- **WHEN** the flow runs while the checkout is on a feature branch with uncommitted changes
- **THEN** it reviews against `origin/develop`, and the checkout's branch, index and working files are unchanged; it writes only under `target/pr-review/` and to `refs/judo-pr/*`

### Requirement: Deterministic mechanics
Selecting PRs, fetching their heads, extracting claims, updating the judo-ng docs index, running gates, mapping flags to diff lines, posting to GitHub and writing the report SHALL be deterministic code steps. Only judging evidence and generic wording SHALL be agent steps, and agents SHALL NOT post to GitHub or write to the repository.

#### Scenario: Agent wants to comment
- **WHEN** a review agent produces a flag
- **THEN** the flag is returned as step output and only the posting step sends it to GitHub

### Requirement: Agent output checked
The flow SHALL validate every agent verdict and flag: well-formed JSON, a known claim id, and an excerpt that occurs verbatim in the PR's file. Malformed or missing verdicts SHALL be requested again at most twice; what is still missing SHALL be listed in the review summary as not judged.

#### Scenario: Excerpt not in the file
- **WHEN** a flag's excerpt does not occur in the PR's version of the file
- **THEN** the flag is not posted inline and is reported as unverifiable in the local report

### Requirement: Our-turn selection
A PR SHALL be our turn when it is open, targets `develop`, is not a draft, and at least one holds: the flow never reviewed it; its head commit changed since our last review; every review thread we opened is resolved or has a reply from someone else; or a review was re-requested or a comment asks for re-review after our last review.

#### Scenario: Waiting for the contributor
- **WHEN** our last review is on the current head, two of our threads are unresolved without reply, and nobody asked for re-review
- **THEN** the PR is skipped

#### Scenario: Contributor pushed
- **WHEN** the head commit differs from the commit recorded in our last review
- **THEN** the PR is our turn

#### Scenario: Contributor answered every thread
- **WHEN** no new commit exists but each of our threads is resolved or has a reply
- **THEN** the PR is our turn

### Requirement: Fast fail
The flow SHALL stop with a short report before any agent runs when GitHub access is unavailable or when no open PR is our turn.

#### Scenario: No PR is our turn
- **WHEN** every open PR into `develop` is waiting for its contributor, or none is open
- **THEN** the run ends with outcome `nothing` and no agent is started

#### Scenario: Not logged in
- **WHEN** `gh auth status` fails
- **THEN** the run ends with outcome `no-auth` and the reason, and no agent is started

### Requirement: No PR code runs
The flow SHALL NOT execute any file taken from a PR. Gates SHALL run the scripts of the local `develop` checkout against the PR's `catalog/` tree only, and CI results SHALL be read from GitHub.

#### Scenario: PR changes a gate script
- **WHEN** a PR modifies `skills/judo-catalog-maintain/scripts/check-all`
- **THEN** the flow runs `develop`'s `check-all` on the PR's catalog content, and the PR's script is never executed

#### Scenario: CI status
- **WHEN** the PR's GitHub checks have failed
- **THEN** the review summary lists the failed checks and the PR is not labelled clean

### Requirement: GitHub access without committed secrets
The flow SHALL reach GitHub only through `gh`, resolved through the dashboard tool registry when available. A `GH_TOKEN` in the environment SHALL take precedence over the `gh` keyring login. No token SHALL be stored in the repository or the run directory.

#### Scenario: Vault token present
- **WHEN** the session environment has `GH_TOKEN` from the credential vault
- **THEN** `gh` uses that token for every call

#### Scenario: Run artefacts
- **WHEN** a run finishes
- **THEN** no file under `target/pr-review/` or the repository contains a GitHub token

### Requirement: Review content
For each reviewed PR the flow SHALL judge every changed catalog claim for evidence and every changed passage for project-specific content, using the published merge criteria, and SHALL post the result as one GitHub review on the PR's current head.

#### Scenario: Project measurement
- **WHEN** a PR adds "full build about 1:08 min on a mid-size application" to an agent-doc
- **THEN** the review has an inline comment on that line naming the flag `measurement` and asking to remove it or move it to the project's own docs

#### Scenario: Generic rewording available
- **WHEN** a flagged sentence has a generic rewording
- **THEN** the inline comment carries it as a GitHub suggestion the contributor can commit with one click

#### Scenario: Unverified platform claim
- **WHEN** a new platform claim has no evidence and the judo-ng docs do not decide it
- **THEN** the comment asks for a citation or the word *verify*, and names the citation formats

#### Scenario: Flag outside the diff
- **WHEN** a flag points at a line the PR did not change
- **THEN** it is listed in the review summary with file and heading instead of inline

### Requirement: Out-of-scope files
When a PR changes files outside `catalog/` (other than its project's row in `PROJECTS.md`), the review SHALL list them as needing a separate PR and maintainer review, SHALL judge only the catalog part, and SHALL NOT mark the PR merge-ready.

#### Scenario: Mixed PR
- **WHEN** a PR changes a catalog entry and `.pi/flows/agents/judo-generic-checker.md`
- **THEN** the entry is reviewed, the agent file is listed as out of scope, and the PR gets no merge-ready comment

### Requirement: Labels and merge-ready mention
After each review the flow SHALL set exactly one of the labels `catalog:needs-changes` or `catalog:review-clean`. A PR SHALL be clean when it has no open flag, every claim has evidence or *verify*, CI is green and nothing is out of scope. On a clean PR the flow SHALL post a comment that mentions the `gh` user running the flow and summarises what the PR adds. The flow SHALL NOT merge.

#### Scenario: Clean PR
- **WHEN** the review finds nothing and CI is green
- **THEN** the PR is labelled `catalog:review-clean` and a comment `@<gh-user>` lists the added and changed entries and agent-doc sections, and the PR stays open

#### Scenario: Flags remain
- **WHEN** the review has at least one flag
- **THEN** the PR is labelled `catalog:needs-changes` and no merge-ready comment is posted

### Requirement: Review record
Each posted review SHALL carry a hidden marker with the reviewed head commit, and the flow SHALL write `target/pr-review/<n>/REPORT.md` with the selection reason, verdicts, flags, gate and CI results and the posted review URL.

#### Scenario: Marker read back
- **WHEN** the next run inspects a PR the flow reviewed before
- **THEN** it reads the reviewed head commit from the marker of our latest review

### Requirement: Daily automation
The repository SHALL ship a dashboard automation that runs `judo:pr-review` daily at 16:00 local time on the maintainer's machine, hidden from the main board, with runs queued rather than dropped, and archived when they end.

#### Scenario: Scheduled run with nothing to do
- **WHEN** the automation fires and no PR is our turn
- **THEN** the flow ends with outcome `nothing` and the session is archived
