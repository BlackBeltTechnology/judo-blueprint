import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { rmSync, writeFileSync } from "node:fs";
import { abs, git, join, run } from "./lib";

type Branch = "pass" | "fix" | "fail";
interface Input { worktree: string; run_dir: string; project_id: string; iteration: string }
interface Output { gate_report: string; candidate_sha: string }

const MAX_ROUNDS = 3;

/** Regenerate indexes, run check-all in the candidate worktree, commit the candidate on pass. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<{ branch: Branch } & Output> {
  const dir = abs(ctx.cwd, input.run_dir);
  const wt = abs(ctx.cwd, input.worktree);
  const gatesTxt = join(dir, "gates.txt");
  const dox = await run(join(wt, "skills/judo-blueprint-author/scripts/dox-agents"), [], wt, ctx.signal);
  const check = await run(join(wt, "skills/judo-catalog-maintain/scripts/check-all"), [], wt, ctx.signal);
  const report = `## dox-agents (exit ${dox.code})\n${(dox.out + dox.err).slice(-2000)}\n## check-all (exit ${check.code})\n${check.out}${check.err}`;
  writeFileSync(join(dir, "gates-last.txt"), report);
  if (check.ok && dox.ok) {
    rmSync(gatesTxt, { force: true });
    await git(["add", "-A", "catalog", ".pi/skills/judo-catalog-maintain/references/PROJECTS.md"], wt);
    const c = await git(["commit", "-q", "--allow-empty", "-m", `candidate(${input.project_id}): generic-only merge candidate`], wt);
    if (!c.ok) throw new Error(`candidate commit failed: ${c.err}`);
    const sha = (await git(["rev-parse", "HEAD"], wt)).out.trim();
    ctx.setSummary(`gates pass; candidate merge/${input.project_id} at ${sha.slice(0, 7)}`);
    return { branch: "pass", gate_report: `${input.run_dir}/gates-last.txt`, candidate_sha: sha };
  }
  writeFileSync(gatesTxt, report);
  const round = Number(input.iteration) || 0;
  const failed = check.out.split("\n").filter((l) => l.startsWith("FAIL")).join("; ") || `dox-agents exit ${dox.code}`;
  ctx.setSummary(`gates failed (round ${round + 1}/${MAX_ROUNDS}): ${failed}`);
  return { branch: round + 1 >= MAX_ROUNDS ? "fail" : "fix", gate_report: `${input.run_dir}/gates.txt`, candidate_sha: "" };
}
