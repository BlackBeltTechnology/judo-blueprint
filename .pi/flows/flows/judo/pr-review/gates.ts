import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { abs, BASE, ghJson, git, join, REGISTRY, run } from "./lib";
import { ciState } from "./pr-lib";

interface Input { pr: string; ref: string; run_dir: string }
interface Output { gates_ok: string; ci_state: string }

/** No PR code runs: a temp worktree of origin/develop gets only the PR's data files (catalog/ + project registry),
 *  then develop's own check-all runs there. CI comes from GitHub. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<Output> {
  const dir = abs(ctx.cwd, input.run_dir);
  const wt = join(dir, "gate-wt");
  const failures: string[] = [];
  let log = "";

  const links = (await git(["ls-tree", "-r", input.ref, "--", "catalog", REGISTRY], ctx.cwd)).out
    .split("\n").filter((l) => l.startsWith("120000 ")).map((l) => l.split("\t")[1]);
  if (links.length) failures.push(`symlinks are not allowed in catalog/: ${links.join(", ")}`);
  else {
    if (existsSync(wt)) await git(["worktree", "remove", "--force", wt], ctx.cwd);
    rmSync(wt, { recursive: true, force: true });
    await git(["worktree", "prune"], ctx.cwd);
    const add = await git(["worktree", "add", "-q", "--detach", wt, BASE], ctx.cwd, ctx.signal);
    if (!add.ok) throw new Error(`worktree add failed: ${add.err}`);
    try {
      rmSync(join(wt, "catalog"), { recursive: true, force: true });
      const tar = join(dir, "pr-data.tar");
      const a = await git(["archive", "-o", tar, input.ref, "catalog", REGISTRY], ctx.cwd, ctx.signal);
      if (!a.ok) throw new Error(`git archive failed: ${a.err}`);
      const x = await run("tar", ["-xf", tar, "-C", wt], ctx.cwd, ctx.signal);
      if (!x.ok) throw new Error(`tar failed: ${x.err}`);
      // check-all is develop's (the worktree's skills/ come from origin/develop, never from the PR).
      const check = await run(join(wt, "skills/judo-catalog-maintain/scripts/check-all"), [], wt, ctx.signal);
      log = check.out + check.err;
      failures.push(...check.out.split("\n").filter((l) => l.startsWith("FAIL")).map((l) => l.trim()));
      if (!check.ok && !failures.length) failures.push(`check-all exit ${check.code}`);
    } finally {
      await git(["worktree", "remove", "--force", wt], ctx.cwd);
      await git(["worktree", "prune"], ctx.cwd);
    }
  }

  // Pending CI (e.g. right after `accept` pushed) is waited for, at most 15 minutes.
  const readCi = async () => ciState(await ghJson<any[]>(["pr", "checks", input.pr, "--json", "name,bucket"], ctx.cwd, ctx.signal).catch((e) => {
    ctx.logger(`gh pr checks: ${String(e).slice(0, 200)}`);
    return [];
  }));
  let ci = await readCi();
  // "none" right after a push means the checks are not registered yet: wait for them at most 2 minutes.
  const start = Date.now();
  const waiting = () => ci.state === "pending" || (ci.state === "none" && Date.now() < start + 120_000);
  while (waiting() && Date.now() < start + 15 * 60_000 && !ctx.signal?.aborted) {
    await new Promise((r) => setTimeout(r, 30_000));
    ci = await readCi();
  }
  writeFileSync(join(dir, "gates.json"), JSON.stringify({ ok: !failures.length, failures, ci }, null, 1));
  writeFileSync(join(dir, "gates.log"), log);
  ctx.setSummary(`gates ${failures.length ? `failed (${failures.length})` : "pass"}; CI ${ci.state}`);
  return { gates_ok: String(!failures.length), ci_state: ci.state };
}
