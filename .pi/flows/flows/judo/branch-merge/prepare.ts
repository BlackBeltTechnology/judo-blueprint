import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { writeFileSync } from "node:fs";
import { abs, ensureDir, git, join } from "./lib";

type Branch = "go" | "nothing";
interface Input { branch: string }
interface Output { project_id: string; run_dir: string; ref: string; reason: string }

/** Refuse a dirty tree, a checkout other than develop, an unknown branch or a branch with nothing ahead. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<{ branch: Branch } & Output> {
  const raw = String(input.branch ?? "").trim().split(/\s+/)[0] ?? "";
  const name = raw.replace(/^origin\//, "");
  const branch = name.startsWith("project/") ? name : `project/${name}`;
  const project_id = branch.replace(/^project\//, "");
  const run_dir = `target/branch-merge/${project_id}`;
  const stop = (reason: string) => {
    ctx.setSummary(`nothing to judge: ${reason}`);
    return { branch: "nothing" as Branch, project_id, run_dir, ref: "", reason };
  };
  if (!project_id) return stop("no branch given");
  await git(["fetch", "-q", "origin"], ctx.cwd, ctx.signal);
  const cur = (await git(["rev-parse", "--abbrev-ref", "HEAD"], ctx.cwd)).out.trim();
  if (cur !== "develop") return stop(`run from develop (current: ${cur})`);
  if ((await git(["status", "--porcelain", "--untracked-files=no"], ctx.cwd)).out.trim()) return stop("working tree has uncommitted changes");
  let ref = "";
  for (const r of [branch, `origin/${branch}`]) {
    if ((await git(["rev-parse", "--verify", "-q", r], ctx.cwd)).ok) { ref = r; break; }
  }
  if (!ref) return stop(`unknown branch ${branch}`);
  const ahead = Number((await git(["rev-list", "--count", `develop..${ref}`], ctx.cwd)).out.trim() || "0");
  if (!ahead) return stop(`${ref} has no commits ahead of develop`);
  const dir = abs(ctx.cwd, run_dir);
  ensureDir(dir);
  const base = (await git(["rev-parse", "develop"], ctx.cwd)).out.trim();
  writeFileSync(join(dir, "run.json"), JSON.stringify({ branch, ref, project_id, base, ahead, started: new Date().toISOString() }, null, 1));
  ctx.setSummary(`${ref}: ${ahead} commits ahead of develop`);
  return { branch: "go", project_id, run_dir, ref, reason: "" };
}
