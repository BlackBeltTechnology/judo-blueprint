---
id: yaml-pipeline-single-model-build
title: One YAML Pipeline Builds Every Model and Runs the Generators
description: "Replace the per-module tatami workflow and generator plugin executions with one judo-pipeline-maven-plugin run in the model module, configured by pipeline.yaml: every model incl. the UI model built once, the UI model modules only copy it, generators moved into the YAML, edited POMs protected by .generator-ignore."
aliases: [yaml pipeline, pipeline.yaml, single model build, move generators into the pipeline, tatami pipeline migration]
keywords: [judo-pipeline-maven-plugin, judo-tatami-pipeline, pipeline.yaml, execute, judo-tatami-workflow-maven-plugin, judo-tatami-client-workflow-maven-plugin, generators, targetDirectory, parameterFiles, classpath, pipeline.validateModels, pipeline.validateChecksum, Include-Resource, generator-ignore]
tags: ["domain:project", "layer:backend", "project:rackinspect", "status:single-project"]
category: build
status: single-project
projects: [rackinspect]
evidence: ["rackinspect:application/model/pipeline.yaml", "rackinspect:application/model/pom.xml", "rackinspect:application/.generator-ignore", "rackinspect:judo.sh"]
alternatives: []
first_seen: 2026-12-01
last_updated: 2026-12-01
---
## Intent

The generated project builds its models with several Maven plugins spread over the reactor: a tatami workflow in the model module for the server-side models, a client workflow in each UI model module (frontend, e2e) that builds the UI model again, and a `generate` execution in every code module. Move all of it into one `judo-pipeline-maven-plugin` run in the model module, configured by one `pipeline.yaml`, so every model is built once and the build configuration is in one readable file.

## Practice

### Platform base

The plugin, its YAML keys, its property resolution and its generator keys are described in [generator plugins](../../agent-docs/deployment/generator-plugins.md#yaml-pipeline-plugin-judo-pipeline-maven-plugin-goal-execute); the resulting model layout in [transformation pipeline](../../agent-docs/model/transformation-pipeline.md#build-with-the-yaml-pipeline). The project template still generates the per-module plugins, so the switch is a project-level change that edits generated POMs.

### Practice notes: model module

- One `execute` execution in the model module replaces the tatami workflow execution; its `config` points at `pipeline.yaml` next to the POM, `destination` stays the folder the server-side models were written to before.
- The model POM defines the pipeline plugin version and every property the YAML needs that the generated application POM does not emit (template versions, node and pnpm versions, node install folder).
- Alias properties make the build script's switches work: `pipeline.validateModels` = `${validateModels}` and `pipeline.validateChecksum` = `${validateChecksum}`, and the YAML uses the aliases.
- The backend model bundle excludes the UI files from its `Include-Resource` (`;filter:=!*-ui.*`).

### Practice notes: UI model modules

The frontend and e2e model modules no longer transform: each copies `<app>-ui.model` and `<app>-ui.json` from the model module's output with `maven-resources-plugin`, and declares a dependency on the model module so the reactor builds that first. The build script's frontend-only mode installs the model module before the frontend.

### Practice notes: generators

- One `generators:` entry per former `generate` execution, named after it, with a comment that names the module and execution it replaces.
- Keep each `targetDirectory` exactly the old destination (`../<module>/...`), so the folder's `.generator-ignore` and `.generated-files-*` keep working; the module POMs keep their `checksum`, `resetChecksum` and `synchronizeGitignore` executions.
- Copy the template parameters one to one, list the module's `generator-parameter.properties` under `parameterFiles`, add helper-only artifacts under `classpath`, and drop override folders that do not exist.

### Practice notes: protect the edited files

List every edited generated file in the application-level `.generator-ignore`, grouped under a comment that says why: the model POM, the two UI model POMs, the code module POMs whose `generate` moved, and the build script. Otherwise the next regeneration restores the per-module plugins.

### Verify the switch

Diff the pipeline output against the old build for the same model before deleting anything: the same model files in the same folders, the same generated sources (only template-version headers may differ), and a full build with the checksum check on.

## Rationale

- The UI model is built once instead of once per UI model module, and every model comes from one configuration with one engine and one validation setting.
- The configuration is a short commented YAML file instead of XML in about ten POMs.
- With a current pipeline build the whole model module (transformations and seven generators) took about 20 s on a mid-size application; moving the UI generators back to their modules gave no gain, so all generators stay in the YAML.
- Cost: the edited POMs leave the template's regeneration path and must be merged by hand on template updates; the pipeline has no UI validation; a generator checksum failure now stops the build in its first module; downstream modules wait for every generator.

## Example

One project: `pipeline.yaml` with eleven stages, Zeta validation behind the alias property, the rdbms naming properties, and seven generators (four PSM: sdk, internal, rest, app; three UI: React, TypeScript REST, Playwright e2e), each with a comment naming the replaced execution. The application-level `.generator-ignore` lists the model POM, both UI model POMs and six code module POMs under two comment headers.

```mermaid
flowchart LR
  subgraph Before["Before: one plugin per module"]
    M1["model: tatami workflow"] --> S1["sdk / internal / rest / app: generate + compile"]
    E1["frontend model: client workflow"] --> F1["frontend: generate + build"]
    E2["e2e model: client workflow"] --> T1["e2e: generate"]
  end
  subgraph After["After: one YAML pipeline"]
    P["model: pipeline.yaml (all models + all generators)"] --> S2["sdk / internal / rest / app: compile"]
    P --> C1["frontend model: copy UI model"] --> F2["frontend: build"]
    P --> C2["e2e model: copy UI model"] --> T2["e2e"]
  end
```

## When to avoid

- A project that regenerates its POMs from the template often and cannot afford hand merges: wait until the template ships the pipeline.
- A pipeline build older than the one the platform docs name as working: earlier builds wrote no model files.
- A project that relies on UI model validation in the build.

## Related

- [[generator-ignore-config-protection]] — the edited POMs and the build script are protected the same way
- [[karaf-customization-via-fragments]] — prefer fragments where a slot exists; the plugin swap has none
