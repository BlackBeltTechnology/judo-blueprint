---
title: Transformation Pipeline
description: The JUDO transformation pipeline from ESM to PSM, ASM, RDBMS and Liquibase, server versus client regeneration, in-memory CLI state and the git-restore hazard.
aliases: [transform model, save or discard model changes, git restore model hazard, derived models generation, transformation layers, regenerate frontend model]
keywords: [transform, transform --load, save, discard --force, discard --derived, git restore, git stash, cli-generated, judo.sh build, PersistenceThread, .dirty, judo-pipeline-maven-plugin, pipeline.yaml]
tags: [domain:model, layer:model, status:platform]
---

# Transformation Pipeline

The JUDO platform turns the developer-authored **ESM** (Entity State Model) into runtime-ready artifacts through a sequence of model-to-model transformations. This document describes the pipeline as a **platform concept** — what each stage produces, when it runs, and what state lives where.

## Pipeline shape

```
                                                  ┌────► Measure
                                                  │
ESM ──[esm2psm]──► PSM ──[psm2asm]──► ASM ──[asm2expression]──► Expression
                                       │
                                       ├──[asm2script]──► Script ──[script2operation]──► Operation
                                       │
                                       ├──[asm2rdbms]──► RDBMS ──[rdbms2liquibase]──► Liquibase
                                       │
                                       └──[asm2keycloak]──► Keycloak
```

## Layer meanings

| Layer | What it represents | Authored or derived |
|---|---|---|
| **ESM** (Entity State Model) | The single source of truth: entities, attributes, relations, transfer objects, actors, access points, operations, UI definitions. Platform-independent. | **Authored** by developers (via the CLI). |
| **PSM** (Platform-Specific Model) | Resolved inheritance hierarchies, transfer object structures, and platform mappings. The bridge layer. | Derived. |
| **ASM** (Application-Specific Model) | EMF/Ecore runtime structures: EClasses, EPackages, query expressions, scripted operations. | Derived. |
| **RDBMS** | Database schema model: tables, columns, foreign keys, indexes. Dialect-specific (PostgreSQL, HSQLDB). | Derived. |
| **Measure** | Units of measure and derived units extracted from the model. | Derived. |
| **Expression** | Compiled query and derivation expressions. | Derived. |
| **Script** / **Operation** | Operation-level metamodels driving runtime behaviour. | Derived. |
| **Keycloak** | Realm, client, and role mappings derived from access points. | Derived. |
| **Liquibase** | Database migration changesets generated from the RDBMS schema. | Derived. |

The **only** layer ever edited is ESM. Every other layer is regenerated.

## Where derived models live

Server-side derived models are written to:

```
application/model/target/cli-generated/
  ├── <app>-esm.model
  ├── <app>-psm.model
  ├── <app>-asm.model
  ├── <app>-rdbms_postgresql.model
  ├── <app>-measure.model
  ├── <app>-expression.model
  ├── <app>-esm2psm.model         (trace)
  ├── <app>-psm2asm.model         (trace)
  └── <app>-asm2rdbms_*.model     (trace)
```

The `*2*.model` files are **trace models** — they record which derived element came from which source element. The platform's traceability mechanism uses these. See [xmi-id-traceability.md](xmi-id-traceability.md).

## Server-side vs client-side regeneration

The pipeline is split across two execution contexts:

| | Server-side pipeline | Client-side pipeline |
|---|---|---|
| **Trigger** | CLI `transform` command | `./judo.sh build -f` (frontend full build) |
| **Maven plugin** | `judo-tatami-workflow-maven-plugin` | `judo-tatami-client-workflow-maven-plugin` |
| **Defined in** | `application/model/pom.xml` | `application/frontend-react/model/pom.xml` |
| **Reads** | `model/<app>.model` | `model/<app>.model` |
| **Produces** | PSM, ASM, RDBMS, Measure, Expression, Script, Operation, Keycloak, Liquibase (and, from the CLI, an ESM→UI model) | UI model + regenerated React code |
| **Includes UI?** | The CLI `transform` also runs esm2ui (`<app>-ui.model`; skip with `--skip esm2ui`), but this is not the build's client pipeline | **Yes** |

This split has a consequence: **the CLI-generated UI model is not the build's UI model.** The CLI `transform` runs esm2ui on the in-memory ESM and writes `<app>-ui.model` into `cli-generated/`, but the React code is generated only by the client-side build. After any ESM change that affects forms, tables, views, menu items, or actor UI scaffolding, `./judo.sh build -f` must run before the generated frontend reflects it.

### Build with the YAML pipeline

An application that builds with the YAML pipeline (`judo-pipeline-maven-plugin`, see [generator plugins](../deployment/generator-plugins.md#yaml-pipeline-plugin-judo-pipeline-maven-plugin-goal-execute)) has no client-side pipeline. One run in `application/model` builds every model, the UI model included, into `application/model/target/generated-resources/model`:

| | Build (YAML pipeline) | CLI `transform` |
|---|---|---|
| **Runs** | `judo-pipeline-maven-plugin:execute`, configured by `application/model/pipeline.yaml` | the CLI's own transformation of the in-memory ESM |
| **Writes** | PSM, ASM, RDBMS, Measure, Expression, Script, Operation, Keycloak, Liquibase **and** `<app>-ui.model` / `<app>-ui.json` | `cli-generated/` |
| **Includes UI?** | **Yes** | esm2ui into `cli-generated/` only |

- `frontend-react/model` and `e2e/model` transform nothing: they copy `<app>-ui.model` and `<app>-ui.json` from the pipeline output (`maven-resources-plugin`), ordered in the reactor by a dependency on the model module.
- The backend model bundle must not ship the UI files: `Include-Resource` `/model=${basedir}/target/generated-resources/model;filter:=!*-ui.*`.
- The React, TypeScript REST and e2e code generators can run in the same pipeline (`generators:`). With 1.1.0.20261128_044353_603b8be0_develop, the template's frontend-only build (`./judo.sh build -f`) installs only `frontend-react`, which then copies a stale UI model; an application on the pipeline must install the model module first.
- As observed with 1.1.0.20261128_044353_603b8be0_develop, CLI `transform` does not refresh the build's UI model. After a UI-affecting ESM change, a build that runs the model module must run before the UI model and the generated frontend are current.

## In-memory state model

The CLI keeps the loaded model in memory and tracks edits separately from disk:

```
                ┌────────────────────────────────┐
                │      In-memory ESM state       │
                │  (clean | dirty after mutation)│
                └────────────────┬───────────────┘
                                 │
        ┌────────────────────────┼────────────────────────┐
        │                        │                        │
        ▼                        ▼                        ▼
   ┌─────────┐             ┌──────────┐             ┌──────────┐
   │  save   │             │ discard  │             │transform │
   │         │             │ --force  │             │ --load   │
   │ writes  │             │          │             │          │
   │ to disk │             │ rolls    │             │ uses     │
   │         │             │ back to  │             │ in-memory│
   │ clears  │             │ disk     │             │ ESM      │
   │ dirty   │             │          │             │ (dirty   │
   │ flag    │             │ clears   │             │  is OK)  │
   └─────────┘             │ dirty    │             └──────────┘
                           │ flag     │
                           └──────────┘
```

A hidden side-item file next to the ESM, named `.<file-name>.dirty` (for example `.<app>.model.dirty`), holds the pending in-memory edits; the server writes it about every 500 ms (`PersistenceThread`). Further sidecars (`.base`, `.intent`) record the file the edits were made against. **Dirty state survives server restarts** — until a `save` or `discard --force` runs, the dirty edits remain.

## Save / discard / transform-load — when to use which

| Goal | Approach | Why |
|---|---|---|
| Try a mutation, see derived effects, decide whether to keep | `transform --load`, then query the derived models | Transforms from the dirty in-memory ESM and loads the result, without persisting the ESM to disk. The fast feedback loop. |
| Persist a verified mutation | `save` | Only after `transform --load` succeeded and queries confirmed the result. |
| Roll back unwanted in-memory mutations | `discard --force` | Reverts in-memory ESM to the on-disk file. |
| Reset derived models to the official Maven build output | `discard --derived --force` | Drops the CLI's `cli-generated/` outputs and re-syncs to whatever the last Maven build produced. |
| Faster iteration during development | `transform --skip rdbms,liquibase --load` | Skip the heavy database-related stages when only iterating on entity / transfer object shape. |

## The git-restore hazard

A CLI `save` writes the `.model` file to disk but does **not** make a git commit. Any subsequent `git restore model/<app>.model` (or `git checkout HEAD -- model/...`, or `git stash` touching the model path) silently overwrites the saved file with the last committed version, destroying every prior `save`.

Two safe disciplines:

1. **Commit per stage.** Run `git add model && git commit` immediately after every `save` so version control is the durable backstop.
2. **Backup before risky git ops.** Copy the model file to a `.bak` before any `git restore` / `git checkout` / `git stash` that touches the model path.

## Why transform exists alongside the build

`./judo.sh build` runs the same server-side pipeline (and the client-side pipeline, and Maven compilation, and Liquibase migrations). So why does the CLI also expose `transform`?

Because `transform` operates on the **in-memory dirty ESM**, while `./judo.sh build` operates only on the **on-disk saved ESM**. The CLI's transform-load-query loop lets the assistant verify a change is correct **before** committing it to disk and triggering a multi-minute build. The build is still the final authority — it compiles Java, generates React bundles, runs Liquibase migrations. `transform --load` is the fast feedback loop on the model layer alone.

## See also

- [JUDO Model CLI](judo-cli.md) — the tool that drives the pipeline.
- [XMI ID Traceability](xmi-id-traceability.md) — how trace models thread element identity across layers.
