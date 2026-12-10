// Removes the flow's earlier review output from a PR (helper, not a node). Used by feedback before a new review.
import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { gh } from "./lib";
import { ownOnlyThreads, parseMarker, sanitize } from "./pr-lib";

const QUERY = `query($owner:String!,$name:String!,$n:Int!){repository(owner:$owner,name:$name){pullRequest(number:$n){
 reviews(last:100){nodes{id databaseId author{login} body}}
 reviewThreads(first:100){nodes{isResolved comments(first:50){nodes{databaseId author{login} pullRequestReview{id}}}}}}}}`;

export const SUPERSEDED = "_Superseded by a newer judo-pr-review run._";

/** Delete every thread of ours that holds only our comments (outside review `keep`) and shorten our earlier review
 *  bodies to one line (a submitted review cannot be deleted). Threads where someone else wrote stay. The newest review
 *  carries every accepted line key, so nothing the next runs need is lost. */
export async function cleanupOldReviews(repo: string, pr: string, login: string, ctx: CodeNodeContext, keep?: string): Promise<{ threads: number; reviews: number }> {
  const [owner, name] = repo.split("/");
  const r = await gh(["api", "graphql", "-f", `query=${QUERY}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `n=${pr}`], ctx.cwd, ctx.signal);
  const p = r.ok ? JSON.parse(r.out)?.data?.repository?.pullRequest : null;
  if (!p) { ctx.logger(`cleanup: ${sanitize(r.err || r.out, 200)}`); return { threads: 0, reviews: 0 }; }
  const threads = p.reviewThreads.nodes.map((t: any) => ({
    isResolved: t.isResolved, reviewId: t.comments.nodes[0]?.pullRequestReview?.id ?? null, path: "", line: null,
    ids: t.comments.nodes.map((c: any) => c.databaseId as number),
    comments: t.comments.nodes.map((c: any) => ({ author: c.author?.login ?? "", body: "" })),
  }));
  const old = ownOnlyThreads(threads, login, keep);
  for (const t of old) {
    for (const id of [...t.ids].reverse()) {
      const d = await gh(["api", "-X", "DELETE", `repos/${repo}/pulls/comments/${id}`], ctx.cwd, ctx.signal);
      if (!d.ok) ctx.logger(`delete comment ${id}: ${sanitize(d.err || d.out, 200)}`);
    }
  }
  const reviews = p.reviews.nodes.filter((v: any) => v.author?.login === login && v.id !== keep && parseMarker(v.body));
  for (const v of reviews) {
    const u = await gh(["api", "-X", "PUT", `repos/${repo}/pulls/${pr}/reviews/${v.databaseId}`, "-f", `body=${SUPERSEDED}`], ctx.cwd, ctx.signal);
    if (!u.ok) ctx.logger(`shorten review ${v.databaseId}: ${sanitize(u.err || u.out, 200)}`);
  }
  ctx.logger(`cleanup #${pr}: deleted ${old.length} old thread(s), shortened ${reviews.length} old review(s)`);
  return { threads: old.length, reviews: reviews.length };
}
