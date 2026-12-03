# judo-ng-evidence Specification

## Purpose
Verifies JUDO platform claims against judo-ng on any machine, docs first and code only where the docs do not decide, without ever pulling judo-ng as a whole.

## Requirements

### Requirement: Never pull judo-ng whole
The evidence tooling SHALL NOT clone, check out or download all of judo-ng or all files of any subrepo. It SHALL fetch only documentation files of the subrepos, and code files only of the repos and paths that a claim's evidence search selects.

#### Scenario: Docs setup on a clean machine
- **WHEN** the setup runs with no judo-ng on the machine
- **THEN** every subrepo listed in the superproject's `.gitmodules` has only its `*.md` and `*.adoc` files on disk, and no other file of any subrepo is present

#### Scenario: Code check for one claim
- **WHEN** a claim needs a code check and its docs hits point at one file in one repo
- **THEN** only that repo's selected paths at the resolved SHA are fetched, and no other repo receives code files

### Requirement: Separate judo-ng docs index
The judo-ng docs SHALL be indexed into a kb database of their own, outside the catalog kb. The index SHALL record the SHA of each subrepo it was built from, and SHALL exclude plans, change proposals and archives from the evidence lane.

#### Scenario: Catalog kb untouched
- **WHEN** the judo-ng docs index is built
- **THEN** the repository's `.pi/dashboard/knowledge_base.json` and the catalog `kb-eval` results are unchanged

#### Scenario: Plan is not evidence
- **WHEN** the only doc that states a claim is a plan or change proposal (for example a document with as-is and gap sections, or a file under `openspec/changes/`)
- **THEN** the claim is not marked supported by docs

### Requirement: Fresh docs before verification
Before a verification run, the docs index SHALL be updated to the current head of each subrepo's tracked branch, and a run SHALL report the SHAs it used.

#### Scenario: Stale index
- **WHEN** a subrepo's tracked branch has moved since the last index
- **THEN** that subrepo's docs are refreshed and re-indexed before any claim is judged

### Requirement: Docs first, code only if necessary
Each claim SHALL first be judged against the judo-ng docs index. A claim that a behaviour doc decides is settled with a doc citation. A claim the docs leave partial or silent SHALL go to a targeted code check; a claim neither settles SHALL be marked *verify*.

#### Scenario: Docs decide
- **WHEN** a per-file `AGENTS.md`, an `openspec/specs` file or a reference doc states the claim or its opposite
- **THEN** the verdict is supported or contradicted with a `repo@sha:path#heading` citation and no code is fetched

#### Scenario: Docs point, code decides
- **WHEN** the docs only name the class or file involved
- **THEN** that file is fetched at the resolved SHA, read, and the verdict cites `repo@sha:path:line`

#### Scenario: Nothing decides
- **WHEN** neither docs nor the targeted code check decide the claim
- **THEN** the claim is marked *verify* with the searches tried, and is never presented as fact

### Requirement: Kb-guided code targeting
The repos and paths fetched for a code check SHALL be chosen from the claim's docs-index hits and the symbols named in the claim, never from a fixed list or a full-repo search.

#### Scenario: Targets from hits
- **WHEN** a claim's docs hits name `models/judo-meta-rdbms` and `CheckRdbmsModelCompatibility`
- **THEN** the code check fetches that repo's paths containing that class and nothing from other repos

### Requirement: Version to repo and SHA
A version string or artifact named in a claim SHALL be resolved to `repo@sha` by searching the subrepos' tags, then the published artifact's source reference. An unresolved version SHALL leave the claim *verify* and SHALL NOT fall back to the latest branch head.

#### Scenario: Version not tagged in the obvious repo
- **WHEN** a claim cites a build whose SHA suffix is not a tag in the repo the artifact name suggests
- **THEN** the resolver searches the other subrepos' tags and then the artifact's published source reference, and reports which one matched or that none did

### Requirement: Machine-independent tooling
Evidence tooling, skills and agent prompts SHALL NOT contain absolute or home-directory paths or depend on a personal checkout. A local judo-ng location MAY be given by an environment variable; without it the tooling fetches as specified above.

#### Scenario: Path lint
- **WHEN** a file under `skills/` or `.pi/skills/` contains `/Users/<name>`, `/home/<name>` or `~/Projects`
- **THEN** `check-all` fails and names the file and line
