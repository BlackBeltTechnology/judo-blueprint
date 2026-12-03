# generator-plugins.md — index

Pull-only condensed map. Source: catalog/agent-docs/deployment/generator-plugins.md.

## Raw Generation Flags
- `./judo.sh generate` = Maven `compile` with `-DgenerateRoot=true -DgenerateApplication=true -DskipApplicationBuild=true`; version update adds `-DupdateJudoVersions=true`.
- New project: `create-judo-project` goal of `judo-version-updater-maven-plugin`. Backend start: `clean install` in `application/karaf-offline` with `-DrunKaraf=true`.

## ESM Generator Plugin (`judo-esm-generator-maven-plugin`)
- Goals: `generate`, `create`, `checksum`, `clean`, `resetChecksum`, `synchronizeGitignore`.
- `generate` needs `esm`, `destination`, `uris`; `type` defaults to `fullstack-project`; an empty `actors` list generates all actors.

## UI Generator Plugin (`judo-ui-generator-maven-plugin`)
- Checksums in `.generated-files` (`path,md5`); `clean` deletes only files whose MD5 still matches, so hand edits survive.
- `.gitignore` block `# JUDO GENERATOR BLOCK START/END`; a START without END drops the rest of the file (known issue).

## Surviving Regeneration: checksum ignore and normalisation
- `.generator-checksum-ignore` forces overwrite of matching files; `.generator-ignore` keeps a file under manual control.
- Whitespace-tolerant comparison via `fileNormalizers` (default `auto`); `normalizeContent=false` disables it.
- Normalisers hide edits: tab removal joins words (`public<TAB>class` becomes `publicclass`); the `json` preset ignores spaces inside strings.
- `.generator-ignore` has no `!` negation; any matching `.generator-ignore` up the tree excludes the file, and a child cannot override a parent.

## YAML Pipeline Plugin (`judo-pipeline-maven-plugin`, goal `execute`)
- One `execute` in the model module (`generate-resources`): `config` (YAML path), `esm`, `modelVersion`, `destination`. Replaces the tatami workflow, both client workflows and (with `generators:`) every module `generate`; edited POMs go into `.generator-ignore`. Observed on `1.1.0.20261128_044353_603b8be0_develop`; the template generates the per-module plugins there. *verify*
- YAML: `engine`, `parallel`, `stages` (list of `- name: <stage>` objects with `enabled`; `asm2rdbms` has `dialects` as a list of `- name:`; names: `esm2psm`, `psm2asm`, `psm2measure`, `asm2expression`, `asm2query`, `asm2keycloak`, `asm2script`, `script2operation`, `asm2rdbms` + `dialects`, `rdbms2liquibase`, `esm2ui`), `validation` (`enabled`, `framework: zeta`), `properties` (rdbms*), `generators`.
- Validates ESM/PSM/ASM/expression, **no UI validation** *verify*; `-DdialectList` ignored; `useCache` has no equivalent *verify*. UI model lands in `destination`; UI model modules only copy it.
- `${...}` reads raw POM properties, so `-DvalidateModels=false` / `-DvalidateChecksum=false` need alias properties (`pipeline.validateModels=${validateModels}`) used in the YAML. Template params once taken from module POMs (`pnpm-version`, node, template versions) must be model-POM properties.
- Generator keys: `name`, `engine` (`psm`|`ui`), `type`, `uris` (last wins), `classpath` (helpers only), `scanPackages`, `contextAccessor`, `applications`, `targetDirectory`, `templateParameters`, `parameterFiles`, `validateChecksum`.
- Moving a `generate`: paths relative to the model module (`../<module>/...`); keep `targetDirectory` = old destination; module POMs keep `checksum`/`resetChecksum`/`synchronizeGitignore`; a missing `uris` folder fails the run; helpers from a shared plugin realm (`OperationHelper` in sdk-core `operation`) go under `classpath:`; `generator-parameter.properties` must be in `parameterFiles:`; `Yaml file not defined` warning is harmless.
- Transforms run in dependent phases (parallel inside a phase); generators start when their input model exists and log `generator <name> timing`. Downstream modules wait for the whole model module. A generator checksum failure now stops the build in the model module.
- `1.1.0.20261109_220836_a3279ec7_develop`: no files written, `$MODEL_VERSION_PLACEHOLDER$` not replaced, UI model not saved; fixed by `20261128`. *verify*

## Tatami Workflow Plugins
- Client `default-workflow`: `saveModels` and `validateModels` default `false`; models are saved only with `saveModels=true` or on failure.
- Client: `overrides` and `additionalFiles` are accepted but have no effect; an unreadable `mvn:` artifact gives an NPE; EMF save errors are swallowed (`catchError=true`).
- Multi-dialect JSL builds: the Liquibase step may take another dialect's `LiquibaseModel`; check each changelog.
- JSL `default-model-workflow`: `dialects` default `postgresql,hsqldb`, `transformationMode` `ETL` (set `ZETA` for Zeta; the ESM client workflow already defaults to `ZETA`), `saveModels` `true`; column length key is `rdbmsColumnMaxNameSize`.
- JSL `generator-maven-plugin`: more than one root model with empty `modelNames` fails with `Multiple root model`.
- RDBMS prefixes `T_`, `C_`, `FK_`, `FK_INV_`, `J_` (configurable; `-` suppresses).
- Known issue: bidirectional many-to-many with both ends named the same → two junction tables, each with one `C_<NAME>` FK and no `ID` PK (`<= 0` in ETL vs `< 0` in EOL). Workaround: give the two ends different names.
- Known issue: non-actor templates get only the default Handlebars context; per-element template-context values are not passed (`JslDslGenerator.java:226` vs `:197`; same in ESM/PSM generators). Workaround: check generated output; do not rely on template-context variables there.
- Empty column prefix: attributes `id`, `type`, `version` become `DOMAIN_ID`, `DOMAIN_TYPE`, `DOMAIN_VERSION`.
- Tatami workflow: `esm`/`psm`/`asm` are Strings; `useCache` is false unless set in the POM; `destination` has no default but is required (`mkdirs`); `<asm>`/`<measure>` need `psm2AsmTrace`/`psm2MeasureTrace`; ESM/PSM need `esmModelFile`/`psmModelFile` without a generator; an ESM save failure can be silent; unreadable archives give an NPE.
- JSL generator: unreadable archive or input directory gives an NPE, not a clear error.

## Derived Models via the Model CLI
- `transform` writes PSM/ASM/RDBMS/UI models to `cli-generated/` (or `-o`); `--load` reloads them; `discard --derived` resets.

## Project Generation Toggles
- `shouldGenerate*` flags all default `true` except `e2e` and `launcher`.
- `generateSingleActorApplication` serves the frontend from `/` and cannot be combined with `generateWebrootModule`.

## OpenAPI / Swagger Documentation
- `generateOpenApiAnnotations=true` writes OpenAPI to `target/api-documentation-swagger`; Swagger UI at runtime via `JUDO_PLATFORM_SWAGGER_UI` (path default `/swagger-ui`).
- Annotations are off unless the flag is set (unset reads as `false`). Relation DTO `@Schema` names can differ from the getter; use the getter name.

## SDK Generator Template Parameters
- `apiPrefix`, `generateOptionalTypes`, `generatePayloadValidator`, `debugPrint`, `identifierType` change the SDK shape.
- `apiPrefix`: empty gives a dot-leading (invalid) default package; non-empty is mangled to slashes by `replaceAll(".", "/")` in jaxrs, restassured and sdk-core.

## Report Generator (JasperReports)
- `psm-report` generates `{Type}Report` facades and `ReportUtil` (PDF, XLSX, CSV, HTML); call them from custom operations.

## REST Assured Test Client
- `ApiClient.api(Config)`, `BASE_URL_<ACTOR>`, `authTo<Actor>(...)`; no Postman collections in generated projects.
- `authTo<Actor>` chains headers from earlier calls on the same builder; use one client per actor in tests.

## OpenAPI Client for OSGi (`jaxrs-cxf-client-osgi-ds`)
- CXF JAX-RS client bundle with a DS activator; config `endPoint`, timeouts 10000/15000 ms.
- `useGzipFeature` uses GZIP classes without imports; the bundle may not compile. Disable it or add imports.

## Generator Fragment Slots
- `<target>.<slot>.fragment.hbs`; slots for `feature.xml`, module `pom.xml` and root pom `extra-modules`.

## Custom Keycloak Login Theme
- FreeMarker pages under `themes/keycloak-theme/`; the realm's `loginTheme` must equal the theme name.

## Flutter Frontends
- Goals `install-flutter` and `flutter` (default `pub get`); `flutter.parallel` default `false`.
- `flutter-download-root` defaults to a fixed storage URL that is always passed on; set a reachable mirror if that host is unreachable.

## Frontend Environment Variables
- `VITE_API_DEFAULT_BASE_URL` (fallback origin) + `VITE_API_RELATIVE_PATH` (fallback `/api`); `VITE_FILE_DEFAULT_BASE_URL`; optional `VITE_MUI_LICENSE_KEY`.

## Related Documentation
- [Build Process](./build-process.md)
