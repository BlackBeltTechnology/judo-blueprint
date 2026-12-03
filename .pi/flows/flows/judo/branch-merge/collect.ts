import type { CodeNodeContext } from "@blackbelt-technology/pi-flows";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { abs, join, readJsonl, writeJsonl } from "./lib";

type Branch = "ok" | "redo";
interface Input { run_dir: string; iteration: string }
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

/** Every claim needs at least one well-formed verdict; after MAX_REDO rounds the rest become verify. */
export default async function (input: Input, ctx: CodeNodeContext): Promise<{ branch: Branch } & Output> {
  const dir = abs(ctx.cwd, input.run_dir);
  const claims = readJsonl(join(dir, "claims.jsonl"));
  const files = readdirSync(dir).filter((f) => /^verdicts-.*\.jsonl$/.test(f)).sort();
  const rows = files.flatMap((f) => readJsonl(join(dir, f)));
  const good = rows.filter(wellFormed);
  const bad = rows.length - good.length;
  const have = new Set(good.map((v) => v.claim_id));
  const missing = claims.filter((c) => !have.has(c.id));
  const iteration = Number(input.iteration) || 0;
  if (!existsSync(join(dir, "generic.jsonl"))) writeFileSync(join(dir, "generic.jsonl"), "");
  if (missing.length && iteration < MAX_REDO) {
    writeJsonl(join(dir, "missing.jsonl"), missing);
    ctx.setSummary(`${missing.length}/${claims.length} claims without a well-formed verdict (${bad} malformed lines); redo`);
    return { branch: "redo", verdicts_path: `${input.run_dir}/verdicts.jsonl`, missing_count: String(missing.length) };
  }
  const final = good.concat(missing.map((c) => ({
    claim_id: c.id, statement: c.heading || c.file, verdict: "verify", citation: null, correction: null,
    note: `no well-formed verdict after ${iteration + 1} attempts`,
  })));
  writeJsonl(join(dir, "verdicts.jsonl"), final);
  const count = (k: string) => final.filter((v) => v.verdict === k).length;
  ctx.setSummary(`${claims.length} claims: ${count("supported")} supported, ${count("contradicted")} contradicted, ${count("verify")} verify statements`);
  return { branch: "ok", verdicts_path: `${input.run_dir}/verdicts.jsonl`, missing_count: String(missing.length) };
}
