// Pure logic of the judo:pr-review flow (no I/O, no node). Tested by tests/flows/pr-lib.test.ts.

export interface Task { prs: number[]; all: boolean; dryRun: boolean }

/** Task text: `#<n>` (or `<n>`) any number of times, or `all` (every open catalog PR, our turn or not), plus
 *  `dry-run` / `--dry-run`. Empty = every open PR that is our turn. */
export function parseTask(task: unknown): Task {
  const t = String(task ?? "");
  const prs = [...new Set([...t.matchAll(/(?:^|\s)#?(\d+)(?=\s|$)/g)].map((m) => Number(m[1])))];
  return { prs, all: /(?:^|\s)all(?=\s|$)/.test(t), dryRun: /(?:^|\s)(?:--)?dry-run(?=\s|$)/.test(t) };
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

/** Accepted-line key: FNV-1a (32 bit, hex) of path + trimmed line text. A changed line gets a new key. */
export function lineKey(path: string, lineText: string): string {
  let h = 0x811c9dc5;
  for (const ch of `${path}\n${String(lineText ?? "").trim()}`) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

const ACCEPTED = /<!-- judo-pr-review-accepted ([0-9a-f ]*) -->/;

export function buildAcceptedMarker(keys: string[]): string {
  return keys.length ? `<!-- judo-pr-review-accepted ${[...new Set(keys)].join(" ")} -->` : "";
}

export function parseAccepted(body: unknown): string[] {
  const m = String(body ?? "").match(ACCEPTED);
  return m ? m[1].split(" ").filter((k) => /^[0-9a-f]{8}$/.test(k)) : [];
}

/** Replacement text of a ```suggestion block ("" deletes the line), or null when the comment has none. */
export function parseSuggestion(body: unknown): string | null {
  const m = String(body ?? "").match(/```suggestion\n([\s\S]*?)\n?```/);
  return m ? m[1] : null;
}

export interface AThread { isResolved: boolean; reviewId: string | null; path: string; line: number | null; comments: { author: string; body: string; minimized?: boolean }[] }

/** Threads of review `reviewId` that we opened, that are resolved (by anyone) and have no reply. A minimized comment
 *  was superseded by the flow (same login as the maintainer), never accepted. */
export function acceptedThreads<T extends AThread>(threads: T[], reviewId: string, login: string): T[] {
  return threads.filter((t) => t.reviewId === reviewId && t.isResolved && t.comments.length === 1 && t.comments[0].author === login && !t.comments[0].minimized);
}

/** Threads holding only our comments, outside review `keep`: a new review deletes them (resolved or not; accepted
 *  lines live on in the accepted marker of every new review). Threads where someone else wrote stay. */
export function ownOnlyThreads<T extends AThread>(threads: T[], login: string, keep?: string): T[] {
  return threads.filter((t) => t.reviewId !== keep && t.comments.length > 0 && t.comments.every((c) => c.author === login));
}


/** Our open threads where someone else had the last word: the flow judges these replies. */
export function answeredThreads<T extends AThread>(threads: T[], login: string): T[] {
  return threads.filter((t) => !t.isResolved && t.comments.length > 1 && t.comments[0].author === login && t.comments[t.comments.length - 1].author !== login);
}

/** Replace 1-based lines ("" deletes), bottom-up so line numbers stay valid; a line edited twice or out of range is skipped. */
export function applyEdits(text: string, edits: { start?: number | null; line: number; replacement: string }[]): { text: string; applied: number[]; skipped: number[] } {
  const lines = text.split("\n");
  const seen = new Set<number>();
  const applied: number[] = [];
  const skipped: number[] = [];
  const ok = edits.filter((e) => {
    const s = e.start ?? e.line;
    const span = Array.from({ length: e.line - s + 1 }, (_, k) => s + k);
    if (s < 1 || s > e.line || e.line > lines.length || span.some((n) => seen.has(n))) { skipped.push(e.line); return false; }
    span.forEach((n) => seen.add(n));
    return true;
  });
  for (const e of ok.sort((a, b) => b.line - a.line)) {
    const s = e.start ?? e.line;
    lines.splice(s - 1, e.line - s + 1, ...(e.replacement === "" ? [] : e.replacement.split("\n")));
    applied.push(e.line);
  }
  return { text: lines.join("\n"), applied, skipped };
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
  const ownOpen = s.threads.filter((t) => !t.isResolved && t.comments[0]?.author === login && t.comments.length > 1);
  if (ownOpen.some((t) => t.comments[t.comments.length - 1].author !== login)) return { turn: true, reason: "new reply" };
  if (s.requests.some((d) => Date.parse(d) > since)) return { turn: true, reason: "re-review requested" };
  if (s.comments.some((c) => Date.parse(c.createdAt) > since && /^\s*\/judo-review\b/.test(c.body))) {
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

/** GitHub red alert box: evidence problems stand out from generic wording flags. */
function caution(text: string): string {
  return `> [!CAUTION]\n${text.split("\n").map((l) => `> ${l}`).join("\n")}`;
}

/** Per 1-based line: added prose (not front matter, a heading, a table row, a blank line, an HTML comment or code). */
function proseLines(text: string, added: Set<number>): boolean[] {
  const lines = text.split("\n");
  const out = [false];
  const fmEnd = lines[0] === "---" ? lines.indexOf("---", 1) + 1 : 0;
  let fence = false;
  lines.forEach((l, k) => {
    const n = k + 1;
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; out.push(false); return; }
    out.push(!fence && n > fmEnd && added.has(n) && !!l.trim() && !/^#{1,6}\s/.test(l) && !/^\s*\|/.test(l) && !/^\s*<!--/.test(l));
  });
  return out;
}

/** Last added prose line of a block, or null. */
export function verifyLine(text: string, range: [number, number], added: Set<number>): number | null {
  const p = proseLines(text, added);
  for (let n = Math.min(range[1], p.length - 1); n >= range[0]; n--) if (p[n]) return n;
  return null;
}

/** [first, last] of the added prose paragraph around a line, or null when the line is not added prose. */
export function paragraphRange(text: string, line: number, added: Set<number>): [number, number] | null {
  const p = proseLines(text, added);
  if (!p[line]) return null;
  let s = line, e = line;
  while (p[s - 1]) s--;
  while (p[e + 1]) e++;
  return [s, e];
}

/** 1-based line of an excerpt, preferring a match inside the range. */
function locateIn(text: string, excerpt: unknown, range: [number, number] | null): number | null {
  const ex = String(excerpt ?? "").trim();
  if (!ex) return null;
  const lines = text.split("\n");
  const hits = lines.flatMap((l, k) => (l.includes(ex) ? [k + 1] : []));
  return hits.find((n) => range && n >= range[0] && n <= range[1]) ?? hits[0] ?? null;
}

export interface Flag { claim_id?: string; file?: string; flag: string; action: string; excerpt?: string | null; suggestion?: string | null; reason?: string }
export interface Verdict { claim_id: string; verdict: string; statement?: string; excerpt?: string | null; searched?: string | null; citation?: string | null; correction?: string | null; note?: string }
export interface Claim { id: string; kind: string; file: string; heading: string; status?: string }
export interface ReviewInput {
  head: string; runId: string;
  files: Map<string, string>; added: Map<string, Set<number>>;
  claims: Claim[]; verdicts: Verdict[]; flags: Flag[];
  outOfScope: string[]; unjudged: string[];
  ci: { state: "pass" | "fail" | "pending" | "none"; failed: string[] };
  gates: { ok: boolean; failures: string[] };
  accepted?: { keys: string[]; applied: number; asIs: number; commit?: string; answered?: number };
  /** Line keys of our unresolved threads: flagged there already, not posted again. */
  open?: string[];
}
export interface ReviewComment { path: string; line: number; side: "RIGHT"; body: string; start_line?: number; start_side?: "RIGHT" }
export interface BuiltReview { body: string; comments: ReviewComment[]; clean: boolean; unverifiable: Flag[] }

const HOLD_HINT = "Keep it out of this PR: it is project-specific. Move it into your project's own docs (its kb indexes them).";

function flagText(f: Flag): string {
  const what = f.action === "hold" ? HOLD_HINT : f.action === "strip" ? "Remove it (project-specific)." : "Reword it generically.";
  return `**${sanitize(f.flag, 40)}** (${sanitize(f.action, 10)}): ${what}${f.reason ? ` ${sanitize(f.reason, 300)}` : ""}`;
}

type How = (hasSuggestion: boolean) => string;
const JNG = "skills/judo-catalog-maintain/scripts/judo-ng";

/** How a contributor resolves a generic flag. */
function flagHow(f: Flag): How {
  const alt = f.action === "reword" ? "reword it yourself and push" : "move the text to your project's own docs";
  return (s) => [
    s ? `- *Commit suggestion* or resolve this thread: the next run applies it. Or ${alt}.`
      : `- Edit the line and push (or ${alt}); resolving keeps the text unchanged.`,
    "- If it holds for any JUDO application, reply here and say why; the next run judges the reply.",
  ].join("\n");
}

/** How a contributor resolves a claim without evidence: cite, mark *verify*, or remove. */
function verifyHow(v: Verdict): How {
  const terms = sanitize(v.searched || String(v.statement ?? "").split(/\s+/).slice(0, 6).join(" "), 80).replace(/["`]/g, "");
  return (s) => [
    `1. **Cite it:** find the behaviour in judo-ng (\`${JNG} search "${terms}"\`, then \`get\` the hit), add the citation (\`repo@sha:path#heading\` or \`repo@sha:path:line\`) to the text and push, or reply here with it; the next run checks it and resolves the thread.`,
    s ? "2. **Mark it unverified:** *Commit suggestion* (adds *verify*) or resolve this thread; the next run commits it."
      : "2. **Mark it unverified:** add *verify* to the claim and push.",
    "3. **Remove it** if it holds only in your project (move it to your project's own docs).",
  ].join("\n");
}

/** How a contributor resolves a contradicted claim: apply the correction, or show the text is right. */
function contradictedHow(v: Verdict): How {
  return () => [
    v.correction ? `- Change the text to: ${sanitize(v.correction, 300)} (\`${sanitize(v.citation, 200)}\`), then push.` : `- Correct the text to match \`${sanitize(v.citation, 200)}\`, then push.`,
    "- If the text is right (for example for another version), reply here with the judo-ng doc or code that shows it; the next run checks it.",
  ].join("\n");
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
  const inline = new Map<string, { path: string; start: number; line: number; parts: string[]; hows: Map<string, How>; suggestion: string | null; edits: number }>();
  const bodyItems: string[] = [];
  const unverifiable: Flag[] = [];
  // A suggestion replaces the whole line, so it is offered only when exactly one flag edits that line.
  const open = new Set(i.open ?? []);
  let stillOpen = 0;
  // A multi-line comment (start < line) highlights the whole passage; its suggestion replaces the whole range.
  const add = (path: string, line: number, part: string, suggestion: string | null, edit: boolean, start = line, how?: [string, How]) => {
    if (open.has(lineKey(path, (i.files.get(path) ?? "").split("\n")[line - 1] ?? ""))) { stillOpen++; return; }
    const k = `${path}:${start}-${line}`;
    const e = inline.get(k) ?? { path, start, line, parts: [], hows: new Map(), suggestion: null, edits: 0 };
    e.parts.push(part);
    if (how && !e.hows.has(how[0])) e.hows.set(how[0], how[1]);
    if (edit) { e.edits++; e.suggestion = e.edits === 1 ? suggestion : null; }
    inline.set(k, e);
  };
  let blocking = 0;
  const evidence = { missing: 0, contradicted: 0 };
  const accepted = new Set(i.accepted?.keys ?? []);
  const isAccepted = (path: string, line: number) => accepted.has(lineKey(path, (i.files.get(path) ?? "").split("\n")[line - 1] ?? ""));

  for (const f of i.flags) {
    if (f.flag === "entry-decision") {
      if (f.action === "hold") { blocking++; bodyItems.push(`- **entry hold** \`${f.file}\`: ${HOLD_HINT} ${sanitize(f.reason, 300)}`); }
      continue;
    }
    if (!["strip", "reword", "hold"].includes(f.action) || !f.file) continue;
    const text = i.files.get(f.file);
    const line = text === undefined ? null : locate(text, f.excerpt);
    if (line === null) { unverifiable.push(f); continue; }
    if (isAccepted(f.file, line)) continue;
    blocking++;
    if (i.added.get(f.file)?.has(line)) add(f.file, line, flagText(f), suggestionFor(f, text!.split("\n")[line - 1]), true, line, [`flag:${f.action}`, flagHow(f)]);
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
    const added = i.added.get(c.file) ?? new Set<number>();
    const lines = text.split("\n");
    // Anchor: the line of the verdict's excerpt (the fact-checked passage), else the last prose line of the block,
    // else the first added line after front matter. The comment covers the whole paragraph around the anchor.
    const ex = locateIn(text, v.excerpt, range);
    const fmEnd = lines[0] === "---" ? lines.indexOf("---", 1) + 1 : 0;
    const anchor = (ex !== null && added.has(ex) ? ex : null) ?? (range ? verifyLine(text, range, added) : null)
      ?? (range ? [...added].sort((a, b) => a - b).find((n) => n > fmEnd && n >= range[0] && n <= range[1]) ?? null : null);
    const para = anchor !== null ? paragraphRange(text, anchor, added) : null;
    const [start, line] = para ?? [anchor, anchor];
    if (line !== null && isAccepted(c.file, line)) continue;
    blocking++;
    evidence[v.verdict === "contradicted" ? "contradicted" : "missing"]++;
    const verify = v.verdict === "verify" && para !== null;
    const part = v.verdict === "contradicted"
      ? `**contradicted by judo-ng** (${sanitize(v.citation, 200)}): ${sanitize(v.statement, 300)}${v.correction ? ` → ${sanitize(v.correction, 300)}` : ""}`
      : `**no evidence found**: ${sanitize(v.statement, 300)}${v.note ? ` (${sanitize(v.note, 200)})` : ""}`;
    const suggestion = verify ? [...lines.slice(start! - 1, line! - 1), `${lines[line! - 1].replace(/\s+$/, "")} *verify*`].join("\n") : null;
    const how: [string, How] = v.verdict === "contradicted" ? [`contra:${v.claim_id}:${v.statement}`, contradictedHow(v)] : ["verify", verifyHow(v)];
    if (line !== null) add(c.file, line, caution(part), suggestion, true, start!, how);
    else bodyItems.push(`- \`${c.file}\`${c.heading ? ` § ${sanitize(c.heading, 120)}` : ""}: ${part}`);
  }

  const notes: string[] = [];
  if (evidence.missing || evidence.contradicted) {
    notes.push(caution(`**${evidence.missing} platform claim(s) without evidence, ${evidence.contradicted} contradicted by judo-ng.** Each needs a citation or *verify* (no-evidence comments carry a one-click *verify* suggestion); a contradicted claim needs the correction.`));
  }
  if (stillOpen) notes.push(`**${stillOpen} flag(s) still open in earlier threads** (not posted again): resolve, reply or fix them there.`);
  const a = i.accepted;
  if (a && (a.applied || a.asIs || a.answered)) {
    notes.push(`**Accepted:** ${a.applied} suggestion(s) applied${a.commit ? ` in ${a.commit.slice(0, 7)}` : ""} and ${a.asIs} line(s) accepted as they are (threads resolved without a reply); ${a.answered ?? 0} thread(s) settled by a reply.`);
  }
  if (i.outOfScope.length) notes.push(`**Out of scope** (needs a separate PR / maintainer review, not judged here):\n${i.outOfScope.map((p) => `- \`${p}\``).join("\n")}`);
  if (i.unjudged.length) notes.push(`**Not judged** (no valid verdict): ${i.unjudged.map((x) => `\`${x}\``).join(", ")}`);
  if (i.ci.state === "fail") notes.push(`**CI failed:** ${i.ci.failed.map((x) => sanitize(x, 80)).join(", ")}`);
  if (i.ci.state === "pending") notes.push("**CI still running:** the PR is reviewed again on request (`/judo-review`) or the next push.");
  if (i.ci.state === "none") notes.push("**No CI checks found** on this PR.");
  if (!i.gates.ok) notes.push(`**Catalog gates failed** (develop's \`check-all\` on this PR's catalog):\n${i.gates.failures.slice(0, 15).map((x) => `- ${sanitize(x, 200)}`).join("\n")}`);

  const clean = blocking === 0 && !i.outOfScope.length && !i.unjudged.length && i.ci.state === "pass" && i.gates.ok;
  const comments = [...inline.values()].map((e) => ({
    path: e.path, line: e.line, side: "RIGHT" as const,
    ...(e.start < e.line ? { start_line: e.start, start_side: "RIGHT" as const } : {}),
    body: e.parts.join("\n\n") + (e.hows.size ? `\n\n**How to resolve**\n${[...e.hows.values()].map((h) => h(e.suggestion !== null)).join("\n")}` : "") + (e.suggestion !== null ? `\n\n\`\`\`suggestion\n${e.suggestion}\n\`\`\`` : ""),
  }));
  const head = clean
    ? "**judo-pr-review: clean.** No project-specific content, every claim has evidence or *verify*, gates and CI pass."
    : `**judo-pr-review: changes needed.** ${comments.length} inline comment(s), ${bodyItems.length} item(s) below.`;
  const body = [
    head,
    bodyItems.length ? `**Outside the diff or whole entries:**\n${bodyItems.join("\n")}` : "",
    ...notes,
    clean ? "" : "Per thread: **resolve** it to accept its suggestion (the next run commits it), **reply** with the actual behaviour (a judo-ng citation) or why the text is generic (the next run judges the reply and resolves the thread when it settles the flag), or **push** your own fix. Project-only knowledge belongs in your project's own docs. Guide: `skills/judo-blueprint/references/contribute.md`.",
    buildMarker(i.head, i.runId),
    buildAcceptedMarker(i.accepted?.keys ?? []),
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

export interface Ruling { resolved: boolean; reason: string; citation: string | null }
const CITATION = /^[\w.-]+@[0-9a-f]{7,40}:\S+?(#.+|:\d+(-\d+)?)$/;

/** Reply-judge output: first well-formed ruling per known thread id; a citation that is not repo@sha:path#heading|:line is dropped. */
export function parseRulings(text: unknown, ids: Set<string>): Map<string, Ruling> {
  const out = new Map<string, Ruling>();
  for (const l of String(text ?? "").split("\n")) {
    let r: any;
    try { r = JSON.parse(l); } catch { continue; }
    if (!r || !ids.has(r.thread_id) || out.has(r.thread_id) || typeof r.resolved !== "boolean") continue;
    const c = String(r.citation ?? "").trim();
    out.set(r.thread_id, { resolved: r.resolved, reason: sanitize(r.reason, 300), citation: CITATION.test(c) ? c : null });
  }
  return out;
}
