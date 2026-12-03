import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { abs, git, join, readJsonl, run } from "./lib";
import { buildReport, notMergedFromFlags } from "./report-lib";

type Branch = "pass" | "fix" | "fail";
interface Input { worktree: string; run_dir: string; project_id: string; iteration: string; not_merged_md: string; evidence_md: string }
interface Output { gate_report: string; candidate_sha: string }

const MAX_ROUNDS = 3;
const count = (s: string, sub: string) => s.split(sub).length - 1;

/** Mechanical checks that the rewriter really applied the flags and verify markers (agents are not trusted to report it). */
export async function applied(cwd: string, runDir: string, wt: string): Promise<string[]> {
  const dir = abs(cwd, runDir);
  const flags = readJsonl(join(dir, "generic.jsonl"));
  const verdicts = readJsonl(join(dir, "verdicts.jsonl"));
  const claims = new Map(readJsonl(join(dir, "claims.jsonl")).map((c) => [c.id, c]));
  const held = new Set(flags.filter((f) => f.action === "hold").map((f) => f.claim_id));
  const problems: string[] = [];
  const content = (f: string) => (existsSync(join(wt, f)) ? readFileSync(join(wt, f), "utf8") : null);
  for (const f of flags) {
    if (!["strip", "reword", "hold"].includes(f.action) || !f.excerpt || !f.file) continue;
    const ex = String(f.excerpt).trim();
    if (f.action === "reword" && String(f.suggestion ?? "").includes(ex)) continue;
    const body = content(f.file);
    if (body !== null && ex.length >= 12 && body.includes(ex)) problems.push(`${f.action} not applied in ${f.file}: "${ex.slice(0, 120)}"`);
  }
  const needVerify = new Map<string, number>();
  for (const id of new Set(verdicts.filter((v) => v.verdict === "verify").map((v) => v.claim_id))) {
    const c: any = claims.get(id);
    if (!c || held.has(id) || c.kind !== "doc") continue;
    needVerify.set(c.file, (needVerify.get(c.file) ?? 0) + 1);
  }
  for (const [file, n] of needVerify) {
    const now = content(file);
    if (now === null) continue;
    const before = (await git(["show", `develop:${file}`], wt)).out;
    const added = count(now, "*verify*") - count(before, "*verify*");
    if (added < n) problems.push(`${file}: ${n} claim(s) with verify verdicts but only ${Math.max(added, 0)} new *verify* marker(s)`);
  }
  return problems;
}

/** Store the rewriter's lists, check its work mechanically, regenerate indexes, run check-all, commit the candidate on pass. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<{ branch: Branch } & Output> {
  const dir = abs(ctx.cwd, input.run_dir);
  const wt = abs(ctx.cwd, input.worktree);
  const gatesTxt = join(dir, "gates.txt");
  writeFileSync(join(dir, "not-merged.md"), notMergedFromFlags(dir, input.not_merged_md));
  writeFileSync(join(dir, "evidence.md"), String(input.evidence_md ?? "").trim() + "\n");
  const problems = await applied(ctx.cwd, input.run_dir, wt);
  const dox = await run(join(wt, "skills/judo-blueprint-author/scripts/dox-agents"), [], wt, ctx.signal);
  const check = await run(join(wt, "skills/judo-catalog-maintain/scripts/check-all"), [], wt, ctx.signal);
  const report = [
    `## rewrite applied (${problems.length} problems)`, ...problems.map((p) => `- ${p}`),
    `## dox-agents (exit ${dox.code})`, (dox.out + dox.err).slice(-2000),
    `## check-all (exit ${check.code})`, check.out + check.err,
  ].join("\n");
  writeFileSync(join(dir, "gates-last.txt"), report);
  if (check.ok && dox.ok && !problems.length) {
    rmSync(gatesTxt, { force: true });
    await git(["add", "-A", "catalog", ".pi/skills/judo-catalog-maintain/references/PROJECTS.md"], wt);
    const c = await git(["commit", "-q", "--allow-empty", "-m", `candidate(${input.project_id}): generic-only merge candidate`], wt);
    if (!c.ok) throw new Error(`candidate commit failed: ${c.err}`);
    const sha = (await git(["rev-parse", "HEAD"], wt)).out.trim();
    writeFileSync(join(dir, "REPORT-draft.md"), buildReport(ctx.cwd, input.run_dir, input.project_id, "").text);
    ctx.setSummary(`gates pass; candidate merge/${input.project_id} at ${sha.slice(0, 7)}`);
    return { branch: "pass", gate_report: `${input.run_dir}/gates-last.txt`, candidate_sha: sha };
  }
  writeFileSync(gatesTxt, report);
  const round = Number(input.iteration) || 0;
  const failed = [...problems.slice(0, 3), ...check.out.split("\n").filter((l) => l.startsWith("FAIL"))].join("; ") || `dox-agents exit ${dox.code}`;
  ctx.setSummary(`gates failed (round ${round + 1}/${MAX_ROUNDS}): ${failed}`);
  return { branch: round + 1 >= MAX_ROUNDS ? "fail" : "fix", gate_report: `${input.run_dir}/gates.txt`, candidate_sha: "" };
}
