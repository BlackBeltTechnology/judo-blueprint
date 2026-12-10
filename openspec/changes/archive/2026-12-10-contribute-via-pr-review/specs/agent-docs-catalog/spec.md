# Spec Delta

## MODIFIED Requirements

### Requirement: Not part of any skill
The one-time agent-docs import SHALL stay in its archived change folder. Platform verification SHALL run only through the judo-ng evidence tooling and the `judo:pr-review` flow, and skills and prompts SHALL NOT contain machine-specific paths or depend on a personal judo-ng checkout.

#### Scenario: Skills checked
- **WHEN** the `skills/` and `.pi/skills/` trees are searched for agent-docs import steps or absolute home paths
- **THEN** none are found

#### Scenario: Sweep finds a doc problem
- **WHEN** a project sweep notices an agent-docs error
- **THEN** it lists it for review in its PR body and does not edit agent-docs
