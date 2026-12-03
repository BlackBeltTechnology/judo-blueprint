# Settle findings that were left open (no open status)

Use for every item still `open` after a research pass. Replace part-N, out-N and /tmp/ovN with the agent's own names. One agent per 3–7 items.

---

Working directory: the judo-blueprint repository root. Edit no catalog file; write only your output file and scratch files under /tmp.

Input: <WORK>/part-N.jsonl. Each item was left OPEN twice. `why_left_open` is the earlier excuse. Your job is to SETTLE each item. "Needs a running app" and "not in source" are not accepted: the framework is entirely in judo-ng.

Routes, use as many as needed (no lookup limit):
1. Code: judo-ng through `skills/judo-catalog-maintain/scripts/judo-ng` (read-only, never pulled whole; the parent ran `judo-ng sync`): `judo-ng search "<terms>"` over the docs of every subrepo first (`[plan]` hits are pointers, not evidence), then `judo-ng fetch <repo> <rev> <path|symbol>` for only the code file a hit names; cite `repo@sha:path#heading` or `repo@sha:path:line`. Trace the full chain: ESM metamodel (models__judo-meta-esm), transformations (runtime__judo-tatami-*: esm2psm, psm2asm, esm2ui, asm2rdbms), generators and templates (template__*/**/*.hbs, including judo-ui-react-template), runtime (dispatcher, DAO, security, validation), maven plugins, and judo.sh.hbs.
2. Reproduce: copy tests/fixtures/Sandbox.model to /tmp/ovN/, then use java -jar target/judo-cli.jar -m /tmp/ovN/Sandbox.model (create, update, validate --strict, transform -o /tmp/ovN/out, fill, ...). Inspect the derived models (PSM, ASM, UI XMI) to see what the generator gets. Never touch a repo model or the webshop.
3. App evidence (optional): a generated application at `$JUDO_APP_DIR` (read-only), when set: its generated sources (application/frontend-react/**, application/app/**), logs and model show what the generator really produced.

For EVERY item write one JSON line to <WORK>/out-N.jsonl:
{"work":..,"id":..,"status":"proposed|already-correct|rejected|not-platform","file":"catalog/<path>.md","heading":..,"replaces":"<exact current sentence or empty>","proposed":"<exact new text>","evidence":"<repo>/<path>:<line> | cli:<command and result> | app:<path>"}
- Generic wording only: no project, client or domain names; use <app>, <Entity>, <Actor>.
- If the code shows a platform bug, that is a settled fact. Document it as a known issue with the evidence and the workaround.
- There is NO open status. Everything about the framework is in judo-ng: the metamodel, transformations, generators, templates, runtime, plugins and judo.sh. Every item can be settled from that code. Keep tracing until you find the answer.
kb_search to find catalog sections; read short files whole. Reply with counts per status.
