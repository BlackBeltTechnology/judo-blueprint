import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { abs, ensureDir, RUN_ROOT } from "./lib";

interface Input { queue_path: string }
interface Output { pr: string; head: string; run_dir: string; reason: string }

/** Pop the next queued PR and give it a clean run directory (collect reads every verdicts-*.jsonl in it). */
export default async function (input: Input, ctx: CodeNodeContext): Promise<Output> {
  const qp = abs(ctx.cwd, input.queue_path);
  const q = JSON.parse(readFileSync(qp, "utf8"));
  const item = q.items[q.pos];
  if (!item) throw new Error("queue is empty");
  q.pos += 1;
  writeFileSync(qp, JSON.stringify(q, null, 1));
  const run_dir = `${RUN_ROOT}/${item.pr}`;
  rmSync(abs(ctx.cwd, run_dir), { recursive: true, force: true });
  ensureDir(abs(ctx.cwd, run_dir));
  writeFileSync(abs(ctx.cwd, `${run_dir}/pr.json`), JSON.stringify({ ...item, started: new Date().toISOString() }, null, 1));
  ctx.setSummary(`PR #${item.pr} (${q.pos}/${q.items.length}): ${item.reason}`);
  return { pr: String(item.pr), head: item.head, run_dir, reason: item.reason };
}
