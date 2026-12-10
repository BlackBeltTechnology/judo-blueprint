import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { writeFileSync } from "node:fs";
import { abs, gh, ghJson, git, join } from "./lib";
import { acceptedThreads, applyEdits, lineKey, parseAccepted, parseMarker, parseSuggestion, sanitize, type AThread } from "./pr-lib";

interface Input { pr: string; head: string; run_dir: string; login: string; repo: string; dry_run: string; run_id: string }
interface Output { head: string; applied: string; accepted: string }

export const TRAILER = "Judo-PR-Review: accepted";

const QUERY = `query($owner:String!,$name:String!,$n:Int!){repository(owner:$owner,name:$name){pullRequest(number:$n){
 headRefName headRepository{nameWithOwner}
 reviews(last:50){nodes{id author{login} body submittedAt}}
 reviewThreads(first:100){nodes{isResolved path originalLine comments(first:50){nodes{author{login} body pullRequestReview{id}}}}}}}}`;

/** Threads of our reviews on the reviewed head that were resolved without a reply are accepted: their suggestions are committed to the
 *  PR branch (one commit, fast-forward only, via the Git Data API) and every accepted line is recorded in accepted.json.
 *  Any commit after our last review that is not the flow's own cancels acceptance. Never runs PR code. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<Output> {
  const dir = abs(ctx.cwd, input.run_dir);
  const [owner, name] = input.repo.split("/");
  const d = await ghJson(["api", "graphql", "-f", `query=${QUERY}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `n=${input.pr}`], ctx.cwd, ctx.signal);
  const p = d?.data?.repository?.pullRequest;
  if (!p) throw new Error(`graphql: no data for PR #${input.pr}: ${JSON.stringify(d?.errors ?? d).slice(0, 300)}`);
  const ours = p.reviews.nodes.filter((r: any) => r.author?.login === input.login && parseMarker(r.body))
    .sort((a: any, b: any) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt));
  const prior = [...new Set(ours.flatMap((r: any) => parseAccepted(r.body)))] as string[];
  const result = { keys: prior, applied: 0, asIs: 0, commit: undefined as string | undefined, reason: "" };
  const done = (head: string, reason: string): Output => {
    result.reason = reason;
    writeFileSync(join(dir, "accepted.json"), JSON.stringify(result, null, 1));
    ctx.setSummary(`#${input.pr}: ${reason}`);
    return { head, applied: String(result.applied), accepted: String(result.applied + result.asIs) };
  };

  const ref = `refs/judo-pr/${input.pr}`;
  const f = await git(["fetch", "-q", "-f", "origin", `pull/${input.pr}/head:${ref}`], ctx.cwd, ctx.signal);
  if (!f.ok) throw new Error(`fetch of PR #${input.pr} failed: ${f.err.slice(-300)}`);
  const head = (await git(["rev-parse", ref], ctx.cwd)).out.trim();
  const last = ours[0];
  if (!last) return done(head, "never reviewed: nothing to accept");
  const marker = parseMarker(last.body)!;

  // Every commit after our last review must be the flow's own; otherwise resolutions do not count.
  if (!(await git(["merge-base", "--is-ancestor", marker, ref], ctx.cwd)).ok) return done(head, "reviewed head is gone (force push): nothing accepted");
  const log = (await git(["log", "--format=%B%x1e", `${marker}..${ref}`], ctx.cwd)).out.split("\x1e").map((s) => s.trim()).filter(Boolean);
  if (log.some((msg) => !msg.includes(TRAILER))) return done(head, "new commits by others: nothing accepted");

  const threads: AThread[] = p.reviewThreads.nodes.map((t: any) => ({
    isResolved: t.isResolved, reviewId: t.comments.nodes[0]?.pullRequestReview?.id ?? null, path: t.path, line: t.originalLine,
    comments: t.comments.nodes.map((c: any) => ({ author: c.author?.login ?? "", body: c.body ?? "" })),
  }));
  // Every review of ours on the reviewed head counts (a re-review on the same head opens new threads for the same lines).
  const sameHead = ours.filter((r: any) => parseMarker(r.body) === marker).map((r: any) => r.id as string);
  const seen = new Set<string>();
  const accepted = sameHead.flatMap((id: string) => acceptedThreads(threads, id, input.login))
    .filter((t) => t.line && !seen.has(`${t.path}:${t.line}`) && seen.add(`${t.path}:${t.line}`));
  if (!accepted.length) return done(head, "no thread resolved without a reply");

  const texts = new Map<string, string>();
  const textOf = async (path: string) => {
    if (!texts.has(path)) texts.set(path, (await git(["show", `${marker}:${path}`], ctx.cwd)).out);
    return texts.get(path)!;
  };
  const edits = new Map<string, { line: number; replacement: string; key: string }[]>();
  const asIs: string[] = [];
  for (const t of accepted) {
    const key = lineKey(t.path, (await textOf(t.path)).split("\n")[t.line! - 1] ?? "");
    const s = parseSuggestion(t.comments[0].body);
    // An evidence verdict is never accepted as it is: the claim needs a citation or *verify* (the re-review suggests it).
    if (s === null && /\*\*(no evidence found|contradicted by judo-ng)\*\*/.test(t.comments[0].body)) continue;
    if (s === null) asIs.push(key);
    else edits.set(t.path, [...(edits.get(t.path) ?? []), { line: t.line!, replacement: s, key }]);
  }
  result.asIs = asIs.length;
  result.keys = [...new Set([...prior, ...asIs])];
  const nEdits = [...edits.values()].reduce((n, e) => n + e.length, 0);
  if (!nEdits) return done(head, `${asIs.length} line(s) accepted as they are`);
  if (head !== marker) return done(head, `suggestions already handled after ${marker.slice(0, 7)}; ${asIs.length} accepted as they are`);

  // Apply the suggestions to the reviewed files (bottom-up per file).
  const tree: any[] = [];
  const appliedKeys: string[] = [];
  for (const [path, es] of edits) {
    const r = applyEdits(await textOf(path), es);
    if (r.skipped.length) ctx.logger(`${path}: skipped line(s) ${r.skipped.join(", ")} (edited twice or out of range)`);
    appliedKeys.push(...es.filter((e) => r.applied.includes(e.line) && !r.skipped.includes(e.line)).map((e) => e.key));
    const mode = (await git(["ls-tree", marker, "--", path], ctx.cwd)).out.split(/\s/)[0] || "100644";
    tree.push({ path, mode, type: "blob", content: r.text });
  }
  if (input.dry_run === "true") {
    result.applied = appliedKeys.length;
    result.keys = [...new Set([...result.keys, ...appliedKeys])];
    return done(head, `dry run: would apply ${appliedKeys.length} suggestion(s); ${asIs.length} accepted as they are`);
  }

  const headRepo = p.headRepository?.nameWithOwner ?? input.repo;
  const api = `repos/${headRepo}/git`;
  const post = async (path: string, body: any) => {
    const file = join(dir, `accept-${path.replace(/\W/g, "_")}.json`);
    writeFileSync(file, JSON.stringify(body));
    const r = await gh(["api", "-X", path.startsWith("refs") ? "PATCH" : "POST", `${api}/${path}`, "--input", file], ctx.cwd, ctx.signal);
    return r.ok ? JSON.parse(r.out) : (ctx.logger(`${path}: ${sanitize(r.err || r.out, 300)}`), null);
  };
  const baseTree = (await git(["rev-parse", `${marker}^{tree}`], ctx.cwd)).out.trim();
  const t = await post("trees", { base_tree: baseTree, tree });
  const files = [...edits.keys()].map((x) => `- ${x.replace(/^catalog\//, "")}`).join("\n");
  const msg = `judo-pr-review: apply ${appliedKeys.length} accepted suggestion(s) on #${input.pr}\n\nThreads of review ${input.run_id.slice(0, 40)} resolved without a reply:\n${files}\n\n${TRAILER}`;
  const c = t && await post("commits", { message: msg, tree: t.sha, parents: [marker] });
  const u = c && await post(`refs/heads/${p.headRefName}`, { sha: c.sha, force: false });
  if (!u) return done(head, `applying the suggestions failed (branch moved or no write access); ${asIs.length} accepted as they are`);
  result.applied = appliedKeys.length;
  result.commit = c.sha;
  result.keys = [...new Set([...result.keys, ...appliedKeys])];
  return done(c.sha, `applied ${appliedKeys.length} accepted suggestion(s) in ${c.sha.slice(0, 7)}; ${asIs.length} accepted as they are`);
}
