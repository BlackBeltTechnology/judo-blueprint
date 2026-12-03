import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { existsSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import { abs, cacheDir, ensureDir, join, readJsonl, readText } from "./lib";

interface Input { run_dir: string; project_id: string; reason: string }
interface Output { report_path: string; outcome: string }

function walk(d: string, since: number, out: string[] = []): string[] {
  if (!existsSync(d)) return out;
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, since, out);
    else if (s.mtimeMs >= since) out.push(p);
  }
  return out;
}

/** Build the report text; also used by the gates step for REPORT-draft.md before approval. */
export function buildReport(cwd: string, runDir: string, projectId: string, reason: string): { text: string; outcome: string } {
  const dir = abs(cwd, runDir);
  ensureDir(dir);
  const run = existsSync(join(dir, "run.json")) ? JSON.parse(readText(join(dir, "run.json"))) : {};
  const L: string[] = [`# Branch merge report: ${run.branch ?? `project/${projectId}`}`, ""];
  if (reason) L.push(`**Stopped:** ${reason}`, "");
  const claims = readJsonl(join(dir, "claims.jsonl"));
  const verdicts = readJsonl(join(dir, "verdicts.jsonl"));
  const flags = readJsonl(join(dir, "generic.jsonl"));
  const merge = existsSync(join(dir, "merge.json")) ? JSON.parse(readText(join(dir, "merge.json"))) : null;
  const gatesFail = readText(join(dir, "gates.txt"));
  const outcome = reason ? `stopped: ${reason}`
    : merge ? `merged into local develop at ${String(merge.sha).slice(0, 7)}`
    : gatesFail ? "gates failed; candidate not merged"
    : verdicts.length ? "candidate kept for review (not merged)" : "ended before verdicts";
  L.push(`- Outcome: ${outcome}`, `- Ref: ${run.ref ?? "-"}, develop at ${String(run.base ?? "-").slice(0, 7)}, ${run.ahead ?? "?"} commits ahead`, `- Started: ${run.started ?? "-"}`, "");

  const state = existsSync(join(dir, "judo-ng-state.json")) ? JSON.parse(readText(join(dir, "judo-ng-state.json"))) : null;
  if (state) {
    const repos = Object.entries<any>(state.repos ?? {});
    const bad = repos.filter(([, v]) => v.error);
    L.push("## judo-ng used (docs only, every subrepo)", "", `${repos.length - bad.length} repos synced at their branch heads (${state.synced}); superproject ${String(state.super?.sha ?? "").slice(0, 7)}.`);
    for (const [k, v] of bad) L.push(`- not available: ${k}: ${v.error}`);
    L.push("");
  }
  const since = run.started ? Date.parse(run.started) : Date.now();
  const fetched = walk(join(cacheDir(cwd), "code"), since).map((p) => relative(join(cacheDir(cwd), "code"), p));
  L.push("## Code fetched (single files)", "", ...(fetched.length ? fetched.map((f) => `- ${f}`) : ["- none (docs decided, or no code check ran)"]), "");

  if (claims.length) {
    L.push("## Verdicts per claim", "", "| Claim | File | Heading | Supported | Contradicted | Verify |", "|---|---|---|---|---|---|");
    for (const c of claims) {
      const vs = verdicts.filter((v) => v.claim_id === c.id);
      const n = (k: string) => vs.filter((v) => v.verdict === k).length;
      L.push(`| ${c.id} | ${c.file.replace(/^catalog\//, "")} | ${(c.heading || "(entry)").replace(/\|/g, "\\|").slice(0, 60)} | ${n("supported")} | ${n("contradicted")} | ${n("verify")} |`);
    }
    L.push("");
    const notable = verdicts.filter((v) => v.verdict !== "supported");
    if (notable.length) {
      L.push("### Contradicted and verify", "");
      for (const v of notable) L.push(`- **${v.verdict}** ${v.claim_id}: ${String(v.statement).slice(0, 200)}${v.citation ? ` (${v.citation})` : ""}${v.correction ? ` -> ${v.correction}` : ""}${v.note ? ` [${v.note}]` : ""}`);
      L.push("");
    }
  }
  if (flags.length) {
    L.push("## Generic check", "");
    for (const f of flags) L.push(`- ${f.action} ${f.flag} ${f.file ?? ""}: ${String(f.excerpt ?? f.reason ?? "").slice(0, 160)}`);
    L.push("");
  }
  const nm = readText(join(dir, "not-merged.md")).trim();
  if (nm) L.push("## Not merged", "", nm, "");
  if (gatesFail) L.push("## Gate failures (last round)", "", "```", gatesFail.slice(-3000), "```", "");
  return { text: L.join("\n"), outcome };
}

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
