import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { copyFileSync, existsSync, writeFileSync } from "node:fs";
import { abs, cacheDir, join, run, SCRIPTS } from "./lib";

interface Input { run_root: string }
interface Output { shas_path: string; synced: string }

/** Docs-only sync of every judo-ng subrepo plus re-index (incremental); never pulls code. Runs once per flow run, before the PR loop. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<Output> {
  const dir = abs(ctx.cwd, input.run_root);
  const r = await run(join(ctx.cwd, SCRIPTS, "judo-ng"), ["sync"], ctx.cwd, ctx.signal);
  writeFileSync(join(dir, "sync.log"), r.out + r.err);
  const state = join(cacheDir(ctx.cwd), "state.json");
  if (!existsSync(state)) throw new Error(`judo-ng sync produced no state: ${r.err.slice(-400)}`);
  copyFileSync(state, join(dir, "judo-ng-state.json"));
  if (!r.ok && !/synced [1-9]/.test(r.out)) throw new Error(`judo-ng sync failed: ${(r.out + r.err).slice(-400)}`);
  const line = r.out.split("\n").find((l) => l.startsWith("synced")) ?? "synced";
  ctx.setSummary(line);
  return { shas_path: `${input.run_root}/judo-ng-state.json`, synced: line };
}
