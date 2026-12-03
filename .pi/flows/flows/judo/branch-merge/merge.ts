import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { writeFileSync } from "node:fs";
import { abs, git, join, readText } from "./lib";

interface Input { project_id: string; run_dir: string }
interface Output { merge_sha: string }

/** Merge the approved candidate into LOCAL develop; never pushes. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<Output> {
  const dir = abs(ctx.cwd, input.run_dir);
  const cur = (await git(["rev-parse", "--abbrev-ref", "HEAD"], ctx.cwd)).out.trim();
  if (cur !== "develop") throw new Error(`merge needs develop checked out (current: ${cur})`);
  if ((await git(["status", "--porcelain", "--untracked-files=no"], ctx.cwd)).out.trim()) throw new Error("develop has uncommitted changes");
  const notMerged = readText(join(dir, "not-merged.md")).trim() || "- nothing held back";
  const evidence = readText(join(dir, "evidence.md")).trim() || "- see REPORT.md";
  const msg = [
    `merge(${input.project_id}): generic knowledge from project/${input.project_id}`,
    "",
    "Judged by /judo:branch-merge (judo-ng docs first, single code files only if needed).",
    `Report: ${input.run_dir}/REPORT.md`,
    "",
    "Not merged (stays in the project branch):",
    notMerged,
    "",
    "Evidence:",
    evidence.length > 12000 ? evidence.slice(0, 12000) + "\n- (truncated, see REPORT.md)" : evidence,
  ].join("\n");
  const msgFile = join(dir, "merge-message.txt");
  writeFileSync(msgFile, msg);
  const m = await git(["merge", "--no-ff", "-q", `merge/${input.project_id}`, "-F", msgFile], ctx.cwd, ctx.signal);
  if (!m.ok) {
    await git(["merge", "--abort"], ctx.cwd);
    throw new Error(`merge failed: ${(m.out + m.err).slice(-500)}`);
  }
  const sha = (await git(["rev-parse", "HEAD"], ctx.cwd)).out.trim();
  writeFileSync(join(dir, "merge.json"), JSON.stringify({ sha, at: new Date().toISOString() }));
  ctx.setSummary(`merged into local develop at ${sha.slice(0, 7)}; push through a PR`);
  return { merge_sha: sha };
}
