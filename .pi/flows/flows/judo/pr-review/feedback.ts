import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { abs, gh, git, join, readJsonl, readText, RUN_ROOT } from "./lib";
import { addedLines, buildReview, mergeSummary, sanitize, supersededThreads, type Claim } from "./pr-lib";
import { buildPrReport } from "./report-lib";

type Branch = "more" | "rescan" | "done";
interface Input { pr: string; head: string; ref: string; run_dir: string; queue_path: string; login: string; repo: string; dry_run: string; run_id: string }
interface Output { outcome: string; review_url: string }

const LABELS = {
  clean: { name: "catalog:review-clean", color: "2da44e", description: "judo-pr-review: ready for a maintainer to merge" },
  changes: { name: "catalog:needs-changes", color: "d93f0b", description: "judo-pr-review: see the review comments" },
};

const THREADS = `query($owner:String!,$name:String!,$n:Int!){repository(owner:$owner,name:$name){pullRequest(number:$n){
 reviewThreads(first:100){nodes{id isResolved path originalLine comments(first:2){nodes{id author{login} body isMinimized}}}}}}}`;
const MINIMIZE = "mutation($id:ID!){minimizeComment(input:{subjectId:$id,classifier:OUTDATED}){minimizedComment{isMinimized}}}";
const RESOLVE = "mutation($id:ID!){resolveReviewThread(input:{threadId:$id}){thread{isResolved}}}";

/** The new review replaces our earlier threads nobody touched: hide them as outdated and resolve them (no notification). */
async function supersede(input: Input, ctx: CodeNodeContext): Promise<void> {
  const [owner, name] = input.repo.split("/");
  const r = await gh(["api", "graphql", "-f", `query=${THREADS}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `n=${input.pr}`], ctx.cwd, ctx.signal);
  if (!r.ok) { ctx.logger(`supersede: ${sanitize(r.err, 200)}`); return; }
  const nodes = JSON.parse(r.out)?.data?.repository?.pullRequest?.reviewThreads?.nodes ?? [];
  const threads = nodes.map((t: any) => ({
    id: t.id, isResolved: t.isResolved, reviewId: null, path: t.path, line: t.originalLine,
    commentId: t.comments.nodes[0]?.id, comments: t.comments.nodes.map((c: any) => ({ author: c.author?.login ?? "", body: c.body ?? "", minimized: !!c.isMinimized })),
  }));
  const old = supersededThreads(threads, input.login);
  for (const t of old) {
    await gh(["api", "graphql", "-f", `query=${MINIMIZE}`, "-f", `id=${t.commentId}`], ctx.cwd, ctx.signal);
    await gh(["api", "graphql", "-f", `query=${RESOLVE}`, "-f", `id=${t.id}`], ctx.cwd, ctx.signal);
  }
  if (old.length) ctx.logger(`superseded ${old.length} untouched thread(s) of earlier reviews`);
}

/** The only step that talks to GitHub with review content: one review, one label, and a merge-ready mention when clean. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<{ branch: Branch } & Output> {
  const dir = abs(ctx.cwd, input.run_dir);
  const scope = JSON.parse(readText(join(dir, "scope.json")));
  const gates = JSON.parse(readText(join(dir, "gates.json")));
  const status = new Map<string, string>(scope.changed.map((c: any) => [c.path, c.status]));
  const claims: Claim[] = readJsonl(join(dir, "claims.jsonl")).map((c) => ({ ...c, status: status.get(c.file) }));
  const all = readJsonl(join(dir, "verdicts.jsonl"));
  const unjudged = [...new Set(all.filter((v) => /^not judged/.test(String(v.note ?? ""))).map((v) => String(v.claim_id)))];
  const verdicts = all.filter((v) => !/^not judged/.test(String(v.note ?? "")));
  const files = new Map<string, string>();
  for (const c of scope.changed) {
    if (!String(c.path).startsWith("catalog/") || c.status === "D") continue;
    files.set(c.path, (await git(["show", `${input.ref}:${c.path}`], ctx.cwd)).out);
  }
  const accepted = existsSync(join(dir, "accepted.json")) ? JSON.parse(readText(join(dir, "accepted.json"))) : undefined;
  const review = buildReview({
    head: scope.sha, runId: input.run_id, files, added: addedLines(readText(join(dir, "diff.txt"))),
    claims, verdicts, flags: readJsonl(join(dir, "generic.jsonl")),
    outOfScope: scope.outOfScope, unjudged, ci: gates.ci, gates: { ok: gates.ok, failures: gates.failures },
    accepted, open: accepted?.open,
  });
  const payload = { commit_id: scope.sha, event: "COMMENT", body: review.body, comments: review.comments };
  const reviewPath = join(dir, "review.json");
  writeFileSync(reviewPath, JSON.stringify(payload, null, 1));
  const mention = review.clean ? mergeSummary(input.login, claims, Number(input.pr)) : "";
  if (mention) writeFileSync(join(dir, "merge-ready.md"), mention);
  const outcome = review.clean ? "clean" : "needs-changes";
  let url = "";

  if (input.dry_run === "true") {
    ctx.logger(`dry run: review written to ${input.run_dir}/review.json (${review.comments.length} inline)`);
  } else {
    const api = `repos/${input.repo}`;
    await supersede(input, ctx);
    let r = await gh(["api", "-X", "POST", `${api}/pulls/${input.pr}/reviews`, "--input", reviewPath], ctx.cwd, ctx.signal);
    if (!r.ok && review.comments.length) {
      // A comment GitHub cannot anchor fails the whole review: fold the inline comments into the body and retry once.
      ctx.logger(`review with inline comments rejected (${sanitize(r.err || r.out, 200)}); retrying with comments in the body`);
      const folded = review.comments.map((c) => `- \`${c.path}\` line ${c.line}:\n\n${c.body}`).join("\n\n");
      writeFileSync(reviewPath, JSON.stringify({ ...payload, comments: [], body: `${folded}\n\n${review.body}` }, null, 1));
      r = await gh(["api", "-X", "POST", `${api}/pulls/${input.pr}/reviews`, "--input", reviewPath], ctx.cwd, ctx.signal);
    }
    if (!r.ok) throw new Error(`posting the review on #${input.pr} failed: ${sanitize(r.err || r.out, 300)}`);
    url = JSON.parse(r.out).html_url ?? "";
    const [on, off] = review.clean ? [LABELS.clean, LABELS.changes] : [LABELS.changes, LABELS.clean];
    await gh(["label", "create", on.name, "--color", on.color, "--description", on.description, "--force"], ctx.cwd, ctx.signal);
    await gh(["api", "-X", "POST", `${api}/issues/${input.pr}/labels`, "-f", `labels[]=${on.name}`], ctx.cwd, ctx.signal);
    await gh(["api", "-X", "DELETE", `${api}/issues/${input.pr}/labels/${encodeURIComponent(off.name)}`], ctx.cwd, ctx.signal);
    if (mention) {
      const m = await gh(["pr", "comment", input.pr, "--body-file", join(dir, "merge-ready.md")], ctx.cwd, ctx.signal);
      if (!m.ok) ctx.logger(`merge-ready comment failed: ${sanitize(m.err, 200)}`);
    }
  }

  const report = `${input.run_dir}/REPORT.md`;
  writeFileSync(abs(ctx.cwd, report), buildPrReport(ctx.cwd, input.run_dir, { url, outcome: input.dry_run === "true" ? `${outcome} (dry run, not posted)` : outcome, unverifiable: review.unverifiable }));
  const runPath = abs(ctx.cwd, `${RUN_ROOT}/RUN.json`);
  const run = JSON.parse(readFileSync(runPath, "utf8"));
  run.results = [...(run.results ?? []), { pr: Number(input.pr), outcome: input.dry_run === "true" ? `${outcome} (dry run)` : outcome, url, report, inline: review.comments.length }];
  writeFileSync(runPath, JSON.stringify(run, null, 1));

  const q = JSON.parse(readFileSync(abs(ctx.cwd, input.queue_path), "utf8"));
  ctx.setSummary(`#${input.pr}: ${outcome}, ${review.comments.length} inline${url ? `, ${url}` : ""}`);
  // After the last queued PR: scan again (replies or resolutions may have arrived), except in a dry run (nothing changes).
  const branch: Branch = q.pos < q.items.length ? "more" : input.dry_run === "true" ? "done" : "rescan";
  return { branch, outcome, review_url: url };
}
