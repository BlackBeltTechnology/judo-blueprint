# Contribute from your project: open a pull request

The catalog grows from use. Everyone reads the same `develop`, and every addition reaches it as a pull request. The `/judo:pr-review` flow reviews each PR against the [merge criteria](../../judo-catalog-maintain/references/merge-criteria.md) and posts its findings on the PR; you fix them in the PR, and a maintainer merges it once it is clean. No separate consent step: opening the PR is the contribution.

```mermaid
flowchart LR
  D[develop] -->|branch| C[contrib/alpha/topic]
  C -->|pull request| PR[PR into develop]
  PR -->|daily review| R[judo:pr-review: comments, suggestions, label]
  R -->|you commit suggestions, push| PR
  R -->|catalog:review-clean + CI green| M[maintainer merges]
  M --> D
  D -->|kb index| K[every project's kb]
```

## 1. Point your project's kb at develop

From a clone of this repository:

```bash
skills/judo-blueprint/scripts/pin-source develop --project /path/to/your/app
```

This writes a git kb source pinned to `develop` with `subdir: catalog` into `/path/to/your/app/.pi/dashboard/knowledge_base.json`. Remote sources are not re-indexed automatically: after a PR is merged, re-index in your app (`kb index`, or `/reload` in pi). Projects that only consume pin a release tag instead (`pin-source v1.2.0`).

## 2. Create a branch for one topic

```bash
git clone git@github.com:BlackBeltTechnology/judo-blueprint.git   # once
cd judo-blueprint
git fetch origin && git checkout -b contrib/<project-id>/<topic> origin/develop
```

- `<project-id>` is the lowercase repository name of your JUDO project (for example `contrib/park-here/soft-delete-variation`). The review reads it from the branch name (or from the `catalog(<project-id>):` commit prefix).
- One topic per branch and PR: small PRs are reviewed and merged faster.
- A new project adds its row to `.pi/skills/judo-catalog-maintain/references/PROJECTS.md` in its first PR (URL, kind, branch, weight 0). The maintainer sets the weight on merge.

## 3. Add what is missing

When your agent (or you) hits something the catalog does not answer, add it on your branch:

| You found | Do this |
|---|---|
| A platform fact is missing or wrong | Edit `catalog/agent-docs/...`. Add evidence (see [Cite judo-ng](#cite-judo-ng)): a judo-ng behaviour doc `repo@sha:path#heading`, code `repo@sha:path:line`, or a reproducible check. Unproven: write *verify*. |
| A pattern your project uses that the catalog lacks | New entry with the `judo-blueprint-author` skill (frontmatter, Mermaid structure diagram drawn from your model). |
| An existing entry your project also uses | Add your project to `projects:`, a real path to `evidence:`, the `project:` tag; recompute `status`. This is how entries become `established`. |
| Your method differs from an entry | Do not overwrite the entry's method. Add it under `## Variations`, or as a new entry listed in `alternatives:` of both. Overwrite only when the existing text is wrong, with evidence. |
| An entry is wrong for your case | Fix the claim and add the evidence that shows why; keep the rest. |

Write generically: no project names or client business words in the body (`entry-lint` rejects project names). Your project appears only in `projects:`, `evidence:` and `project:` tags. Only generic knowledge is merged: build times measured on your project, facts that hold only for your project, and practices no other project could apply belong in your project's own docs, which your kb indexes through its own filesystem source.

### Cite judo-ng

You need no judo-ng checkout. The evidence tool fetches judo-ng's docs only (every subrepo, `*.md` and `*.adoc`) and single code files on demand:

```bash
J=skills/judo-catalog-maintain/scripts/judo-ng
$J sync                                          # docs of every subrepo, indexed into target/judo-ng/kb.db
$J search "CheckRdbmsModelCompatibility incremental"   # docs first; each hit prints its citation
$J fetch judo-meta-rdbms develop CheckRdbmsModelCompatibility   # one code file, matching lines numbered
$J resolve 1.0.2.20261124_070921_242c772b_develop           # a build version -> repo and tag
```

- A behaviour doc (a per-file `AGENTS.md`, an `openspec/specs` file, a reference page) is evidence: cite `repo@sha:path#heading`.
- A hit marked `[plan]`, a change proposal or an archive is not evidence; follow it to the code and cite `repo@sha:path:line`.
- Cite the version your claim is about (`resolve`), not the latest branch head, when the behaviour changed between versions.

## 4. Check, commit, push, open the PR

```bash
skills/judo-catalog-maintain/scripts/check-all              # must pass before you push
git add -A catalog .pi/skills/judo-catalog-maintain/references/PROJECTS.md
git commit -m "catalog(<project-id>): <what and why>"
git push -u origin contrib/<project-id>/<topic>
gh pr create --base develop --title "catalog(<project-id>): <what>" --body "<why; evidence summary>"
```

- Only `catalog/` and your `PROJECTS.md` row. Skill, script, flow or CI changes go in a separate PR; the review lists them as out of scope and never marks a mixed PR ready to merge.
- Never push to `develop`, `master` or tags.

## 5. Answer the review

`/judo:pr-review` runs every day and reviews each open PR whose turn it is. Its review on your PR has:

- **Inline comments** on the lines it flags: `measurement`, `project-name`, `project-only-fact`, `project-only-entry`, `fragile`, `contradicted by judo-ng` (with the citation) or `no evidence found`. Many carry a GitHub **suggestion**: click *Commit suggestion* to apply it. A `no evidence found` suggestion appends *verify* to the claim; a citation replaces it too.
- **A summary** with flags on lines outside your diff, out-of-scope files, failed gates and CI.
- **A label**: `catalog:needs-changes` or `catalog:review-clean`.

Answer each thread in one of three ways:

| You | Means | The next run |
|---|---|---|
| **Resolve** the thread, no reply, no commit | Accepted | Commits every accepted suggestion to your branch in one commit, then reviews again. An accepted line without a suggestion stays as it is and is not flagged again, except `no evidence found` and `contradicted by judo-ng`: they need a citation or *verify* |
| **Reply** with the actual behaviour (a judo-ng citation) or why the text is generic | You explain | Judges the reply: resolves the thread when it settles the flag, otherwise answers why it is still open. Project names and measurements are never settled by a reply |
| **Push** your own commits | You fixed it yourself | Reviews the new head; resolutions from before the push do not count |

To accept everything at once, resolve every thread and leave the branch alone; to apply some suggestions yourself, use *Add suggestion to batch* and *Commit suggestions* in *Files changed* (one commit). The next run reviews the PR again when you push new commits, when you reply in a thread, when every thread of its last review is resolved or answered, when you re-request a review, or when you comment `/judo-review`. If you disagree with a flag, reply in its thread with your reason; a maintainer reads it.

When the PR is clean and CI is green, the review mentions the maintainer with a summary, and the maintainer merges it on GitHub. Then re-index your app's kb.

Resolve a conflict with another PR by keeping both methods (variation or alternative), not by deleting the other one.
