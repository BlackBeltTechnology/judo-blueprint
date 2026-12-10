import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { readFileSync, writeFileSync } from "node:fs";
import { abs, ghJson, join, RUN_ROOT } from "./lib";
import { ourTurn, type Snapshot } from "./pr-lib";

type Branch = "go" | "nothing";
interface Input { login: string; repo: string; pr: string }
interface Output { queue_path: string; count: string; reason: string }

const FIELDS = "number,isDraft,headRefOid,headRefName,baseRefName,state,files,author,createdAt";
const QUERY = `query($owner:String!,$name:String!,$n:Int!){repository(owner:$owner,name:$name){pullRequest(number:$n){
 reviews(last:50){nodes{id author{login} body submittedAt}}
 reviewThreads(first:100){nodes{isResolved comments(first:50){nodes{author{login} pullRequestReview{id}}}}}
 timelineItems(last:100,itemTypes:[REVIEW_REQUESTED_EVENT,ISSUE_COMMENT]){nodes{__typename
  ... on ReviewRequestedEvent{createdAt} ... on IssueComment{author{login} body createdAt}}}}}}`;

async function snapshot(repo: string, pr: any, cwd: string, signal?: AbortSignal): Promise<Snapshot> {
  const [owner, name] = repo.split("/");
  const d = await ghJson(["api", "graphql", "-f", `query=${QUERY}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `n=${pr.number}`], cwd, signal);
  const p = d?.data?.repository?.pullRequest;
  if (!p) throw new Error(`graphql: no data for PR #${pr.number}: ${JSON.stringify(d?.errors ?? d).slice(0, 300)}`);
  const items = p.timelineItems.nodes;
  return {
    isDraft: !!pr.isDraft,
    headSha: pr.headRefOid,
    reviews: p.reviews.nodes.map((r: any) => ({ id: r.id, author: r.author?.login ?? "", body: r.body ?? "", submittedAt: r.submittedAt ?? "" })),
    threads: p.reviewThreads.nodes.map((t: any) => ({
      isResolved: t.isResolved,
      reviewId: t.comments.nodes[0]?.pullRequestReview?.id ?? null,
      comments: t.comments.nodes.map((c: any) => ({ author: c.author?.login ?? "" })),
    })),
    requests: items.filter((x: any) => x.__typename === "ReviewRequestedEvent").map((x: any) => x.createdAt),
    comments: items.filter((x: any) => x.__typename === "IssueComment").map((x: any) => ({ author: x.author?.login ?? "", body: x.body ?? "", createdAt: x.createdAt })),
  };
}

const touchesCatalog = (pr: any) => (pr.files ?? []).some((f: any) => String(f.path).startsWith("catalog/"));

/** Queue every open PR into develop that is our turn (or the requested ones: a list or `all`); `nothing` before any agent runs. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<{ branch: Branch } & Output> {
  const root = abs(ctx.cwd, RUN_ROOT);
  const queue_path = `${RUN_ROOT}/queue.json`;
  const selection: any[] = [];
  const candidates: any[] = [];
  // The flow loops back here after the last queued PR until no PR is our turn. Requested PRs (`all` or a list) are
  // taken unconditionally only in the first pass; later passes take a PR only when it is our turn again.
  const runPath = join(root, "RUN.json");
  const run = JSON.parse(readFileSync(runPath, "utf8"));
  const pass = (run.passes ?? 0) + 1;
  const wanted = input.pr && input.pr !== "all" ? input.pr.split(",").map(Number) : null;
  const force = pass === 1 && !!input.pr;
  const open = wanted
    ? await Promise.all(wanted.map((n) => ghJson(["pr", "view", String(n), "--json", FIELDS], ctx.cwd, ctx.signal)))
    : await ghJson<any[]>(["pr", "list", "--base", "develop", "--state", "open", "--limit", "100", "--json", FIELDS], ctx.cwd, ctx.signal);
  for (const pr of open.sort((a, b) => a.number - b.number)) {
    if (ctx.signal?.aborted) throw new Error("aborted");
    const bad = pr.state !== "OPEN" ? `PR #${pr.number} is ${pr.state}` : pr.baseRefName !== "develop" ? `targets ${pr.baseRefName}` : "";
    if (bad) { selection.push({ pr: pr.number, take: false, reason: bad }); continue; }
    if (pr.isDraft && !wanted) { selection.push({ pr: pr.number, take: false, reason: "draft" }); continue; }
    if (!touchesCatalog(pr)) { selection.push({ pr: pr.number, take: false, reason: "no catalog/ change" }); continue; }
    const t = force ? { turn: true, reason: "requested" } : ourTurn(await snapshot(input.repo, pr, ctx.cwd, ctx.signal), input.login);
    selection.push({ pr: pr.number, take: t.turn, reason: t.reason });
    if (t.turn) candidates.push(pr);
  }
  const items = candidates.map((pr) => ({
    pr: pr.number, head: pr.headRefOid, branch: pr.headRefName, author: pr.author?.login ?? "",
    reason: selection.find((s) => s.pr === pr.number)?.reason ?? "",
  }));
  writeFileSync(join(root, "queue.json"), JSON.stringify({ items, pos: 0 }, null, 1));
  const tagged = selection.map((s) => (pass > 1 ? { ...s, reason: `pass ${pass}: ${s.reason}` } : s));
  writeFileSync(runPath, JSON.stringify({ ...run, passes: pass, selection: [...(run.selection ?? []), ...tagged] }, null, 1));
  for (const s of selection) ctx.logger(`#${s.pr}: ${s.take ? "review" : "skip"} (${s.reason})`);
  if (!items.length) {
    if (pass > 1) {
      ctx.setSummary(`pass ${pass}: nothing pending`);
      return { branch: "nothing", queue_path, count: "0", reason: "nothing: no PR pending after the last pass" };
    }
    const reason = wanted?.length === 1 ? selection[0].reason
      : selection.length ? `no open PR is our turn (${selection.length} open)` : "no open PR into develop";
    ctx.setSummary(`nothing: ${reason}`);
    return { branch: "nothing", queue_path, count: "0", reason: `nothing: ${reason}` };
  }
  ctx.setSummary(`${items.length} PR(s) to review: ${items.map((i) => `#${i.pr}`).join(", ")}`);
  return { branch: "go", queue_path, count: String(items.length), reason: "" };
}
