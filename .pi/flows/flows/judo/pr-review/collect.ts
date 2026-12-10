import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { readdirSync, writeFileSync } from "node:fs";
import { abs, join, readJsonl, readText, writeJsonl } from "./lib";

type Branch = "ok" | "redo";
interface Input { run_dir: string; round: string; verdicts_a: string; verdicts_b: string; flags: string; redo: string }
interface Output { verdicts_path: string; missing_count: string }

const VERDICTS = new Set(["supported", "contradicted", "verify"]);
const CITE = /^[\w.-]+@[0-9a-f]{7,40}:\S+?(#.+|:\d+(-\d+)?)$/;
const MAX_REDO = 2;

export function wellFormed(v: any): boolean {
  if (!v || typeof v.claim_id !== "string" || !VERDICTS.has(v.verdict)) return false;
  if (v.verdict === "verify") return true;
  if (v.citation == null) return v.verdict === "supported" && /no platform statement/i.test(String(v.note ?? ""));
  return CITE.test(String(v.citation).trim());
}

/** Agents return JSONL as outputs; the flow, not the agent, writes the files. Non-JSON lines are dropped. */
export function storeJsonl(path: string, text: unknown): number {
  const rows = String(text ?? "").split("\n").map((l) => l.trim()).filter((l) => l.startsWith("{")).flatMap((l) => {
    try { return [JSON.parse(l)]; } catch { return []; }
  });
  writeJsonl(path, rows);
  return rows.length;
}

/** Every claim needs at least one well-formed verdict; after MAX_REDO rounds the rest are reported as not judged.
 *  The redo count is kept per PR in its run dir: flow loop counters are run-wide, so they cannot bound a per-PR loop. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<{ branch: Branch } & Output> {
  const dir = abs(ctx.cwd, input.run_dir);
  const counter = join(dir, "redo-count");
  const iter = input.round === "redo" ? (Number(readText(counter)) || 0) + 1 : 0;
  writeFileSync(counter, String(iter));
  const stored = [
    storeJsonl(join(dir, "verdicts-a.jsonl"), input.verdicts_a),
    storeJsonl(join(dir, "verdicts-b.jsonl"), input.verdicts_b),
    storeJsonl(join(dir, "generic.jsonl"), input.flags),
  ];
  if (iter > 0) stored.push(storeJsonl(join(dir, `verdicts-redo-${iter}.jsonl`), input.redo));
  ctx.logger(`stored verdict/flag lines: ${stored.join(", ")}`);
  const claims = readJsonl(join(dir, "claims.jsonl"));
  const files = readdirSync(dir).filter((f) => /^verdicts-.*\.jsonl$/.test(f)).sort();
  const rows = files.flatMap((f) => readJsonl(join(dir, f)));
  const good = rows.filter(wellFormed);
  const bad = rows.length - good.length;
  const have = new Set(good.map((v) => v.claim_id));
  const missing = claims.filter((c) => !have.has(c.id));
  const iteration = iter;
  if (missing.length && iteration < MAX_REDO) {
    writeJsonl(join(dir, "missing.jsonl"), missing);
    ctx.setSummary(`${missing.length}/${claims.length} claims without a well-formed verdict (${bad} malformed lines); redo`);
    return { branch: "redo", verdicts_path: `${input.run_dir}/verdicts.jsonl`, missing_count: String(missing.length) };
  }
  const final = good.concat(missing.map((c) => ({
    claim_id: c.id, statement: c.heading || c.file, verdict: "verify", citation: null, correction: null,
    note: `not judged: no well-formed verdict after ${iteration + 1} attempts`,
  })));
  writeJsonl(join(dir, "verdicts.jsonl"), final);
  const count = (k: string) => final.filter((v) => v.verdict === k).length;
  ctx.setSummary(`${claims.length} claims: ${count("supported")} supported, ${count("contradicted")} contradicted, ${count("verify")} verify statements`);
  return { branch: "ok", verdicts_path: `${input.run_dir}/verdicts.jsonl`, missing_count: String(missing.length) };
}
