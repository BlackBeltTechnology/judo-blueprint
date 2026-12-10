import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { writeFileSync } from "node:fs";
import { abs, ensureDir, gh, git, join, RUN_ROOT } from "./lib";
import { parseTask } from "./pr-lib";

type Branch = "go" | "stop";
interface Input { task: string }
interface Output { login: string; repo: string; pr: string; dry_run: string; run_id: string; reason: string }

/** gh auth, then fetch origin/develop. Never changes the checkout (any branch, dirty or not): the base is origin/develop.
 *  Records only the login, never the token. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<{ branch: Branch } & Output> {
  const t = parseTask(input.task ?? ctx.task);
  const run_id = new Date().toISOString().replace(/[:.]/g, "-");
  const root = abs(ctx.cwd, RUN_ROOT);
  ensureDir(root);
  // `pr`: "" = PRs whose turn it is, "all" = every open catalog PR, "12,13" = those PRs (forced in the first pass).
  const pr = t.all ? "all" : t.prs.join(",");
  const base = { login: "", repo: "", pr, dry_run: String(t.dryRun), run_id };
  const record = (extra: object) => writeFileSync(join(root, "RUN.json"),
    JSON.stringify({ run_id, started: new Date().toISOString(), dry_run: t.dryRun, pr: pr || null, ...extra, selection: [], results: [] }, null, 1));
  const stop = (outcome: string, reason: string) => {
    record({ outcome, reason });
    ctx.setSummary(`${outcome}: ${reason}`);
    return { branch: "stop" as Branch, ...base, reason: `${outcome}: ${reason}` };
  };

  const st = await gh(["auth", "status"], ctx.cwd, ctx.signal);
  if (st.code === 127) return stop("no-auth", "gh not found (tool registry or PATH)");
  if (!st.ok) return stop("no-auth", "gh auth status failed; run `gh auth login` or provide GH_TOKEN through the credential vault");
  const login = (await gh(["api", "user", "--jq", ".login"], ctx.cwd, ctx.signal)).out.trim();
  const repo = (await gh(["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"], ctx.cwd, ctx.signal)).out.trim();
  if (!login || !repo) return stop("no-auth", "could not read the gh user or the repository");

  const f = await git(["fetch", "-q", "origin", "develop"], ctx.cwd, ctx.signal);
  if (!f.ok) return stop("precondition", `git fetch origin develop failed: ${f.err.slice(-200)}`);

  record({ login, repo, outcome: "running" });
  ctx.setSummary(`${login} on ${repo}${t.all ? ", all open PRs" : t.prs.length ? `, PR ${t.prs.map((n) => `#${n}`).join(" ")}` : ", scan"}${t.dryRun ? ", dry run" : ""}`);
  return { branch: "go", ...base, login, repo, reason: "" };
}
