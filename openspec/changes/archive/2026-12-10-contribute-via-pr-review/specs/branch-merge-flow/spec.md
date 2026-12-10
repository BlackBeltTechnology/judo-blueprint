# Spec Delta

## REMOVED Requirements

### Requirement: Flow entry point
**Reason**: `judo:branch-merge` is replaced by `judo:pr-review`, which reviews pull requests instead of project branches.
**Migration**: Run `/judo:pr-review` (or let the daily automation run it); see capability `pr-review-flow`.

### Requirement: Deterministic mechanics
**Reason**: Carried over to the new flow.
**Migration**: See `pr-review-flow` "Deterministic mechanics".

### Requirement: Agent results stored and checked by the flow
**Reason**: Carried over to the new flow; there is no rewrite to check any more.
**Migration**: See `pr-review-flow` "Agent output checked".

### Requirement: Evidence validation by role agent
**Reason**: Carried over to the new flow as part of the PR review.
**Migration**: See `pr-review-flow` "Review content".

### Requirement: Generic-only check
**Reason**: Carried over; flagged content is returned to the contributor as PR feedback instead of being rewritten.
**Migration**: See `pr-review-flow` "Review content".

### Requirement: Merge candidate on a local branch
**Reason**: The flow no longer changes content; contributors apply the feedback in their PR.
**Migration**: Contributors commit the review's suggestions; no `merge/<project-id>` branch is created.

### Requirement: Gates with bounded fix loop
**Reason**: Without a rewrite step there is nothing to fix in a loop; gates run once per review against `develop`'s scripts.
**Migration**: See `pr-review-flow` "No PR code runs".

### Requirement: Approval and record
**Reason**: Merging happens on GitHub by a human; the flow labels the PR and mentions the maintainer.
**Migration**: See `pr-review-flow` "Labels and merge-ready mention" and "Review record".
