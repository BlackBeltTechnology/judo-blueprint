import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { abs, ensureDir, join, RUN_ROOT } from "./lib";
import { buildRunReport } from "./report-lib";

interface Input { reason: string; queue_path: string }
interface Output { report_path: string; outcome: string }

const TOKEN = /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/;

/** Files under the run root that look like they hold a GitHub token (must be none). */
function tokenLeaks(d: string, out: string[] = []): string[] {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    const s = statSync(p);
    if (s.isDirectory()) tokenLeaks(p, out);
    else if (s.size < 20_000_000 && TOKEN.test(readFileSync(p, "utf8"))) out.push(p);
  }
  return out;
}

/** Always runs last: RUN.md plus the one-line outcome the automation shows (nothing | no-auth | precondition | reviewed N). */
export default async function (input: Input, ctx: CodeNodeContext): Promise<Output> {
  const root = abs(ctx.cwd, RUN_ROOT);
  ensureDir(root);
  const { text, outcome } = buildRunReport(ctx.cwd, String(input.reason ?? ""));
  writeFileSync(join(root, "RUN.md"), text + "\n");
  const leaks = tokenLeaks(root);
  if (leaks.length) throw new Error(`token-like strings found in run files: ${leaks.join(", ")}`);
  ctx.setSummary(outcome);
  return { report_path: `${RUN_ROOT}/RUN.md`, outcome };
}
