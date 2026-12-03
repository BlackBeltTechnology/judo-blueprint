import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { abs, git, join, run, SCRIPTS } from "./lib";

interface Input { ref: string; project_id: string; run_dir: string }
interface Output { claims_path: string; batch_a: string; batch_b: string; worktree: string; claim_count: string }

const KEEP = (p: string) => p.startsWith("catalog/") || p === ".pi/skills/judo-catalog-maintain/references/PROJECTS.md";

/** Claims from the branch diff, and a candidate worktree: develop + the branch's net catalog changes (squashed, no merge parent). */
export default async function (input: Input, ctx: CodeNodeContext): Promise<Output> {
  const dir = abs(ctx.cwd, input.run_dir);
  const c = await run(join(ctx.cwd, SCRIPTS, "branch-claims"), [input.ref, "--base", "develop", "--out", dir], ctx.cwd, ctx.signal);
  if (!c.ok) throw new Error(`branch-claims failed: ${c.err.slice(-400)}`);

  const wtRel = `${input.run_dir}/wt`;
  const wt = abs(ctx.cwd, wtRel);
  const mb = `merge/${input.project_id}`;
  if (existsSync(wt)) await git(["worktree", "remove", "--force", wt], ctx.cwd);
  if (existsSync(wt)) rmSync(wt, { recursive: true, force: true });
  await git(["worktree", "prune"], ctx.cwd);
  await git(["branch", "-D", mb], ctx.cwd);
  const add = await git(["worktree", "add", "-q", "-b", mb, wt, "develop"], ctx.cwd);
  if (!add.ok) throw new Error(`worktree add failed: ${add.err}`);
  // Squash keeps the project branch out of develop's history, so held content can still merge later.
  const sq = await git(["merge", "--squash", "-q", input.ref], wt, ctx.signal);
  if (!sq.ok) throw new Error(`branch does not apply cleanly on develop: ${(sq.out + sq.err).slice(-600)}`);
  const changed = (await git(["diff", "--cached", "--name-only"], wt)).out.split("\n").filter(Boolean);
  const outOfScope = changed.filter((p) => !KEEP(p));
  for (const p of outOfScope) {
    const onDevelop = (await git(["cat-file", "-e", `develop:${p}`], wt)).ok;
    if (onDevelop) await git(["checkout", "develop", "--", p], wt);
    else await git(["rm", "-q", "--cached", "-f", p], wt).then(() => rmSync(join(wt, p), { force: true }));
  }
  const n = readFileSync(join(dir, "claims.jsonl"), "utf8").split("\n").filter(Boolean).length;
  ctx.setSummary(`${n} claims; candidate ${mb} at ${wtRel}; ${outOfScope.length} out-of-scope files left out`);
  if (outOfScope.length) ctx.logger(`out of scope (reviewed separately): ${outOfScope.join(", ")}`);
  return {
    claims_path: `${input.run_dir}/claims.jsonl`,
    batch_a: `${input.run_dir}/batch-a.jsonl`,
    batch_b: `${input.run_dir}/batch-b.jsonl`,
    worktree: wtRel,
    claim_count: String(n),
  };
}
