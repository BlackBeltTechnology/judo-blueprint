import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { writeFileSync } from "node:fs";
import { abs, ensureDir } from "./lib";
import { buildReport } from "./report-lib";

interface Input { run_dir: string; project_id: string; reason: string }
interface Output { report_path: string; outcome: string }

/** REPORT.md: judo-ng SHAs used, code fetched, verdicts per claim, generic flags, not merged, gates, merge. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<Output> {
  const runDir = input.run_dir || `target/branch-merge/${input.project_id || "unknown"}`;
  ensureDir(abs(ctx.cwd, runDir));
  const { text, outcome } = buildReport(ctx.cwd, runDir, input.project_id, input.reason);
  const reportPath = `${runDir}/REPORT.md`;
  writeFileSync(abs(ctx.cwd, reportPath), text);
  ctx.setSummary(`${outcome}; report ${reportPath}`);
  return { report_path: reportPath, outcome };
}
