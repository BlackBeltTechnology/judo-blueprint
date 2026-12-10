// Shared helpers for the judo:pr-review code handlers (not a node).
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

export interface RunResult { ok: boolean; code: number; out: string; err: string }

/** Run a command; uses the dashboard tool registry for registered tools (git), else child_process. Never throws. */
export async function run(cmd: string, args: string[], cwd: string, signal?: AbortSignal, timeoutMs = 1_800_000): Promise<RunResult> {
  const tools = (globalThis as any)[Symbol.for("pi-dashboard.flow-tools")];
  if (tools && !cmd.includes("/") && tools.has?.(cmd)) {
    const r = await tools.run(cmd, args, { cwd, signal, timeoutMs });
    return { ok: r.ok, code: r.code, out: r.stdout ?? "", err: r.stderr ?? "" };
  }
  return new Promise((res) => {
    execFile(cmd, args, { cwd, signal, timeout: timeoutMs, maxBuffer: 256 * 1024 * 1024 }, (e, so, se) =>
      res({ ok: !e, code: e ? Number((e as any).code ?? 1) || 1 : 0, out: String(so ?? ""), err: String(se ?? "") }));
  });
}

export async function git(args: string[], cwd: string, signal?: AbortSignal): Promise<RunResult> {
  return run("git", args, cwd, signal, 600_000);
}

/** gh through the tool registry when present (GH_TOKEN in the environment wins over the keyring login). Never logs the token. */
export async function gh(args: string[], cwd: string, signal?: AbortSignal): Promise<RunResult> {
  return run("gh", args, cwd, signal, 300_000);
}

/** gh that prints JSON; tolerates a non-zero exit when JSON was printed (gh pr checks exits 8 on pending). */
export async function ghJson<T = any>(args: string[], cwd: string, signal?: AbortSignal): Promise<T> {
  const r = await gh(args, cwd, signal);
  if (!r.out.trim()) throw new Error(`gh ${args.slice(0, 3).join(" ")} failed (exit ${r.code}): ${r.err.slice(-300)}`);
  return JSON.parse(r.out) as T;
}

export const SCRIPTS = "skills/judo-catalog-maintain/scripts";
export const RUN_ROOT = "target/pr-review";
export const REGISTRY = ".pi/skills/judo-catalog-maintain/references/PROJECTS.md";
export const BASE = "origin/develop";
export const inScope = (p: string) => p.startsWith("catalog/") || p === REGISTRY;

export function abs(cwd: string, p: string): string { return resolve(cwd, p); }

export function readJsonl(p: string): any[] {
  if (!existsSync(p)) return [];
  return readFileSync(p, "utf8").split("\n").filter((l) => l.trim()).flatMap((l) => {
    try { return [JSON.parse(l)]; } catch { return []; }
  });
}

export function writeJsonl(p: string, rows: any[]): void {
  writeFileSync(p, rows.map((r) => JSON.stringify(r) + "\n").join(""));
}

export function readText(p: string): string { return existsSync(p) ? readFileSync(p, "utf8") : ""; }

export function ensureDir(p: string): void { mkdirSync(p, { recursive: true }); }

export function cacheDir(cwd: string): string { return resolve(cwd, process.env.JUDO_NG_CACHE || "target/judo-ng"); }

export { join };
