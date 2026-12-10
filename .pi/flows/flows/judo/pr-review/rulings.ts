import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { writeFileSync } from "node:fs";
import { abs, gh, join, readJsonl, readText } from "./lib";
import { parseRulings, sanitize } from "./pr-lib";

type Branch = "go" | "stop";
interface Input { pr: string; run_dir: string; repo: string; dry_run: string; rulings: string }
interface Output { resolved: string; open: string }

const RESOLVE = "mutation($id:ID!){resolveReviewThread(input:{threadId:$id}){thread{isResolved}}}";

/** Act on the reply judge: a settled thread gets our reply and is resolved, and its line is accepted (not flagged
 *  again); an unsettled one gets our reply and stays open (not posted again). Every judged thread gets a reply, so the
 *  flow has the last word and its own actions never make the PR our turn again. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<{ branch: Branch } & Output> {
  const dir = abs(ctx.cwd, input.run_dir);
  const answers = readJsonl(join(dir, "answers.jsonl"));
  const rulings = parseRulings(input.rulings, new Set(answers.map((a) => String(a.thread_id))));
  writeFileSync(join(dir, "rulings.jsonl"), [...rulings].map(([id, r]) => JSON.stringify({ thread_id: id, ...r }) + "\n").join(""));
  const acc = JSON.parse(readText(join(dir, "accepted.json")) || "{}");
  acc.keys ??= []; acc.open ??= []; acc.answered = 0;
  const dry = input.dry_run === "true";
  let resolved = 0, open = 0;

  for (const a of answers) {
    const r = rulings.get(String(a.thread_id));
    const body = !r
      ? "judo-pr-review: this reply could not be judged automatically; a maintainer reads it."
      : r.resolved
        ? `judo-pr-review: **resolved** — ${r.reason}${r.citation ? ` (\`${r.citation}\`)` : ""}`
        : `judo-pr-review: **still open** — ${r.reason}`;
    if (r?.resolved) { resolved++; acc.keys.push(a.key); acc.answered++; } else { open++; acc.open.push(a.key); }
    if (dry) continue;
    const c = await gh(["api", "-X", "POST", `repos/${input.repo}/pulls/${input.pr}/comments/${a.comment_id}/replies`, "-f", `body=${body}`], ctx.cwd, ctx.signal);
    if (!c.ok) ctx.logger(`reply on ${a.path}: ${sanitize(c.err || c.out, 200)}`);
    if (r?.resolved) {
      const m = await gh(["api", "graphql", "-f", `query=${RESOLVE}`, "-f", `id=${a.thread_id}`], ctx.cwd, ctx.signal);
      if (!m.ok) ctx.logger(`resolve ${a.path}: ${sanitize(m.err || m.out, 200)}`);
    }
  }
  acc.keys = [...new Set(acc.keys)];
  acc.open = [...new Set(acc.open)];
  writeFileSync(join(dir, "accepted.json"), JSON.stringify(acc, null, 1));
  ctx.setSummary(`#${input.pr}: ${answers.length} repl(ies): ${resolved} resolved, ${open} still open${dry ? " (dry run, nothing posted)" : ""}`);
  return { branch: "go", resolved: String(resolved), open: String(open) };
}
