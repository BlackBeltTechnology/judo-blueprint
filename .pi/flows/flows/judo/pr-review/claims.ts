import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { readFileSync, writeFileSync } from "node:fs";
import { abs, BASE, git, inScope, join, run, SCRIPTS } from "./lib";
import { addedLines, projectId } from "./pr-lib";

interface Input { pr: string; head: string; run_dir: string }
interface Output { ref: string; project_id: string; claims_path: string; generic_claims_path: string; batch_a: string; batch_b: string; claim_count: string }

/** Fetch the PR head as refs/judo-pr/<n> (works for forks; nothing is checked out), extract claims, diff and scope. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<Output> {
  const dir = abs(ctx.cwd, input.run_dir);
  const ref = `refs/judo-pr/${input.pr}`;
  // After `accept` pushed a commit, GitHub's pull/<n>/head can lag a few seconds behind: fetch until it matches.
  let sha = "";
  for (let i = 0; i < 10; i++) {
    const f = await git(["fetch", "-q", "-f", "origin", `pull/${input.pr}/head:${ref}`], ctx.cwd, ctx.signal);
    if (!f.ok) throw new Error(`fetch of PR #${input.pr} failed: ${f.err.slice(-300)}`);
    sha = (await git(["rev-parse", ref], ctx.cwd)).out.trim();
    if (sha === input.head) break;
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (sha !== input.head) ctx.logger(`head moved since selection: ${input.head.slice(0, 7)} -> ${sha.slice(0, 7)}; reviewing ${sha.slice(0, 7)}`);
  const mb = (await git(["merge-base", BASE, ref], ctx.cwd)).out.trim();
  if (!mb) throw new Error(`no merge base between ${BASE} and PR #${input.pr}`);

  const c = await run(join(ctx.cwd, SCRIPTS, "branch-claims"), [ref, "--base", BASE, "--out", dir], ctx.cwd, ctx.signal);
  if (!c.ok) throw new Error(`branch-claims failed: ${(c.out + c.err).slice(-400)}`);
  const diff = await git(["diff", "-U0", "--no-color", mb, ref, "--", "catalog"], ctx.cwd);
  writeFileSync(join(dir, "diff.txt"), diff.out);
  const changed = (await git(["diff", "--name-status", "--no-renames", mb, ref], ctx.cwd)).out.split("\n").filter(Boolean)
    .map((l) => { const [status, path] = l.split("\t"); return { status, path }; });
  const outOfScope = changed.filter((x) => !inScope(x.path)).map((x) => x.path);
  const branch = JSON.parse(readFileSync(join(dir, "pr.json"), "utf8")).branch ?? "";
  const subjects = (await git(["log", "--format=%s", `${mb}..${ref}`], ctx.cwd)).out.split("\n");
  const project_id = projectId(branch, subjects);
  writeFileSync(join(dir, "scope.json"), JSON.stringify({ ref, sha, mergeBase: mb, project_id, changed, outOfScope }, null, 1));

  // branch-claims skips .agent.md companions (they restate their source doc, so evidence is judged once), but in a PR
  // the contributor writes them: the generic check also gets their added lines.
  const added = addedLines(diff.out);
  const claimsText = readFileSync(join(dir, "claims.jsonl"), "utf8");
  const companions: string[] = [];
  for (const c of changed) {
    if (c.status === "D" || !/^catalog\/.*\.agent\.md$/.test(c.path)) continue;
    const lines = (await git(["show", `${ref}:${c.path}`], ctx.cwd)).out.split("\n");
    const text = [...(added.get(c.path) ?? [])].sort((a, b) => a - b).map((n) => lines[n - 1]).join("\n");
    if (text.trim()) companions.push(JSON.stringify({ id: `companion-${companions.length + 1}`, kind: "companion", file: c.path, heading: "", text }));
  }
  writeFileSync(join(dir, "generic-claims.jsonl"), claimsText + companions.map((l) => l + "\n").join(""));

  const n = claimsText.split("\n").filter(Boolean).length;
  ctx.setSummary(`PR #${input.pr} (${project_id}): ${n} claims + ${companions.length} companions, ${changed.length} files, ${outOfScope.length} out of scope`);
  return {
    ref, project_id,
    claims_path: `${input.run_dir}/claims.jsonl`,
    generic_claims_path: `${input.run_dir}/generic-claims.jsonl`,
    batch_a: `${input.run_dir}/batch-a.jsonl`,
    batch_b: `${input.run_dir}/batch-b.jsonl`,
    claim_count: String(n),
  };
}
