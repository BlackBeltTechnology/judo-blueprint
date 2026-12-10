// Pure logic of the judo:pr-review flow (no I/O, no node). Tested by tests/flows/pr-lib.test.ts.

export interface Task { pr: number | null; dryRun: boolean }

/** Task text: optional `#<n>` (or `<n>`) and `dry-run` / `--dry-run`. Empty = scan every open PR. */
export function parseTask(task: unknown): Task {
  const t = String(task ?? "");
  const m = t.match(/(?:^|\s)#?(\d+)(?=\s|$)/);
  return { pr: m ? Number(m[1]) : null, dryRun: /(?:^|\s)(?:--)?dry-run(?=\s|$)/.test(t) };
}

const MARK = /<!-- judo-pr-review sha=([0-9a-f]{7,40}) run=[^\s>]* -->/;

export function buildMarker(sha: string, runId: string): string {
  return `<!-- judo-pr-review sha=${sha} run=${runId.replace(/[^\w.-]/g, "_")} -->`;
}

export function parseMarker(body: unknown): string | null {
  const m = String(body ?? "").match(MARK);
  return m ? m[1] : null;
}

/** Text from agents or PR files that goes into a review: no HTML comments (no forged markers), bounded length. */
export function sanitize(text: unknown, max = 500): string {
  return String(text ?? "").replace(/<!--[\s\S]*?-->/g, "").replace(/<!--|-->/g, "").slice(0, max);
}

export interface Review { id: string; author: string; body: string; submittedAt: string }
export interface Thread { isResolved: boolean; reviewId: string | null; comments: { author: string }[] }
export interface Snapshot {
  isDraft: boolean; headSha: string; reviews: Review[]; threads: Thread[];
  requests: string[]; comments: { author: string; body: string; createdAt: string }[];
}

/** Our turn: never reviewed, new commits, our latest review's threads all resolved/answered, a re-review request or a /judo-review comment. */
export function ourTurn(s: Snapshot, login: string): { turn: boolean; reason: string } {
  if (s.isDraft) return { turn: false, reason: "draft" };
  const ours = s.reviews.filter((r) => r.author === login && parseMarker(r.body))
    .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt));
  const last = ours[0];
  if (!last) return { turn: true, reason: "never reviewed" };
  if (parseMarker(last.body) !== s.headSha) return { turn: true, reason: "new commits" };
  const since = Date.parse(last.submittedAt);
  const mine = s.threads.filter((t) => t.reviewId === last.id && t.comments[0]?.author === login);
  if (mine.length && mine.every((t) => t.isResolved || t.comments.slice(1).some((c) => c.author !== login))) {
    return { turn: true, reason: "threads answered" };
  }
  if (s.requests.some((d) => Date.parse(d) > since)) return { turn: true, reason: "re-review requested" };
  if (s.comments.some((c) => c.author !== login && Date.parse(c.createdAt) > since && /^\s*\/judo-review\b/.test(c.body))) {
    return { turn: true, reason: "/judo-review comment" };
  }
  return { turn: false, reason: "waiting for contributor" };
}

/** Added/changed line numbers (new side) per file from a `git diff -U0` text. Deleted files are absent. */
export function addedLines(diff: string): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>();
  let file: string | null = null;
  let line = 0;
  for (const l of diff.split("\n")) {
    if (l.startsWith("+++ ")) {
      file = l === "+++ /dev/null" ? null : l.slice(4).replace(/^b\//, "");
      if (file && !out.has(file)) out.set(file, new Set());
    } else if (l.startsWith("@@")) {
      const m = l.match(/\+(\d+)/);
      line = m ? Number(m[1]) : 0;
    } else if (file && l.startsWith("+")) {
      out.get(file)!.add(line++);
    } else if (file && l.startsWith(" ")) {
      line++;
    }
  }
  return out;
}

/** 1-based line containing the excerpt, or null. */
export function locate(text: string, excerpt: unknown): number | null {
  const ex = String(excerpt ?? "").trim();
  if (!ex) return null;
  const i = text.split("\n").findIndex((l) => l.includes(ex));
  return i < 0 ? null : i + 1;
}

/** [first, last] 1-based lines of the block under a heading (up to the next heading of any level), or null. */
export function headingRange(text: string, heading: string): [number, number] | null {
  const lines = text.split("\n");
  const leaf = String(heading ?? "").split(">").pop()!.trim();
  const i = lines.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#+\s*/, "").trim() === leaf);
  if (i < 0) return null;
  let j = i + 1;
  while (j < lines.length && !/^#{1,6}\s/.test(lines[j])) j++;
  return [i + 1, j];
}

export interface Flag { claim_id?: string; file?: string; flag: string; action: string; excerpt?: string | null; suggestion?: string | null; reason?: string }
export interface Verdict { claim_id: string; verdict: string; statement?: string; citation?: string | null; correction?: string | null; note?: string }
export interface Claim { id: string; kind: string; file: string; heading: string; status?: string }
export interface ReviewInput {
  head: string; runId: string;
  files: Map<string, string>; added: Map<string, Set<number>>;
  claims: Claim[]; verdicts: Verdict[]; flags: Flag[];
  outOfScope: string[]; unjudged: string[];
  ci: { state: "pass" | "fail" | "pending" | "none"; failed: string[] };
  gates: { ok: boolean; failures: string[] };
}
export interface ReviewComment { path: string; line: number; side: "RIGHT"; body: string }
export interface BuiltReview { body: string; comments: ReviewComment[]; clean: boolean; unverifiable: Flag[] }

const HOLD_HINT = "Keep it out of this PR: it is project-specific. Move it into your project's own docs (its kb indexes them).";

function flagText(f: Flag): string {
  const what = f.action === "hold" ? HOLD_HINT : f.action === "strip" ? "Remove it (project-specific)." : "Reword it generically.";
  return `**${sanitize(f.flag, 40)}** (${sanitize(f.action, 10)}): ${what}${f.reason ? ` ${sanitize(f.reason, 300)}` : ""}`;
}

function suggestionFor(f: Flag, line: string): string | null {
  const ex = String(f.excerpt ?? "").trim();
  if (f.action === "reword" && f.suggestion) return line.replace(ex, sanitize(f.suggestion));
  if (f.action === "strip" || f.action === "hold") {
    const rest = line.replace(ex, "").replace(/\s{2,}/g, " ").trim();
    if (/^[-*]?\s*[.,;:]?$/.test(rest)) return ""; // the excerpt is the whole line: delete it
    // Only a whole sentence (starts the line/bullet or follows ". ", ends with .!?) can be cut without leaving a fragment.
    const at = line.indexOf(ex);
    const before = line.slice(0, at);
    const whole = /[.!?]$/.test(ex) && (/^\s*([-*]\s+)?$/.test(before) || /[.!?]\s+$/.test(before));
    return whole ? (before + line.slice(at + ex.length).replace(/^\s+/, "")).replace(/\s+$/, "") : null;
  }
  return null;
}

/** One GitHub review from validated verdicts and flags; inline where the line is in the PR diff, else in the body. */
export function buildReview(i: ReviewInput): BuiltReview {
  const inline = new Map<string, { path: string; line: number; parts: string[]; suggestion: string | null; edits: number }>();
  const bodyItems: string[] = [];
  const unverifiable: Flag[] = [];
  // A suggestion replaces the whole line, so it is offered only when exactly one flag edits that line.
  const add = (path: string, line: number, part: string, suggestion: string | null, edit: boolean) => {
    const k = `${path}:${line}`;
    const e = inline.get(k) ?? { path, line, parts: [], suggestion: null, edits: 0 };
    e.parts.push(part);
    if (edit) { e.edits++; e.suggestion = e.edits === 1 ? suggestion : null; }
    inline.set(k, e);
  };
  let blocking = 0;

  for (const f of i.flags) {
    if (f.flag === "entry-decision") {
      if (f.action === "hold") { blocking++; bodyItems.push(`- **entry hold** \`${f.file}\`: ${HOLD_HINT} ${sanitize(f.reason, 300)}`); }
      continue;
    }
    if (!["strip", "reword", "hold"].includes(f.action) || !f.file) continue;
    const text = i.files.get(f.file);
    const line = text === undefined ? null : locate(text, f.excerpt);
    if (line === null) { unverifiable.push(f); continue; }
    blocking++;
    if (i.added.get(f.file)?.has(line)) add(f.file, line, flagText(f), suggestionFor(f, text!.split("\n")[line - 1]), true);
    else bodyItems.push(`- \`${f.file}\` line ${line}: "${sanitize(f.excerpt, 160)}" — ${flagText(f)}`);
  }

  const claims = new Map(i.claims.map((c) => [c.id, c]));
  for (const v of i.verdicts) {
    if (v.verdict !== "contradicted" && v.verdict !== "verify") continue;
    const c = claims.get(v.claim_id);
    if (!c) continue;
    const text = i.files.get(c.file) ?? "";
    const range = c.heading ? headingRange(text, c.heading) : [1, text.split("\n").length] as [number, number];
    if (v.verdict === "verify" && range && text.split("\n").slice(range[0] - 1, range[1]).join("\n").includes("*verify*")) continue;
    blocking++;
    const part = v.verdict === "contradicted"
      ? `**contradicted by judo-ng** (${sanitize(v.citation, 200)}): ${sanitize(v.statement, 300)}${v.correction ? ` → ${sanitize(v.correction, 300)}` : ""}`
      : `**no evidence found**: ${sanitize(v.statement, 300)} — add a citation (\`repo@sha:path#heading\` or \`repo@sha:path:line\`) or mark it *verify*.${v.note ? ` (${sanitize(v.note, 200)})` : ""}`;
    const added = i.added.get(c.file);
    const line = range && added ? [...added].sort((a, b) => a - b).find((n) => n >= range[0] && n <= range[1]) : undefined;
    if (line !== undefined) add(c.file, line, part, null, false);
    else bodyItems.push(`- \`${c.file}\`${c.heading ? ` § ${sanitize(c.heading, 120)}` : ""}: ${part}`);
  }

  const notes: string[] = [];
  if (i.outOfScope.length) notes.push(`**Out of scope** (needs a separate PR / maintainer review, not judged here):\n${i.outOfScope.map((p) => `- \`${p}\``).join("\n")}`);
  if (i.unjudged.length) notes.push(`**Not judged** (no valid verdict): ${i.unjudged.map((x) => `\`${x}\``).join(", ")}`);
  if (i.ci.state === "fail") notes.push(`**CI failed:** ${i.ci.failed.map((x) => sanitize(x, 80)).join(", ")}`);
  if (i.ci.state === "pending") notes.push("**CI still running:** the PR is reviewed again on request (`/judo-review`) or the next push.");
  if (i.ci.state === "none") notes.push("**No CI checks found** on this PR.");
  if (!i.gates.ok) notes.push(`**Catalog gates failed** (develop's \`check-all\` on this PR's catalog):\n${i.gates.failures.slice(0, 15).map((x) => `- ${sanitize(x, 200)}`).join("\n")}`);

  const clean = blocking === 0 && !i.outOfScope.length && !i.unjudged.length && i.ci.state === "pass" && i.gates.ok;
  const comments = [...inline.values()].map((e) => ({
    path: e.path, line: e.line, side: "RIGHT" as const,
    body: e.parts.join("\n\n") + (e.suggestion !== null ? `\n\n\`\`\`suggestion\n${e.suggestion}\n\`\`\`` : ""),
  }));
  const head = clean
    ? "**judo-pr-review: clean.** No project-specific content, every claim has evidence or *verify*, gates and CI pass."
    : `**judo-pr-review: changes needed.** ${comments.length} inline comment(s), ${bodyItems.length} item(s) below.`;
  const body = [
    head,
    bodyItems.length ? `**Outside the diff or whole entries:**\n${bodyItems.join("\n")}` : "",
    ...notes,
    clean ? "" : "Commit the suggestions or answer the threads, then push (or comment `/judo-review`); the next run reviews again. Project-only knowledge belongs in your project's own docs. Guide: `skills/judo-blueprint/references/contribute.md`.",
    buildMarker(i.head, i.runId),
  ].filter(Boolean).join("\n\n");
  return { body, comments, clean, unverifiable };
}

/** Merge-ready comment for the maintainer running the review. */
export function mergeSummary(login: string, claims: Claim[], pr: number): string {
  const entries = [...new Set(claims.filter((c) => c.kind === "entry").map((c) => `${c.status === "A" ? "added" : "changed"} \`${c.file.replace(/^catalog\//, "")}\``))];
  const docs = claims.filter((c) => c.kind === "doc").map((c) => `\`${c.file.replace(/^catalog\//, "")}\` § ${sanitize(c.heading, 120)}`);
  return [
    `@${login} PR #${pr} is ready to merge (judo-pr-review clean, CI green).`,
    entries.length ? `**Entries:**\n${entries.map((e) => `- ${e}`).join("\n")}` : "",
    docs.length ? `**Agent-doc sections:**\n${docs.map((d) => `- ${d}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

/** CI state from `gh pr checks` buckets: any fail -> fail, any pending -> pending, none -> none, else pass. */
export function ciState(checks: { name: string; bucket: string }[]): { state: "pass" | "fail" | "pending" | "none"; failed: string[] } {
  if (!checks.length) return { state: "none", failed: [] };
  const failed = checks.filter((c) => c.bucket === "fail" || c.bucket === "cancel").map((c) => c.name);
  if (failed.length) return { state: "fail", failed };
  return { state: checks.some((c) => c.bucket === "pending") ? "pending" : "pass", failed: [] };
}

/** Project id from `contrib/<id>/...`, else the newest `catalog(<id>):` commit subject. */
export function projectId(branch: string, subjects: string[]): string {
  const b = branch.match(/^contrib\/([a-z0-9][a-z0-9-]*)\//) ?? branch.match(/^project\/([a-z0-9][a-z0-9-]*)$/);
  if (b) return b[1];
  for (const s of subjects) { const m = s.match(/^catalog\(([a-z0-9][a-z0-9-]*)\):/); if (m) return m[1]; }
  return "unknown";
}
