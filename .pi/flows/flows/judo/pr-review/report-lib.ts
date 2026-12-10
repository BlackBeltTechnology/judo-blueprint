// Report building shared by the feedback and report code nodes (no default export: named imports stay intact).
import { existsSync, readdirSync, statSync } from "node:fs";
import { relative } from "node:path";
import { abs, cacheDir, join, readJsonl, readText, RUN_ROOT } from "./lib";

const json = (p: string, dflt: any = {}) => (existsSync(p) ? JSON.parse(readText(p)) : dflt);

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

/** target/pr-review/<n>/REPORT.md: selection reason, verdicts, flags, gates, CI and the posted review. */
export function buildPrReport(cwd: string, runDir: string, posted: { url: string; outcome: string; unverifiable: any[] }): string {
  const dir = abs(cwd, runDir);
  const pr = json(join(dir, "pr.json"));
  const scope = json(join(dir, "scope.json"));
  const gates = json(join(dir, "gates.json"), { ok: false, failures: ["gates did not run"], ci: { state: "none", failed: [] } });
  const claims = readJsonl(join(dir, "claims.jsonl"));
  const verdicts = readJsonl(join(dir, "verdicts.jsonl"));
  const flags = readJsonl(join(dir, "generic.jsonl"));
  const L = [
    `# PR review report: #${pr.pr} (${pr.branch ?? "-"})`, "",
    `- Outcome: ${posted.outcome}`, `- Review: ${posted.url || "-"}`,
    `- Selected because: ${pr.reason ?? "-"}`, `- Head: ${String(scope.sha ?? pr.head ?? "").slice(0, 7)}, project: ${scope.project_id ?? "-"}`,
    `- Gates: ${gates.ok ? "pass" : "fail"}; CI: ${gates.ci?.state}`, "",
  ];
  const state = json(join(abs(cwd, RUN_ROOT), "judo-ng-state.json"), null);
  if (state) {
    const repos = Object.entries<any>(state.repos ?? {});
    const bad = repos.filter(([, v]) => v.error);
    L.push("## judo-ng used (docs only, every subrepo)", "", `${repos.length - bad.length} repos synced (${state.synced}).`, ...bad.map(([k, v]) => `- not available: ${k}: ${v.error}`), "");
  }
  const since = pr.started ? Date.parse(pr.started) : Date.now();
  const fetched = walk(join(cacheDir(cwd), "code"), since).map((p) => relative(join(cacheDir(cwd), "code"), p));
  L.push("## Code fetched (single files)", "", ...(fetched.length ? fetched.map((f) => `- ${f}`) : ["- none"]), "");
  if (claims.length) {
    L.push("## Verdicts per claim", "", "| Claim | File | Heading | Supported | Contradicted | Verify |", "|---|---|---|---|---|---|");
    for (const c of claims) {
      const vs = verdicts.filter((v) => v.claim_id === c.id);
      const n = (k: string) => vs.filter((v) => v.verdict === k).length;
      L.push(`| ${c.id} | ${c.file.replace(/^catalog\//, "")} | ${(c.heading || "(entry)").replace(/\|/g, "\\|").slice(0, 60)} | ${n("supported")} | ${n("contradicted")} | ${n("verify")} |`);
    }
    L.push("");
  }
  if (flags.length) L.push("## Generic check", "", ...flags.map((f) => `- ${f.action} ${f.flag} ${f.file ?? ""}: ${String(f.excerpt ?? f.reason ?? "").slice(0, 160)}`), "");
  if (posted.unverifiable.length) L.push("## Flags not posted (excerpt not found in the PR file)", "", ...posted.unverifiable.map((f) => `- ${f.flag} ${f.file}: "${String(f.excerpt).slice(0, 160)}"`), "");
  if (scope.outOfScope?.length) L.push("## Out of scope", "", ...scope.outOfScope.map((p: string) => `- ${p}`), "");
  if (gates.failures?.length) L.push("## Gate failures", "", ...gates.failures.map((f: string) => `- ${f}`), "");
  return L.join("\n");
}

/** target/pr-review/RUN.md and the one-line outcome: nothing | no-auth | precondition | reviewed N. */
export function buildRunReport(cwd: string, reason: string): { text: string; outcome: string } {
  const run = json(join(abs(cwd, RUN_ROOT), "RUN.json"));
  const results: any[] = run.results ?? [];
  const r = reason.trim();
  const outcome = results.length
    ? `reviewed ${results.length}: ${results.map((x) => `#${x.pr} ${x.outcome}`).join(", ")}${r && !r.startsWith("nothing") ? ` (stopped: ${r})` : ""}`
    : r.startsWith("nothing") ? "nothing" : r.split(":")[0] || "ended before any review";
  const L = [`# PR review run ${run.run_id ?? ""}`, "", `- Outcome: ${outcome}`, `- Login: ${run.login ?? "-"}${run.dry_run ? " (dry run)" : ""}`];
  if (r) L.push(`- Reason: ${r}`);
  L.push("", "## Selection", "", ...((run.selection ?? []).map((s: any) => `- #${s.pr}: ${s.take ? "review" : "skip"} (${s.reason})`)), "");
  if (results.length) L.push("## Results", "", ...results.map((x) => `- #${x.pr}: ${x.outcome} ${x.url ?? ""} (report: ${x.report})`), "");
  return { text: L.join("\n"), outcome };
}
