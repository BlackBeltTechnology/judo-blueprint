## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Labels and merge-ready mention
After each review the flow SHALL set exactly one of the labels `catalog:needs-changes` or `catalog:review-clean`. A PR SHALL be clean when it has no open flag, every claim has evidence or *verify*, CI is green and nothing is out of scope; flags on accepted lines are not open. While any CI check is pending the flow SHALL wait for it, at most 15 minutes. On a clean PR the flow SHALL post a comment that mentions the `gh` user running the flow and summarises what the PR adds. The flow SHALL NOT merge.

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
