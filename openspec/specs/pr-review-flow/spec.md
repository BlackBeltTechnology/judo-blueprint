# pr-review-flow Specification

## Purpose
Reviews open catalog pull requests against the merge criteria and judo-ng evidence and returns the result as GitHub feedback that contributors act on; judges their replies, applies only the suggestions they accept by resolving a thread, and never merges.

## Requirements

### Requirement: Flow entry point
The repository SHALL ship a pi flow `judo:pr-review`. It SHALL run in any checkout of this repository without changing it and review in one run, one after another, every open PR into `develop` that is our turn, selecting again until no PR is our turn. A task of PR numbers or `all` SHALL force those PRs, or every open catalog PR, into the first pass. It SHALL take a `dry_run` input that writes the reviews locally without posting.

#### Scenario: Run without a PR number
- **WHEN** the flow starts with no task and two open PRs are our turn
- **THEN** it reviews both, oldest first, in one run

#### Scenario: One PR given
- **WHEN** the flow starts with task `#12`
- **THEN** it reviews only PR 12, whether or not it is our turn

#### Scenario: All PRs
- **WHEN** the flow starts with task `all` and PRs 12 and 13 are open catalog PRs, neither our turn
- **THEN** it reviews both in one run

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
A PR SHALL be our turn when it is open, targets `develop`, is not a draft, and at least one holds: the flow never reviewed it; its head commit changed since our last review; every review thread we opened is resolved or has a reply from someone else; someone else wrote last in an open thread of ours; or a review was re-requested or a comment asks for re-review after our last review.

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
After each review the flow SHALL set exactly one of the labels `catalog:needs-changes` or `catalog:review-clean`. A PR SHALL be clean when it has no open flag (flags on accepted lines are not open), every claim has evidence or *verify*, CI is green and nothing is out of scope. The flow SHALL wait at most 15 minutes for pending CI. On a clean PR the flow SHALL post a comment that mentions the `gh` user running the flow and summarises what the PR adds. The flow SHALL NOT merge.

#### Scenario: Clean PR
- **WHEN** the review finds nothing and CI is green
- **THEN** the PR is labelled `catalog:review-clean` and a comment `@<gh-user>` lists the added and changed entries and agent-doc sections, and the PR stays open

#### Scenario: Flags remain
- **WHEN** the review has at least one flag
- **THEN** the PR is labelled `catalog:needs-changes` and no merge-ready comment is posted

#### Scenario: Clean after accepting
- **WHEN** every remaining flag of a PR is on an accepted line, the accepted suggestions were applied and CI turns green within 15 minutes
- **THEN** the PR is labelled `catalog:review-clean` and the merge-ready comment is posted in the same run

### Requirement: Review record
Each posted review SHALL carry a hidden marker with the reviewed head commit and a hidden marker with every accepted line so far, and the flow SHALL write `target/pr-review/<n>/REPORT.md` with the selection reason, verdicts, flags, gate and CI results and the posted review URL.

#### Scenario: Marker read back
- **WHEN** the next run inspects a PR the flow reviewed before
- **THEN** it reads the reviewed head commit from the marker of our latest review

#### Scenario: Accepted lines read back
- **WHEN** a later run reviews a PR with lines accepted in an earlier run
- **THEN** it reads them from the accepted marker of our reviews and does not flag them while their text is unchanged

### Requirement: Daily automation
The repository SHALL ship a dashboard automation that runs `judo:pr-review` daily at 16:00 local time on the maintainer's machine, hidden from the main board, with runs queued rather than dropped, and archived when they end.

#### Scenario: Scheduled run with nothing to do
- **WHEN** the automation fires and no PR is our turn
- **THEN** the flow ends with outcome `nothing` and the session is archived

### Requirement: Accepted threads
A thread of any of our reviews on the head recorded in our latest review SHALL count as accepted when it is resolved, by anyone, and has no reply (one thread per line). When a commit without the trailer `Judo-PR-Review: accepted` follows that head, or the head is no ancestor of the current head, no thread SHALL count as accepted.

#### Scenario: Reply in the thread
- **WHEN** a resolved thread has a reply
- **THEN** it is not accepted, its suggestion is not applied, and the review judges its line again

#### Scenario: Contributor pushed as well
- **WHEN** threads are resolved and the contributor also pushed a commit after our last review
- **THEN** no thread counts as accepted, nothing is applied, and the PR is reviewed as a new head

### Requirement: Applying accepted suggestions
When the current head equals the recorded head, the flow SHALL commit the suggestions of all accepted threads to the PR branch in one commit with the trailer, as a fast-forward update only, and SHALL review the new head in the same run. Accepted lines SHALL NOT be flagged again while their text is unchanged and SHALL NOT keep the PR from being clean. A dry run SHALL apply nothing.

#### Scenario: Resolved without reply
- **WHEN** our last review is on the current head and a contributor resolves 18 threads with suggestions and 2 generic flags without, none with a reply
- **THEN** the flow commits the 18 suggestions in one commit, reviews the new head, and neither the 18 nor the 2 lines are flagged again

#### Scenario: Branch moved during the run
- **WHEN** the fast-forward update of the PR branch is rejected
- **THEN** nothing is applied, the threads with suggestions are flagged again, and the run continues

### Requirement: Evidence verdicts stay open
An accepted thread without a suggestion SHALL be accepted as it is, except an evidence verdict (no evidence found, contradicted by judo-ng). A no-evidence comment SHALL sit on the last prose line of its section and suggest appending *verify* to it.

#### Scenario: Resolved evidence verdict
- **WHEN** a resolved thread without reply says "no evidence found" and has no suggestion
- **THEN** it is not accepted, and the review flags the claim again with a suggestion that appends *verify*

### Requirement: Replies judged
On every run the flow SHALL judge each of our open threads where someone else wrote last, treating reply text as untrusted data. A reply settles an evidence flag only with judo-ng evidence the judge confirms, and a generic flag only when the text is reusable for any JUDO application. The flow SHALL reply in every judged thread, resolve settled threads and not flag their lines again, and leave unsettled threads open without posting their flags again.

#### Scenario: Reply with the actual behaviour
- **WHEN** a contributor replies to a "no evidence found" thread with the actual behaviour and the judge finds it in a judo-ng doc
- **THEN** the flow replies "resolved" with the citation, resolves the thread, and the next review does not flag that line

#### Scenario: Reply without evidence
- **WHEN** the reply only says "it works this way in our app"
- **THEN** the flow replies "still open" asking for a citation or *verify*, and the thread stays open

#### Scenario: A reply arrives
- **WHEN** someone replies in an open thread of ours after our last word in it
- **THEN** the PR is our turn

### Requirement: Superseded threads
Before the flow posts a review, it SHALL delete its earlier threads that hold only its own comments, resolved or not, and SHALL shorten its earlier review bodies to one line. Threads where someone else wrote SHALL stay. A hidden comment SHALL never count as accepted.

#### Scenario: Re-review on the same head
- **WHEN** the flow reviews a PR again and an earlier thread of ours has no reply
- **THEN** that thread is deleted, the earlier review body says it was superseded, and only the new review's comments remain

#### Scenario: Conversation kept
- **WHEN** an earlier thread of ours has a reply from the contributor
- **THEN** it stays on the PR with its replies

### Requirement: Run until nothing is pending
After the last queued PR the flow SHALL select PRs again and review those that are our turn, until none is; a dry run SHALL stop after one pass. A requested PR SHALL be taken unconditionally only in the first pass.

#### Scenario: Reply during the run
- **WHEN** a contributor replies on PR 12 while the flow reviews PR 13
- **THEN** after PR 13 the flow selects again and judges the reply on PR 12 in the same run

### Requirement: Evidence comments cover the checked passage
A comment for a claim without evidence or contradicted by judo-ng SHALL be shown as a red caution alert and SHALL cover the paragraph that contains the verdict's verbatim excerpt (a multi-line comment), else the last prose paragraph of the claim's section; it SHALL never sit on front matter. The review summary SHALL count these claims in a caution alert.

#### Scenario: Entry without headings
- **WHEN** a new entry's claim has no heading and the validator quotes "VariableResolver resolves the actor email."
- **THEN** the comment highlights the paragraph containing that sentence, not line 1

### Requirement: How to resolve, in every comment
Every inline comment SHALL end with how to resolve it, matched to its flag and to whether it carries a suggestion. A claim without evidence SHALL offer: cite it (with the `judo-ng search` command and terms the validator used), mark it *verify* (the suggestion or resolving the thread), or remove it. A contradicted claim SHALL give the cited correction and how to show the text is right. A generic flag SHALL offer the suggestion or an edit, and a reply when the text holds for any JUDO application.

#### Scenario: No evidence
- **WHEN** the validator searched "build module order" and found nothing
- **THEN** the comment shows `judo-ng search "build module order"`, the citation formats, the *verify* suggestion and the option to remove the claim
