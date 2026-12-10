import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { writeFileSync } from "node:fs";
import { abs, gh, ghJson, git, join, writeJsonl } from "./lib";
import { acceptedThreads, answeredThreads, applyEdits, lineKey, parseAccepted, parseMarker, parseSuggestion, sanitize, type AThread } from "./pr-lib";

type Branch = "judge" | "go";
interface Input { pr: string; head: string; run_dir: string; login: string; repo: string; dry_run: string; run_id: string }
interface Output { head: string; applied: string; accepted: string; answers_path: string; answers: string }

export const TRAILER = "Judo-PR-Review: accepted";

const QUERY = `query($owner:String!,$name:String!,$n:Int!){repository(owner:$owner,name:$name){pullRequest(number:$n){
 headRefName headRepository{nameWithOwner}
 reviews(last:50){nodes{id author{login} body submittedAt}}
 reviewThreads(first:100){nodes{id isResolved path originalLine originalStartLine
  comments(first:50){nodes{databaseId author{login} body isMinimized originalCommit{oid} pullRequestReview{id}}}}}}}}`;

interface Thread extends AThread { id: string; commentId: number; commit: string; start: number | null }

const EVIDENCE = /\*\*(no evidence found|contradicted by judo-ng)\*\*/;

/** Before the review of one PR:
 *  1. replies: our open threads where someone else had the last word go to the reply judge (branch `judge`);
 *  2. accepted: threads of our reviews on the reviewed head, resolved without a reply while no foreign commit followed,
 *     have their suggestions committed to the PR branch (one commit, fast-forward only, Git Data API);
 *  Writes accepted.json and answers.jsonl. Never runs PR code. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<{ branch: Branch } & Output> {
  const dir = abs(ctx.cwd, input.run_dir);
  const [owner, name] = input.repo.split("/");
  const d = await ghJson(["api", "graphql", "-f", `query=${QUERY}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `n=${input.pr}`], ctx.cwd, ctx.signal);
  const p = d?.data?.repository?.pullRequest;
  if (!p) throw new Error(`graphql: no data for PR #${input.pr}: ${JSON.stringify(d?.errors ?? d).slice(0, 300)}`);

  const ref = `refs/judo-pr/${input.pr}`;
  const f = await git(["fetch", "-q", "-f", "origin", `pull/${input.pr}/head:${ref}`], ctx.cwd, ctx.signal);
  if (!f.ok) throw new Error(`fetch of PR #${input.pr} failed: ${f.err.slice(-300)}`);
  const head = (await git(["rev-parse", ref], ctx.cwd)).out.trim();

  const texts = new Map<string, string>();
  const textAt = async (commit: string, path: string) => {
    const k = `${commit}:${path}`;
    if (!texts.has(k)) { const r = await git(["show", k], ctx.cwd); texts.set(k, r.ok ? r.out : ""); }
    return texts.get(k)!;
  };
  const keyOf = async (t: Thread) => lineKey(t.path, (await textAt(t.commit, t.path)).split("\n")[(t.line ?? 0) - 1] ?? "");

  const threads: Thread[] = p.reviewThreads.nodes.map((t: any) => ({
    id: t.id, isResolved: t.isResolved, path: t.path, line: t.originalLine, start: t.originalStartLine ?? null,
    reviewId: t.comments.nodes[0]?.pullRequestReview?.id ?? null,
    commentId: t.comments.nodes[0]?.databaseId ?? 0, commit: t.comments.nodes[0]?.originalCommit?.oid ?? "",
    comments: t.comments.nodes.map((c: any) => ({ author: c.author?.login ?? "", body: c.body ?? "", minimized: !!c.isMinimized })),
  }));
  const ours = p.reviews.nodes.filter((r: any) => r.author?.login === input.login && parseMarker(r.body))
    .sort((a: any, b: any) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt));
  const result = {
    keys: [...new Set(ours.flatMap((r: any) => parseAccepted(r.body)))] as string[],
    open: [] as string[], applied: 0, asIs: 0, commit: undefined as string | undefined, reason: "",
  };

  // 1. Replies to judge (reply text is untrusted: the judge only reads it).
  const answers = [];
  for (const t of answeredThreads(threads, input.login)) {
    const lines = (await textAt(head, t.path)).split("\n");
    const at = (await textAt(t.commit, t.path)).split("\n")[(t.line ?? 0) - 1] ?? "";
    answers.push({
      thread_id: t.id, comment_id: t.commentId, path: t.path, line_text: at, key: await keyOf(t),
      still_in_head: lines.some((l) => l.trim() === at.trim()), evidence: EVIDENCE.test(t.comments[0].body),
      flag: sanitize(t.comments[0].body, 1500),
      replies: t.comments.slice(1).map((c) => ({ author: c.author, body: sanitize(c.body, 2000) })),
    });
  }
  writeJsonl(join(dir, "answers.jsonl"), answers);

  const finish = (h: string, reason: string) => {
    result.reason = reason;
    writeFileSync(join(dir, "accepted.json"), JSON.stringify(result, null, 1));
    ctx.setSummary(`#${input.pr}: ${reason}; ${answers.length} repl(ies) to judge`);
    return {
      branch: (answers.length ? "judge" : "go") as Branch, head: h, applied: String(result.applied),
      accepted: String(result.applied + result.asIs), answers_path: `${input.run_dir}/answers.jsonl`, answers: String(answers.length),
    };
  };

  // 2. Accepted threads.
  const last = ours[0];
  if (!last) return finish(head, "never reviewed: nothing to accept");
  const marker = parseMarker(last.body)!;
  if (!(await git(["merge-base", "--is-ancestor", marker, ref], ctx.cwd)).ok) return finish(head, "reviewed head is gone (force push): nothing accepted");
  const log = (await git(["log", "--format=%B%x1e", `${marker}..${ref}`], ctx.cwd)).out.split("\x1e").map((s) => s.trim()).filter(Boolean);
  if (log.some((msg) => !msg.includes(TRAILER))) return finish(head, "new commits by others: nothing accepted");

  // Every review of ours on the reviewed head counts (a re-review on the same head opens new threads for the same lines).
  const sameHead = ours.filter((r: any) => parseMarker(r.body) === marker).map((r: any) => r.id as string);
  const seen = new Set<string>();
  const accepted = sameHead.flatMap((id: string) => acceptedThreads(threads, id, input.login))
    .filter((t) => t.line && !seen.has(`${t.path}:${t.line}`) && seen.add(`${t.path}:${t.line}`));
  if (!accepted.length) return finish(head, "no thread resolved without a reply");

  const edits = new Map<string, { start: number | null; line: number; replacement: string; key: string }[]>();
  const asIs: string[] = [];
  for (const t of accepted) {
    const key = lineKey(t.path, (await textAt(marker, t.path)).split("\n")[t.line! - 1] ?? "");
    const s = parseSuggestion(t.comments[0].body);
    // An evidence verdict is never accepted as it is: the claim needs a citation or *verify* (the re-review suggests it).
    if (s === null && EVIDENCE.test(t.comments[0].body)) continue;
    if (s === null) asIs.push(key);
    else edits.set(t.path, [...(edits.get(t.path) ?? []), { start: t.start, line: t.line!, replacement: s, key }]);
  }
  result.asIs = asIs.length;
  result.keys = [...new Set([...result.keys, ...asIs])];
  const nEdits = [...edits.values()].reduce((n, e) => n + e.length, 0);
  if (!nEdits) return finish(head, `${asIs.length} line(s) accepted as they are`);
  if (head !== marker) return finish(head, `suggestions already handled after ${marker.slice(0, 7)}; ${asIs.length} accepted as they are`);

  const tree: any[] = [];
  const appliedKeys: string[] = [];
  for (const [path, es] of edits) {
    const r = applyEdits(await textAt(marker, path), es);
    if (r.skipped.length) ctx.logger(`${path}: skipped line(s) ${r.skipped.join(", ")} (edited twice or out of range)`);
    appliedKeys.push(...es.filter((e) => r.applied.includes(e.line)).map((e) => e.key));
    const mode = (await git(["ls-tree", marker, "--", path], ctx.cwd)).out.split(/\s/)[0] || "100644";
    tree.push({ path, mode, type: "blob", content: r.text });
  }
  if (input.dry_run === "true") {
    result.applied = appliedKeys.length;
    result.keys = [...new Set([...result.keys, ...appliedKeys])];
    return finish(head, `dry run: would apply ${appliedKeys.length} suggestion(s); ${asIs.length} accepted as they are`);
  }

  const api = `repos/${p.headRepository?.nameWithOwner ?? input.repo}/git`;
  const call = async (path: string, body: any) => {
    const file = join(dir, `accept-${path.replace(/\W/g, "_")}.json`);
    writeFileSync(file, JSON.stringify(body));
    const r = await gh(["api", "-X", path.startsWith("refs") ? "PATCH" : "POST", `${api}/${path}`, "--input", file], ctx.cwd, ctx.signal);
    return r.ok ? JSON.parse(r.out) : (ctx.logger(`${path}: ${sanitize(r.err || r.out, 300)}`), null);
  };
  const baseTree = (await git(["rev-parse", `${marker}^{tree}`], ctx.cwd)).out.trim();
  const t = await call("trees", { base_tree: baseTree, tree });
  const files = [...edits.keys()].map((x) => `- ${x.replace(/^catalog\//, "")}`).join("\n");
  const msg = `judo-pr-review: apply ${appliedKeys.length} accepted suggestion(s) on #${input.pr}\n\nThreads resolved without a reply (run ${input.run_id.slice(0, 40)}):\n${files}\n\n${TRAILER}`;
  const c = t && await call("commits", { message: msg, tree: t.sha, parents: [marker] });
  const u = c && await call(`refs/heads/${p.headRefName}`, { sha: c.sha, force: false });
  if (!u) return finish(head, `applying the suggestions failed (branch moved or no write access); ${asIs.length} accepted as they are`);
  result.applied = appliedKeys.length;
  result.commit = c.sha;
  result.keys = [...new Set([...result.keys, ...appliedKeys])];
  return finish(c.sha, `applied ${appliedKeys.length} accepted suggestion(s) in ${c.sha.slice(0, 7)}; ${asIs.length} accepted as they are`);
}
