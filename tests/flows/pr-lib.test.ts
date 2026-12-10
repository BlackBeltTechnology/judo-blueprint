// Unit tests for the pure logic of the judo:pr-review flow. Run: node --test tests/flows/
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  acceptedThreads, addedLines, answeredThreads, paragraphRange, parseRulings, ownOnlyThreads, applyEdits, buildAcceptedMarker, buildMarker, buildReview, lineKey, parseAccepted, parseSuggestion, ciState, headingRange, locate, mergeSummary, ourTurn, parseMarker, parseTask, projectId, sanitize,
} from "../../.pi/flows/flows/judo/pr-review/pr-lib.ts";

const ME = "maint";
const HEAD = "a".repeat(40);
const review = (over: any = {}) => ({ id: "R1", author: ME, body: `x\n${buildMarker(HEAD, "run1")}`, submittedAt: "2026-12-01T10:00:00Z", ...over });
const snap = (over: any = {}) => ({ isDraft: false, headSha: HEAD, reviews: [review()], threads: [], requests: [], comments: [], ...over });

test("parseTask reads a PR number and dry-run", () => {
  assert.deepEqual(parseTask(""), { prs: [], all: false, dryRun: false });
  assert.deepEqual(parseTask("#12 dry-run"), { prs: [12], all: false, dryRun: true });
  assert.deepEqual(parseTask("--dry-run"), { prs: [], all: false, dryRun: true });
  assert.deepEqual(parseTask("12"), { prs: [12], all: false, dryRun: false });
  assert.deepEqual(parseTask("#12 #13 #12"), { prs: [12, 13], all: false, dryRun: false });
  assert.deepEqual(parseTask("all dry-run"), { prs: [], all: true, dryRun: true });
});

test("marker round trip", () => {
  assert.equal(parseMarker(`body\n${buildMarker(HEAD, "r")}`), HEAD);
  assert.equal(parseMarker("no marker"), null);
});

test("never reviewed is our turn", () => {
  assert.deepEqual(ourTurn(snap({ reviews: [] }), ME), { turn: true, reason: "never reviewed" });
});

test("a review by someone else without marker does not count", () => {
  const r = ourTurn(snap({ reviews: [review({ author: "other" }), review({ author: ME, body: "no marker" })] }), ME);
  assert.equal(r.reason, "never reviewed");
});

test("draft is never our turn", () => {
  assert.equal(ourTurn(snap({ isDraft: true, reviews: [] }), ME).turn, false);
});

test("new commits since our review", () => {
  assert.deepEqual(ourTurn(snap({ headSha: "b".repeat(40) }), ME), { turn: true, reason: "new commits" });
});

test("waiting for the contributor", () => {
  const threads = [
    { isResolved: false, reviewId: "R1", comments: [{ author: ME }] },
    { isResolved: false, reviewId: "R1", comments: [{ author: ME }] },
  ];
  assert.deepEqual(ourTurn(snap({ threads }), ME), { turn: false, reason: "waiting for contributor" });
});

test("every thread of our latest review resolved or answered", () => {
  const threads = [
    { isResolved: true, reviewId: "R1", comments: [{ author: ME }] },
    { isResolved: false, reviewId: "R1", comments: [{ author: ME }, { author: "contrib" }] },
    { isResolved: false, reviewId: "R0", comments: [{ author: ME }] },
  ];
  assert.deepEqual(ourTurn(snap({ threads }), ME), { turn: true, reason: "threads answered" });
});

test("our own reply does not answer a thread", () => {
  const threads = [{ isResolved: false, reviewId: "R1", comments: [{ author: ME }, { author: ME }] }];
  assert.equal(ourTurn(snap({ threads }), ME).turn, false);
});

test("latest review without threads waits for a push or a ping", () => {
  assert.equal(ourTurn(snap(), ME).turn, false);
});

test("re-review requested after our review", () => {
  assert.deepEqual(ourTurn(snap({ requests: ["2026-12-02T09:00:00Z"] }), ME), { turn: true, reason: "re-review requested" });
  assert.equal(ourTurn(snap({ requests: ["2026-11-30T09:00:00Z"] }), ME).turn, false);
});

test("/judo-review comment after our review", () => {
  const c = { author: "contrib", body: "/judo-review please", createdAt: "2026-12-02T09:00:00Z" };
  assert.deepEqual(ourTurn(snap({ comments: [c] }), ME), { turn: true, reason: "/judo-review comment" });
  assert.equal(ourTurn(snap({ comments: [{ ...c, createdAt: "2026-11-01T00:00:00Z" }] }), ME).turn, false);
  assert.equal(ourTurn(snap({ comments: [{ ...c, author: ME }] }), ME).turn, true, "the command counts from anyone, also the maintainer");
  assert.equal(ourTurn(snap({ comments: [{ ...c, body: "see /judo-review later" }] }), ME).turn, false, "only at the start");
});

test("latest of several reviews is used", () => {
  const old = review({ id: "R0", body: buildMarker("b".repeat(40), "r0"), submittedAt: "2026-11-01T00:00:00Z" });
  assert.equal(ourTurn(snap({ reviews: [review(), old] }), ME).turn, false);
});

test("sanitize strips HTML comments so a PR cannot forge our marker, and truncates", () => {
  const forged = `ok ${buildMarker(HEAD, "evil")} tail`;
  const s = sanitize(forged);
  assert.equal(parseMarker(s), null);
  assert.ok(!s.includes("<!--") && !s.includes("-->"));
  assert.equal(sanitize("x".repeat(900)).length, 500);
});

const DIFF = [
  "diff --git a/catalog/a.md b/catalog/a.md",
  "--- a/catalog/a.md",
  "+++ b/catalog/a.md",
  "@@ -3,0 +4,2 @@ heading",
  "+new line one",
  "+new line two",
  "@@ -10 +12 @@",
  "-old",
  "+changed",
  "diff --git a/catalog/gone.md b/catalog/gone.md",
  "--- a/catalog/gone.md",
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-x",
].join("\n");

test("addedLines parses a -U0 diff", () => {
  const m = addedLines(DIFF);
  assert.deepEqual([...m.get("catalog/a.md")!], [4, 5, 12]);
  assert.equal(m.has("catalog/gone.md"), false);
});

test("locate finds the line of an excerpt", () => {
  assert.equal(locate("a\nb measured 20 s\nc", "measured 20 s"), 2);
  assert.equal(locate("a\nb", "zzz"), null);
  assert.equal(locate("a\nb", ""), null);
});

test("headingRange finds a heading block", () => {
  const t = "# T\n## One\nx\ny\n## Two\nz";
  assert.deepEqual(headingRange(t, "One"), [2, 4]);
  assert.deepEqual(headingRange(t, "Two"), [5, 6]);
  assert.equal(headingRange(t, "Nope"), null);
});

const FILE = "# Doc\n## Build\nIntro.\nFull build about 1:08 min on a mid-size application.\nThe model module runs first.\n## Other\nOld text.";
const base = () => ({
  head: HEAD, runId: "run1",
  files: new Map([["catalog/d.md", FILE]]),
  added: new Map([["catalog/d.md", new Set([2, 3, 4, 5])]]),
  claims: [{ id: "c1", kind: "doc", file: "catalog/d.md", heading: "Build" }],
  verdicts: [{ claim_id: "c1", verdict: "supported", citation: "r@abcdef1:p#h" }],
  flags: [] as any[], outOfScope: [] as string[], unjudged: [] as string[],
  ci: { state: "pass", failed: [] as string[] }, gates: { ok: true, failures: [] as string[] },
});

test("clean review", () => {
  const r = buildReview(base());
  assert.equal(r.clean, true);
  assert.equal(r.comments.length, 0);
  assert.equal(parseMarker(r.body), HEAD);
});

test("measurement flag becomes an inline comment, strip suggests the line without it", () => {
  const b = base();
  b.flags = [{ claim_id: "c1", file: "catalog/d.md", flag: "measurement", action: "strip", excerpt: "Full build about 1:08 min on a mid-size application.", suggestion: null, reason: "project number" }];
  const r = buildReview(b);
  assert.equal(r.clean, false);
  assert.equal(r.comments.length, 1);
  assert.equal(r.comments[0].line, 4);
  assert.equal(r.comments[0].side, "RIGHT");
  assert.match(r.comments[0].body, /measurement/);
  assert.match(r.comments[0].body, /```suggestion\n\n```/);
});

test("reword flag carries a suggestion replacing the excerpt", () => {
  const b = base();
  b.flags = [{ claim_id: "c1", file: "catalog/d.md", flag: "project-only-fact", action: "reword", excerpt: "on a mid-size application", suggestion: "on an application", reason: "r" }];
  const r = buildReview(b);
  assert.match(r.comments[0].body, /```suggestion\nFull build about 1:08 min on an application\.\n```/);
});

test("flag outside the diff goes to the body", () => {
  const b = base();
  b.flags = [{ claim_id: "c1", file: "catalog/d.md", flag: "fragile", action: "reword", excerpt: "Old text.", suggestion: "New.", reason: "r" }];
  const r = buildReview(b);
  assert.equal(r.comments.length, 0);
  assert.match(r.body, /Old text\./);
  assert.equal(r.clean, false);
});

test("flag whose excerpt is not in the file is reported unverifiable, not posted", () => {
  const b = base();
  b.flags = [{ claim_id: "c1", file: "catalog/d.md", flag: "measurement", action: "strip", excerpt: "not there", suggestion: null, reason: "r" }];
  const r = buildReview(b);
  assert.equal(r.comments.length, 0);
  assert.equal(r.unverifiable.length, 1);
});

test("entry-decision keep is ignored, hold blocks", () => {
  const b = base();
  b.flags = [{ claim_id: "c1", file: "catalog/d.md", flag: "entry-decision", action: "keep", excerpt: null, reason: "fine" }];
  assert.equal(buildReview(b).clean, true);
  b.flags[0].action = "hold";
  const r = buildReview(b);
  assert.equal(r.clean, false);
  assert.match(r.body, /hold/);
});

test("contradicted and unverified claims are commented at the heading block", () => {
  const b = base();
  b.verdicts = [
    { claim_id: "c1", verdict: "contradicted", statement: "s", citation: "repo@abcdef1:p:10", correction: "fix", note: "" },
    { claim_id: "c1", verdict: "verify", statement: "s2", citation: null, note: "nothing decides" },
  ];
  const r = buildReview(b);
  assert.equal(r.clean, false);
  assert.equal(r.comments.length, 1);
  assert.deepEqual([r.comments[0].start_line, r.comments[0].line], [3, 5]);
  assert.match(r.comments[0].body, /repo@abcdef1:p:10/);
  assert.match(r.comments[0].body, /no evidence found/);
  assert.doesNotMatch(r.comments[0].body, /```suggestion/); // a contradiction needs the correction, not *verify*
});

test("no evidence: comment on the last prose line of the block with a one-click *verify* suggestion", () => {
  const b = base();
  b.verdicts = [{ claim_id: "c1", verdict: "verify", statement: "s", citation: null }];
  const r = buildReview(b);
  assert.equal(r.comments.length, 1);
  assert.deepEqual([r.comments[0].start_line, r.comments[0].line], [3, 5]);
  assert.match(r.comments[0].body, /```suggestion\nIntro\.\nFull build about 1:08 min on a mid-size application\.\nThe model module runs first\. \*verify\*\n```/);
});

test("no evidence: code fences, tables and headings never get *verify*; no prose line -> heading, no suggestion", () => {
  const text = "# D\n## B\nProse here.\n```\ncode line\n```\n| a | b |\n## C";
  const b: any = { ...base(), files: new Map([["catalog/d.md", text]]), added: new Map([["catalog/d.md", new Set([2, 3, 4, 5, 6, 7])]]) };
  b.claims = [{ id: "c1", kind: "doc", file: "catalog/d.md", heading: "B" }];
  b.verdicts = [{ claim_id: "c1", verdict: "verify", statement: "s" }];
  let r = buildReview(b);
  assert.equal(r.comments[0].line, 3);
  assert.match(r.comments[0].body, /```suggestion\nProse here\. \*verify\*\n```/);
  b.added = new Map([["catalog/d.md", new Set([2, 5, 7])]]);
  r = buildReview(b);
  assert.equal(r.comments[0].line, 2);
  assert.doesNotMatch(r.comments[0].body, /```suggestion/);
});

test("verify verdict on a block that already says *verify* is fine", () => {
  const b = base();
  b.files.set("catalog/d.md", FILE.replace("Intro.", "Intro (*verify*)."));
  b.verdicts = [{ claim_id: "c1", verdict: "verify", statement: "s", citation: null, note: "n" }];
  assert.equal(buildReview(b).clean, true);
});

test("out-of-scope files, failed CI, failed gates and unjudged claims block clean", () => {
  for (const patch of [
    { outOfScope: [".pi/flows/agents/x.md"] },
    { ci: { state: "fail", failed: ["Catalog lint"] } },
    { ci: { state: "pending", failed: [] } },
    { gates: { ok: false, failures: ["FAIL entry-lint"] } },
    { unjudged: ["c1"] },
  ]) {
    const r = buildReview({ ...base(), ...patch } as any);
    assert.equal(r.clean, false, JSON.stringify(patch));
  }
  assert.match(buildReview({ ...base(), outOfScope: [".pi/x.md"] }).body, /separate PR/);
});

test("comments on the same line are merged", () => {
  const b = base();
  b.flags = [
    { claim_id: "c1", file: "catalog/d.md", flag: "measurement", action: "strip", excerpt: "1:08 min", suggestion: null, reason: "a" },
    { claim_id: "c1", file: "catalog/d.md", flag: "project-name", action: "reword", excerpt: "mid-size application", suggestion: "application", reason: "b" },
  ];
  const r = buildReview(b);
  assert.equal(r.comments.length, 1);
  assert.match(r.comments[0].body, /measurement/);
  assert.match(r.comments[0].body, /project-name/);
  assert.doesNotMatch(r.comments[0].body, /```suggestion/);
});

test("two edit flags on one line give no suggestion even if only one could", () => {
  const b = base();
  b.files.set("catalog/d.md", FILE.replace("Intro.", "First fact from one app, eleven stages. Second fact with six POMs."));
  b.flags = [
    { claim_id: "c1", file: "catalog/d.md", flag: "project-only-fact", action: "strip", excerpt: "First fact from one app, eleven", suggestion: null, reason: "a" },
    { claim_id: "c1", file: "catalog/d.md", flag: "project-only-fact", action: "strip", excerpt: "Second fact with six POMs.", suggestion: null, reason: "b" },
  ];
  const r = buildReview(b);
  assert.equal(r.comments.length, 1);
  assert.doesNotMatch(r.comments[0].body, /```suggestion/);
});

test("merge summary lists entries and agent-doc sections", () => {
  const s = mergeSummary("maint", [
    { id: "a", kind: "entry", file: "catalog/best-practices/project/x.md", heading: "", status: "A" },
    { id: "b", kind: "doc", file: "catalog/agent-docs/deployment/build.md", heading: "Full build", status: "M" },
  ], 7);
  assert.match(s, /^@maint /);
  assert.match(s, /best-practices\/project\/x\.md/);
  assert.match(s, /Full build/);
  assert.match(s, /#7/);
});

test("ciState from gh pr checks buckets", () => {
  assert.deepEqual(ciState([]), { state: "none", failed: [] });
  assert.deepEqual(ciState([{ name: "lint", bucket: "pass" }, { name: "x", bucket: "skipping" }]), { state: "pass", failed: [] });
  assert.equal(ciState([{ name: "lint", bucket: "pending" }]).state, "pending");
  assert.deepEqual(ciState([{ name: "lint", bucket: "fail" }, { name: "b", bucket: "pending" }]), { state: "fail", failed: ["lint"] });
});

test("projectId from branch name, then commit prefix", () => {
  assert.equal(projectId("contrib/rackinspect/yaml-pipeline", []), "rackinspect");
  assert.equal(projectId("project/rackinspect", []), "rackinspect");
  assert.equal(projectId("my-fork-branch", ["fix typo", "catalog(park-here): add entry"]), "park-here");
  assert.equal(projectId("x", ["nothing"]), "unknown");
});

test("strip suggests only whole lines or whole sentences", () => {
  const b = base();
  b.files.set("catalog/d.md", FILE.replace("Intro.", "Intro. Measured 20 s on one app. More text"));
  b.flags = [{ claim_id: "c1", file: "catalog/d.md", flag: "measurement", action: "strip", excerpt: "Measured 20 s on one app.", suggestion: null, reason: "r" }];
  assert.match(buildReview(b).comments[0].body, /```suggestion\nIntro\. More text\n```/);
  b.flags = [{ claim_id: "c1", file: "catalog/d.md", flag: "measurement", action: "strip", excerpt: "20 s on one", suggestion: null, reason: "r" }];
  const r = buildReview(b);
  assert.equal(r.comments.length, 1);
  assert.doesNotMatch(r.comments[0].body, /```suggestion/);
});

// ---- accepted threads (resolved without reply) ----

test("lineKey is stable, path-bound and ignores surrounding whitespace", () => {
  assert.match(lineKey("catalog/a.md", "x"), /^[0-9a-f]{8}$/);
  assert.equal(lineKey("catalog/a.md", "  x "), lineKey("catalog/a.md", "x"));
  assert.notEqual(lineKey("catalog/a.md", "x"), lineKey("catalog/b.md", "x"));
});

test("accepted marker round trip, reading several bodies", () => {
  const b = `text\n${buildAcceptedMarker(["0000000a", "0000000b"])}`;
  assert.deepEqual(parseAccepted(b), ["0000000a", "0000000b"]);
  assert.deepEqual(parseAccepted("none"), []);
  assert.equal(buildAcceptedMarker([]), "");
  assert.deepEqual(parseAccepted("<!-- judo-pr-review-accepted zz <x> -->"), []);
});

test("parseSuggestion reads the suggestion block; empty block deletes", () => {
  assert.equal(parseSuggestion("**m** (strip)\n\n```suggestion\n\n```"), "");
  assert.equal(parseSuggestion("**r**\n\n```suggestion\nNew line.\n```"), "New line.");
  assert.equal(parseSuggestion("**no evidence found**: x"), null);
});

const th = (over: any = {}) => ({ isResolved: true, reviewId: "R1", path: "catalog/d.md", line: 4, comments: [{ author: ME, body: "b" }], ...over });

test("acceptedThreads: resolved, ours, last review, no reply", () => {
  const ts = [th(), th({ isResolved: false }), th({ reviewId: "R0" }), th({ comments: [{ author: ME, body: "b" }, { author: "c", body: "no" }] }), th({ comments: [{ author: "other", body: "b" }] })];
  assert.deepEqual(acceptedThreads(ts, "R1", ME), [ts[0]]);
});

test("applyEdits replaces and deletes lines bottom-up, skips duplicates and out-of-range", () => {
  const r = applyEdits("a\nb\nc\nd", [{ line: 2, replacement: "B" }, { line: 4, replacement: "" }, { line: 2, replacement: "X" }, { line: 9, replacement: "z" }]);
  assert.equal(r.text, "a\nB\nc");
  assert.deepEqual(r.applied.sort(), [2, 4]);
  assert.deepEqual(r.skipped.sort(), [2, 9]);
});

test("buildReview drops flags and verdicts on accepted lines; they do not block clean", () => {
  const b: any = base();
  b.flags = [{ claim_id: "c1", file: "catalog/d.md", flag: "measurement", action: "strip", excerpt: "Full build about 1:08 min on a mid-size application.", reason: "r" }];
  b.verdicts = [{ claim_id: "c1", verdict: "verify", statement: "s" }];
  assert.equal(buildReview(b).clean, false);
  const lines = FILE.split("\n");
  b.accepted = { keys: [lineKey("catalog/d.md", lines[3]), lineKey("catalog/d.md", lines[4])], applied: 0, asIs: 2 };
  const r = buildReview(b);
  assert.equal(r.comments.length, 0);
  assert.equal(r.clean, true);
  assert.deepEqual(parseAccepted(r.body).sort(), [...b.accepted.keys].sort());
  assert.equal(parseMarker(r.body), HEAD);
});

test("buildReview notes applied suggestions", () => {
  const b: any = base();
  b.accepted = { keys: ["0000000a"], applied: 3, asIs: 1, commit: "c".repeat(40) };
  assert.match(buildReview(b).body, /3 suggestion\(s\) applied in cccccc/);
});

test("evidence verdicts are red CAUTION alerts inline and counted in the review body; suggestion stays outside", () => {
  const b = base();
  b.verdicts = [
    { claim_id: "c1", verdict: "verify", statement: "line one\nline two" },
    { claim_id: "c1", verdict: "contradicted", statement: "s", citation: "r@abcdef1:p:1", correction: "c" },
  ];
  const r = buildReview(b);
  const v = r.comments.find((c) => /no evidence found/.test(c.body))!;
  assert.match(v.body, /^> \[!CAUTION\]\n> \*\*no evidence found\*\*: line one\n> line two/);
  assert.match(v.body, /\n\n> \[!CAUTION\]\n> \*\*contradicted by judo-ng\*\*/);
  assert.match(r.body, /> \[!CAUTION\]\n> \*\*1 platform claim\(s\) without evidence, 1 contradicted by judo-ng\.\*\*/);
});

test("generic flags are not alerts and add no CAUTION to the body", () => {
  const b = base();
  b.flags = [{ claim_id: "c1", file: "catalog/d.md", flag: "measurement", action: "strip", excerpt: "Full build about 1:08 min on a mid-size application.", reason: "r" }];
  const r = buildReview(b);
  assert.doesNotMatch(r.comments[0].body + r.body, /\[!CAUTION\]/);
});

// ---- replies: judged every run ----

test("a reply by someone else in any open thread of ours is our turn", () => {
  const threads = [
    { isResolved: false, reviewId: "R0", comments: [{ author: ME }, { author: "contrib" }] },
    { isResolved: false, reviewId: "R1", comments: [{ author: ME }] },
  ];
  assert.deepEqual(ourTurn(snap({ threads }), ME), { turn: true, reason: "new reply" });
  const answered = [{ isResolved: false, reviewId: "R0", comments: [{ author: ME }, { author: "contrib" }, { author: ME }] }, threads[1]];
  assert.equal(ourTurn(snap({ threads: answered }), ME).turn, false);
});

test("answeredThreads: ours, open, last word by someone else", () => {
  const t = (over: any) => ({ isResolved: false, reviewId: "R1", path: "p", line: 1, comments: [{ author: ME, body: "f" }], ...over });
  const ts = [
    t({ comments: [{ author: ME, body: "f" }, { author: "c", body: "it is generic" }] }),
    t({ isResolved: true, comments: [{ author: ME, body: "f" }, { author: "c", body: "x" }] }),
    t({ comments: [{ author: ME, body: "f" }, { author: "c", body: "x" }, { author: ME, body: "judged" }] }),
    t({ comments: [{ author: "c", body: "own thread" }, { author: "d", body: "x" }] }),
    t({}),
  ];
  assert.deepEqual(answeredThreads(ts, ME), [ts[0]]);
});

test("buildReview does not post a flag again on a line with an open thread of ours, but it still blocks", () => {
  const b: any = base();
  b.flags = [{ claim_id: "c1", file: "catalog/d.md", flag: "measurement", action: "strip", excerpt: "Full build about 1:08 min on a mid-size application.", reason: "r" }];
  b.open = [lineKey("catalog/d.md", FILE.split("\n")[3])];
  const r = buildReview(b);
  assert.equal(r.comments.length, 0);
  assert.equal(r.clean, false);
  assert.match(r.body, /1 flag\(s\) still open in earlier threads/);
});

// ---- evidence comments cover the fact-checked passage ----

const ENTRY = "---\ntitle: x\n---\n# Title\n\nGetter rule one.\nIt continues here.\n\nVariableResolver resolves the actor email.\n\n```\ncode\n```";
const entryBase = () => ({
  ...base(),
  files: new Map([["catalog/e.md", ENTRY]]),
  added: new Map([["catalog/e.md", new Set(ENTRY.split("\n").map((_, n) => n + 1))]]),
  claims: [{ id: "e1", kind: "entry", file: "catalog/e.md", heading: "" }],
});

test("paragraphRange: contiguous added prose around a line, stops at blanks, headings, fences and front matter", () => {
  const added = new Set(ENTRY.split("\n").map((_, n) => n + 1));
  assert.deepEqual(paragraphRange(ENTRY, 7, added), [6, 7]);
  assert.deepEqual(paragraphRange(ENTRY, 9, added), [9, 9]);
  assert.deepEqual(paragraphRange(ENTRY, 6, new Set([7])), null);
});

test("evidence verdict with an excerpt: multi-line comment over its paragraph, verify suggestion replaces the range", () => {
  const b: any = entryBase();
  b.verdicts = [
    { claim_id: "e1", verdict: "verify", statement: "s1", excerpt: "It continues here." },
    { claim_id: "e1", verdict: "verify", statement: "s2", excerpt: "VariableResolver resolves the actor email." },
  ];
  const r = buildReview(b);
  assert.equal(r.comments.length, 2);
  const [a, c] = r.comments.sort((x: any, y: any) => x.line - y.line);
  assert.deepEqual([a.start_line, a.line, a.start_side], [6, 7, "RIGHT"]);
  assert.match(a.body, /```suggestion\nGetter rule one\.\nIt continues here\. \*verify\*\n```/);
  assert.equal(c.line, 9);
  assert.equal(c.start_line, undefined);
});

test("evidence verdict without a usable excerpt never lands on front matter", () => {
  const b: any = entryBase();
  b.verdicts = [{ claim_id: "e1", verdict: "contradicted", statement: "s", citation: "r@abcdef1:p:1", excerpt: "not in the file" }];
  const r = buildReview(b);
  assert.ok(r.comments[0].line >= 6, `line ${r.comments[0].line}`);
});

test("applyEdits replaces a line range", () => {
  const r = applyEdits("a\nb\nc\nd", [{ start: 2, line: 3, replacement: "X" }]);
  assert.equal(r.text, "a\nX\nd");
  assert.deepEqual(r.applied, [3]);
});

test("parseRulings keeps one well-formed ruling per known thread; bad citations are dropped", () => {
  const text = [
    '{"thread_id":"T1","resolved":true,"reason":"confirmed","citation":"judo-x@abcdef1:docs/a.md#B"}',
    '{"thread_id":"T2","resolved":false,"reason":"no","citation":"see my reply"}',
    '{"thread_id":"T9","resolved":true,"reason":"unknown thread"}',
    '{"thread_id":"T1","resolved":false,"reason":"second ruling ignored"}',
    'not json',
    '{"thread_id":"T3","resolved":"yes","reason":"bad type"}',
  ].join("\n");
  const r = parseRulings(text, new Set(["T1", "T2", "T3"]));
  assert.deepEqual([...r.keys()], ["T1", "T2"]);
  assert.equal(r.get("T1")!.citation, "judo-x@abcdef1:docs/a.md#B");
  assert.equal(r.get("T2")!.citation, null);
});

test("a thread the flow superseded (minimized) is never an acceptance", () => {
  const t = { isResolved: true, reviewId: "R1", path: "p", line: 1, comments: [{ author: ME, body: "b", minimized: true }] };
  assert.deepEqual(acceptedThreads([t], "R1", ME), []);
});


// ---- every comment says how to resolve it ----

test("no-evidence comment explains how to resolve: cite (with the search command), verify via the suggestion, or remove", () => {
  const b: any = base();
  b.verdicts = [{ claim_id: "c1", verdict: "verify", statement: "s", searched: "build module order" }];
  const body = buildReview(b).comments[0].body;
  assert.match(body, /\*\*How to resolve\*\*/);
  assert.match(body, /judo-ng search "build module order"/);
  assert.match(body, /repo@sha:path#heading/);
  assert.match(body, /\*Commit suggestion\* .*resolve this thread/);
  assert.match(body, /project's own docs/);
});

test("contradicted comment gives the correction and how to disagree", () => {
  const b: any = base();
  b.verdicts = [{ claim_id: "c1", verdict: "contradicted", statement: "s", citation: "r@abcdef1:p:1", correction: "It runs last." }];
  const body = buildReview(b).comments[0].body;
  assert.match(body, /Change the text to: It runs last\. \(`r@abcdef1:p:1`\)/);
  assert.match(body, /reply here with the judo-ng doc or code/);
});

test("generic flag: with a suggestion 'commit or resolve', without one 'edit'; each kind's help appears once", () => {
  const b: any = base();
  b.flags = [{ claim_id: "c1", file: "catalog/d.md", flag: "measurement", action: "strip", excerpt: "Full build about 1:08 min on a mid-size application.", reason: "r" }];
  let body = buildReview(b).comments[0].body;
  assert.match(body, /\*Commit suggestion\* or resolve this thread/);
  b.flags = [
    { claim_id: "c1", file: "catalog/d.md", flag: "measurement", action: "strip", excerpt: "1:08 min", reason: "r" },
    { claim_id: "c1", file: "catalog/d.md", flag: "measurement", action: "strip", excerpt: "mid-size application", reason: "r" },
  ];
  body = buildReview(b).comments[0].body;
  assert.match(body, /Edit the line/);
  assert.equal(body.match(/Edit the line/g)!.length, 1);
  assert.match(body, /resolving keeps the text unchanged/);
});

test("ownOnlyThreads: threads with only our comments (resolved or not) are deleted; conversations and the kept review stay", () => {
  const t = (over: any) => ({ isResolved: false, reviewId: "R1", path: "p", line: 1, comments: [{ author: ME, body: "b" }], ...over });
  const ts = [
    t({}),
    t({ isResolved: true }),
    t({ comments: [{ author: ME, body: "b", minimized: true }] }),
    t({ comments: [{ author: ME, body: "b" }, { author: "c", body: "r" }, { author: ME, body: "ruling" }] }),
    t({ comments: [{ author: "c", body: "own" }] }),
    t({ reviewId: "R9" }),
  ];
  assert.deepEqual(ownOnlyThreads(ts, ME, "R9"), [ts[0], ts[1], ts[2]]);
});
