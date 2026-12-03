# Design

## Context

See `proposal.md` for the motivation. The current state:

- **The skill path depends on one machine.** `.pi/skills/judo-catalog-expand` prompts point at `target/judo-ng-read/wt/`, worktrees that untracked scripts built from a local superproject checkout (`git rev-parse --git-common-dir` resolves into the personal judo-ng clone). Some prompts also hard-code the developer's home directory.
- **The kb engine indexes only markdown and AsciiDoc.** A configured `include` of `*.java` was ignored in a test. Its `git` source kind clones with submodule recursion disabled.
- **judo-ng is a superproject with 102 submodules,** about 5.6 GB checked out. `.gitmodules` tracks `develop` for 97 of them and `master` for 8.

### Spike measurements (`target/kb-judo-ng-spike/`, ignored)

| Measurement | Result |
|---|---|
| Docs index over 103 subrepos | 4,566 docs, 33,498 chunks, 96 s, about 45 MB |
| Docs-only sparse clone of one subrepo | 4.5 s, 316 KB `.git`, only `.md` on disk |
| Fetching one code file afterwards | 1.7 s |
| 26 claims with known code verdicts | docs decided 5 correctly, partial 9, silent 12, **wrong 0** |
| 14 rackinspect claims | docs decided 2 (both from a plan document), partial 5, silent 7 |

Most decided claims came from per-file `X.java.AGENTS.md` records.

## Goals / Non-Goals

**Goals:**
- Docs-first verification of platform claims on any machine, with code fetched only where the docs point.
- One flow that takes a contribution branch to a gated, evidenced, generic-only merge candidate and asks before merging.
- Remove machine-specific paths and enforce that with a lint.

**Non-Goals:**
- Indexing judo-ng code in kb (the engine cannot).
- Pushing from the flow (the developer pushes).
- Changing the catalog's own kb or its consumers.
- Rewriting the other `judo-catalog-expand` workflows (gap analysis, apply-findings). They only get the path cleanup and point at the new tool.

## Decisions

### D1 One tool, `judo-ng`, under `skills/judo-catalog-maintain/scripts/`
A Python CLI with these subcommands:

| Subcommand | Does |
|---|---|
| `sync` | Docs-only sparse clones of every subrepo, then index |
| `search`, `get` | kb CLI against the judo-ng index, plan hits marked |
| `resolve <version>` | Version string to `repo@sha` |
| `fetch <repo> <rev> <path-or-symbol>...` | Targeted code fetch |
| `status` | SHAs and freshness |

It uses only Python and git, like the other maintain scripts. Alternative considered: separate scripts per subcommand. Rejected because they share the cache layout and repo state.

### D2 Cache layout
`$JUDO_NG_CACHE`, default `target/judo-ng/` (ignored):

| Path | Holds |
|---|---|
| `super/` | The superproject: blobless, no checkout, used to read `.gitmodules` |
| `repos/<group>__<name>/` | Docs-only sparse clone of each subrepo |
| `code/<repo>@<sha>/<path>` | Fetched code files |
| `kb.json`, `kb.db` | The separate judo-ng index |
| `state.json` | Per repo: URL, branch, SHA, sync time |
| `plans.txt` | Docs detected as plans |

Alternative considered: `~/.cache`, shared across clones. Rejected because the CI and worktree story is simpler inside the repo, and `JUDO_NG_CACHE` can still point elsewhere.

### D3 Never pull whole
- **Subrepo clone:** `git clone --filter=blob:none --no-checkout --depth 1 --branch <tracked>`, then a no-cone sparse checkout of `*.md` and `*.adoc` and `git checkout`. Only doc blobs are downloaded.
- **Refresh:** `git fetch --depth 1 --filter=blob:none` plus `reset`, skipped when `ls-remote` shows an unchanged head.
- **Superproject:** a blobless, no-checkout clone; `.gitmodules` is read with `git show`.
- **Concurrency:** 8 parallel workers.
- **Alternative rejected:** kb's own `git` source per subrepo. It would need 102 config entries, gives no control over sparse patterns, and the code fetch needs the same clones anyway.

### D4 Plans are not evidence
- **At index time:** `openspec/changes/**` and `**/archive/**` are excluded from the index.
- **At sync time:** a doc whose headings include `As-Is`, `To-Be`, `Gap`, `Proposal`, `Implementation Plan` or `Migration Plan` is listed in `plans.txt`.
- **At search time:** `search` prefixes those hits with `[plan]`. The validator prompt treats `[plan]` hits as pointers only.
- **Alternative rejected:** excluding plans from the index. They are still good pointers to file names.

### D5 Targeted code fetch
- **Fetching the revision:** `fetch` runs `git fetch --depth 1 --filter=blob:none origin <rev>` in that repo's docs clone. Trees arrive; blobs don't.
- **Finding the file:** paths come from a symbol, matched against file names in `git ls-tree -r --name-only`, or an explicit path. A per-file `X.java.AGENTS.md` hit maps to `X.java`.
- **Reading it:** each file is read with `git show <rev>:<path>`, which fetches that one blob, and written to `code/`. The tool prints the matching lines with numbers.
- **What it never does:** check out code or run `git grep` over the repo, since grep would pull every blob.

### D6 Version resolver
- **Tag search:** take the 7–8 hex SHA suffix from a version such as `1.1.0.20261128_044353_603b8be0_develop`. Search `ls-remote --tags` of every subrepo, starting with the repos whose names share tokens with the artifact.
- **POM fallback:** if no tag matches, read the published POM's `<scm>` from `$JUDO_MAVEN_REPO`, then Maven Central.
- **No match:** the claim stays *verify*. The tool never falls back to the branch head.

### D7 kb CLI resolution
Same order as `check-all`: `$KB_CLI`, the global npm kb packages, then the pi agent npm folder.

### D8 Flow `judo:branch-merge`
Located at `.pi/flows/flows/judo/branch-merge/`.

```
prepare (code-decision) --nothing--> report
   | go
sync (code)              judo-ng sync (incremental), SHAs -> run dir
review (code)            branch-review --no-gates, claims.jsonl, two claim batches,
                         candidate worktree on merge/<id> from develop with the branch's catalog files
validate-a, validate-b (agent @review, parallel)   docs-first then code; verdicts-*.jsonl
generic (agent @review, parallel)                  generic.jsonl: flags + keep/strip/hold
collect (code-decision)  every claim has a well-formed verdict? --redo--> validate-a (max 2)
rewrite (agent @coding)  edit the candidate worktree only
gates (code-decision)    check-all + path lint in the worktree; commit on merge/<id>
                         --fix--> rewrite (max 3) | --fail--> report | --pass--> approve
approve (fork)           Merge into develop | Keep candidate only
merge (code)             git merge --no-ff merge/<id>, body = not-merged list (local develop only)
report (code)            REPORT.md: SHAs, fetched paths, verdicts, not merged; summary
```

The run directory is `target/branch-merge/<id>/`. Agents never write the run files themselves:
- **Agent outputs:** validators and the generic checker return `verdicts_jsonl` / `flags_jsonl`, and the rewriter returns `not_merged_md` / `evidence_md`, all as step outputs.
- **Storing:** `collect` and `gates` write those outputs to the run directory.
- **Checking:** `gates` checks mechanically that each flagged excerpt is gone and that the `*verify*` markers were added.
- **Why:** the first live run showed agents reporting files they never wrote.
- **Handler paths:** an explicit `target:` resolves against the session working directory, so it is repo-relative. Agents get the run-dir paths as inputs and `read`/`bash`/`write` access limited to the run dir and the candidate worktree.

Alternative considered: keeping it a skill. Rejected because mechanics belong in deterministic steps, and the fork gives explicit approval.

### D9 Claim extraction
- **Agent-docs:** for each changed `catalog/agent-docs/**/*.md` that is not an `.agent.md` companion, the added lines are grouped by their nearest heading, giving one claim per heading block. Companion `.agent.md` files are regenerated from the corrected text, not judged.
- **Entries:** a new or changed entry file is one unit for the generic check, and its platform statements are claims.

### D10 Path lint in `check-all`
Gate `no-home-paths`: `/Users/<name>`, `/home/<name>` and `~/Projects` are not allowed in tracked files under `skills/`, `.pi/skills/` and `.pi/flows/`.

### D11 Repository rule
AGENTS.md says the developer may push the working `feature/*` branch and merge it through a PR into `develop`. `master`, tags and `project/*` stay protected. The local `pre-push` hook allows `feature/*` only; it is not tracked and is documented in AGENTS.md.

## Risks / Trade-offs

- **[Rate limits or SSH access for 102 `ls-remote`/clone calls]** → Concurrency of 8, unchanged repos skipped, and `--only <repo>` for targeted refresh. HTTPS URLs are used when `JUDO_NG_HTTPS=1`.
- **[Docs index stale between syncs]** → The flow always runs `sync`. It is incremental and costs about 1 s per unchanged repo through `ls-remote`.
- **[Plan detection misses a plan]** → Validators still need a behaviour doc, and the `[plan]` tag is advisory. The spec forbids plans as evidence, and the validator prompt repeats the rule.
- **[Rewrite agent over-edits]** → It edits only the candidate worktree. `content-guard` and `check-all` gate the result, and the fork asks before `develop` changes.
- **[Resolver cannot map a build]** → The claim stays *verify* and is never silently taken from the branch head.

## Migration Plan

1. Land the tool, lint, docs and flow on `feature/JNG-6380_cli_guidance`. Push, open a PR and merge to `develop` after CI passes.
2. On `develop`, run `/judo:branch-merge` for `project/rackinspect`.
3. The old `target/judo-ng-read/` stays as a local leftover. Nothing reads it after the prompt cleanup.

Rollback: revert the merge commit. The cache under `target/` can be deleted at any time.
