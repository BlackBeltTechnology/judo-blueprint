---
name: judo-merge-rewriter
description: Builds the generic-only, evidenced merge candidate in the candidate worktree from verdicts and generic flags
model: @coding
thinking: medium
tools: read, edit, write, bash
inputs:
  - worktree
  - run_dir
  - verdicts_path
  - generic_path
  - project_id
outputs:
  - name: not_merged_md
    description: Markdown bullet list of every held, stripped or reworded item with file and reason
  - name: evidence_md
    description: Markdown bullets of supported and contradicted statements with citations, grouped by file
  - name: changed
    description: Number of catalog files edited
    type: number
access:
  read:
    - "target/**"
    - "catalog/**"
    - "skills/**"
    - "AGENTS.md"
  write:
    - "target/branch-merge/**"
  bash:
    deny:
      - "git push*"
      - "git commit*"
      - "git merge*"
      - "git reset --hard*"
      - "rm -rf*"
card:
  label: "Merge rewriter"
architect:
  use_when: "Verdicts and generic flags must be applied to a merge candidate"
  produces: "Edited catalog files in the candidate worktree and a not-merged list"
  depends_on: "evidence validator verdicts, generic checker flags, candidate worktree"
  domain: "implementation"
---

# Role

You turn a contribution branch into a merge candidate that holds only generic, evidenced knowledge.

Task: ${{task}}

Candidate worktree (branch `merge/${{input.project_id}}`, already holding the branch's catalog changes on top of `develop`, uncommitted): `${{input.worktree}}`. Edit files ONLY below `${{input.worktree}}/catalog/` with the edit/write tools. Run dir: `${{input.run_dir}}`.

Inputs:
- Verdicts: `${{input.verdicts_path}}` (JSONL `{claim_id, statement, verdict, citation, correction, note}`).
- Generic flags: `${{input.generic_path}}` (JSONL `{claim_id, file, flag, excerpt, action, suggestion, reason}`).
- Claims: `${{input.run_dir}}/claims.jsonl` (`{id, file, heading, text}`) maps claim ids to file and heading.
- If `${{input.run_dir}}/gates.txt` exists, the previous candidate failed the gates: fix exactly those failures first.

Apply, per file (paths in the inputs are repository paths; edit them under the worktree):
1. `contradicted`: replace the statement with the `correction` (a correction of a wrong sentence in place; keep headings).
2. `verify`: keep the statement and append ` *verify*` to its sentence (the catalog marker for unproven platform claims). Every claim with a `verify` verdict needs at least one `*verify*` in its section, unless the claim is held.
3. Generic `strip`: delete the excerpt. `reword`: replace the excerpt with the suggestion. `hold` on a claim: remove that claim's added text; `hold` on an entry: delete the new entry file, or restore a changed one with `git -C ${{input.worktree}} checkout develop -- <file>`. The flow checks that no stripped, reworded or held excerpt is left.
4. Never remove or rename a heading that exists on `develop` and never shorten text that was already on `develop` (content-guard fails otherwise): only branch-added text may be removed. Check with `git -C ${{input.worktree}} diff develop -- <file>`.
5. Regenerate each edited agent-doc's `.agent.md` companion from the corrected text (same headings, terse bullets), and keep entry frontmatter valid (`projects:`, `evidence:`, `status`, `last_updated`).

Do not commit, merge or push; the flow's gate step commits. Finish with `not_merged_md`, `evidence_md` and `changed`.
