## MODIFIED Requirements

### Requirement: Superseded threads
Before the flow posts a review, it SHALL delete its earlier threads that hold only its own comments, resolved or not, and SHALL shorten its earlier review bodies to one line. Threads where someone else wrote SHALL stay. A hidden comment SHALL never count as accepted.

#### Scenario: Re-review on the same head
- **WHEN** the flow reviews a PR again and an earlier thread of ours has no reply
- **THEN** that thread is deleted, the earlier review body says it was superseded, and only the new review's comments remain

#### Scenario: Conversation kept
- **WHEN** an earlier thread of ours has a reply from the contributor
- **THEN** it stays on the PR with its replies
