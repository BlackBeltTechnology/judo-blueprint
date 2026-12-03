---
title: Model Validation and Transformation Options
description: EVL validation entry points, ETL versus ZETA transformation engines, Maven workflow options, measures, static data and known model issues.
aliases: [model validation, EVL rules, ETL versus ZETA, transformation engine choice, maven workflow options, measure units, static navigation, known model issues]
keywords: [EsmModel, EsmValidationException, validateModels, judo-pipeline-maven-plugin, TransformationMode, judo.transformation.mode, judo-tatami-jsl-workflow-maven-plugin, Esm2UiWork, AllRequiredFeaturesHaveBindingIfCreatable, MassStoredInKilograms, rateDividend]
tags: [domain:model, layer:model, status:platform]
---

# Model Validation and Transformation Options

This page covers how models are validated, how the transformation engines are selected, and the build-time artefacts around the ESM. For the CLI-driven pipeline see [transformation-pipeline.md](./transformation-pipeline.md).

## Validation entry points

- ESM models are validated with EVL. `EsmModel.loadEsmModel(LoadArguments)` validates by default and throws `EsmValidationException` when there are ERROR diagnostics; `saveEsmModel(SaveArguments)` refuses to save an invalid model unless validation is switched off in the save arguments. The validator entry point is `EsmEpsilonValidator.validateEsm(Logger, EsmModel, URI)`; `EsmValidator.validateEsm(log, esmModel)` has an overload that takes expected errors and warnings and throws on a mismatch.
- EVL rules live in `model/src/main/epsilon/validations/`. A rule declared as `constraint` reports an ERROR; a `critique` reports a WARNING. Messages have the form `ConstraintName|Error message`. For example the RDBMS naming rules are critiques: table names must match `^[A-Z][A-Z0-9_]*$` and column names `^[a-z][a-z0-9_]*$`. The `featuredActions` range checks on action groups are critiques (warnings), not blocking constraints. The `enabledBy`, `hiddenBy` and `requiredBy` conditions must name a root-type attribute of boolean type; they are constraints.
- The Maven workflow parameter `validateModels` defaults to `false`. When enabled, ESM validation runs before the ESM to UI step and stops the transformation on critical errors, and UI validation runs the UI EVL files. Note that ESM validation is currently commented out in `Esm2UiWork`. In practice rules are checked by the full build, by `validate` in the CLI, and in tests.
- Some rules are only exercised by a full build (the JQL builder, the ASM validator, the TypeScript compile); `transform --skip liquibase --load` does not run them.

- A validate run can fail with `Zeta validation result mismatch` and list an unexpected error such as `ObjectExpressionMatchesBinding`, while the EVL checks report no error. The message names no element. The rule means a reference that refers to a collection is assigned an expression that yields a single object. Check the last change first, then compare with a working element of the same kind. If the model is valid, report a validator mismatch; do not work around it by dropping the feature without recording it.

## Transformation engines (ETL and ZETA)

Every transformation (PSM to ASM, ASM to RDBMS, ASM to Keycloak, PSM to Measure, RDBMS to Liquibase, ESM to UI) exists in two implementations: the legacy Epsilon (ETL) scripts and the Java rewrite (ZETA). The engine is selected through `TransformationMode` (system property based for the workflow path). The default differs by path: the builder path defaults to ZETA for most transformations, but ESM to UI defaults to ETL, and the OSGi services (`Esm2UiTransformationService`, `Esm2UiPreview`) always run ETL. The ZETA path ignores `createTrace`, `parallel` and `useCache` and runs sequentially. The two engines are known to differ in details such as generated element IDs and clone-persistence semantics; compare outputs before relying on identical results.

In Karaf, the `Esm2UiTransformationEsmModelTracker` only activates when a configuration exists for it, and installing the same model name a second time is refused.

Setting the system property `judo.zeta.metrics` to `true` makes ZETA print `TransformationMetrics` after each run.

## Maven workflow plugin

`judo-tatami-jsl-workflow-maven-plugin` (`hu.blackbelt.judo.tatami`) runs the model workflow, goal `default-model-workflow`, in `generate-sources`. It runs the steps in parallel by default and has `ignore*` toggles per step, a transformation mode (`transformationMode`: ETL, ZETA or DUAL; the plugin default is ETL), `generateDefaultTransferObject`, `generateBehaviours`, and the naming prefix/postfix/midfix triples for generated entity, default, parameter, range and action-input names. ESM to UI accepts `applicationType` (default `default`) and `applicationColumns` (default 12) which set the grid of the generated UI.

The YAML pipeline (`judo-pipeline-maven-plugin`, goal `execute`) is configured in a YAML file instead: `engine: ZETA` selects the engine, and `validation: { enabled, framework: zeta }` validates the ESM, PSM, ASM and expression models. *verify* It has **no UI validation** step, so UI rule violations that the client workflow's validation reported are not reported by this build. *verify* Because the plugin reads raw POM properties, `-DvalidateModels=false` reaches `validation.enabled` only through an alias property ([generator plugins](../deployment/generator-plugins.md#property-resolution-and-command-line-flags)).

## Generated model files

A project keeps exactly one designer-owned model file `model/<app>.model` (the name matches `[_a-zA-Z0-9]*.model`). The build and designer produce `*-esm.model`, `*-ui.model`, `*-keycloak.model`, `*-asm.model`, `*-psm.model`, `*-expression.model`, `*-measure.model`, `*-script.model`, `*-rdbms_*.model` and the trace models `*-psm2asm.model`, `*-psm2measure.model`, `*-asm2keycloak.model`. These are never edited by hand.

## Annotations and RDBMS tailoring

- Semantic annotations on ESM and ASM elements are EAnnotations with the source `http://blackbelt.hu/judo/meta/ExtendedMetadata/<name>` and the value in the detail key `value`. The operation behaviour annotation `type` string (for example `list`, `createInstance`, `getUploadToken`) is the model contract; unknown strings resolve to nothing.
- The RDBMS generator reads three Excel workbooks at build time: `RDBMS_Data_Types_<Dialect>.xlsx` (type to SQL type, size, precision, scale), `RDBMS_Table_Mapping_Rules.xlsx` (relation shape rules) and `RDBMS_Sql_Name_Mapping.xlsx` (FQN to SQL name overrides). The `cascade` column of `RDBMS_Table_Mapping_Rules.xlsx` has no effect: the ETL loader reads the cascade of the target rule instead of the spreadsheet cell, so the rule cascade is always `false`.

## Reusing schema fragments

The `merge-schema` goal of `judo-esm-schema-merge-maven-plugin` (phase `generate-resources`) copies selected entities, features and enumerations from a source ESM schema into a target model. Inputs are `schemaModelFile`, `targetModelFile` and a YAML `mergeModelFile` with an `entities` list, each entity listing its `features`. It creates missing entities and enumerations, copies missing features with consistency checks, and rewires two-way relation partners; existing elements are re-synchronised, not duplicated.

## Scaffolding and version pinning

`judo-version-updater-maven-plugin` provides `update-judo-versions` (resolves the latest `judo-versions` against the version ruleset and writes `judo-version.properties`), `create-judo-project` (scaffolds an ESM fullstack project from a model name and group id) and `create-jsl-judo-karaf-project`.

## Measures

> Measures are not in use; do not introduce them in new models (see the `measure` package in [other.md](./esm_metamodel/other.md)).

Measures are base measures (such as `Mass` with `kilogram`) or derived measures built from other measures with exponents (`Area = Length.metre^2`); a derived measure may not reference itself. Units convert to the base unit with `rateDividend` and `rateDivisor` (`kilometrePerHour` has divisor 3.6 relative to `metrePerSecond`). A measure defines one base unit (`rateDividend == rateDivisor`). A measured type ties a numeric type to a stored unit, for example `MassStoredInKilograms` (precision 15, scale 4, store unit `kilogram`). At runtime the DAO converts between the transfer and entity unit using both rates, rounds to scale 20 with `HALF_UP`, and returns an integer when the entity attribute is an integer.

- **Derived-measure exponents**: when a derived measure has several terms, the expression validator reads the running exponent of a base measure under the term's own measure, not the base measure it writes. A later term can therefore overwrite an earlier one: `Volume = Area * Length` with the `Length` term listed first can come out as `Length^2`. Until fixed, list derived-measure terms before base-measure terms, or keep each derived measure to one base measure.

## Static navigations and static data

A *static navigation* exposes a fixed collection through a getter (for example `allCategories` with getter `app::entities::Category`) and can feed relation ranges. *Static data* holds a single value from a getter expression; its names are unique across the model (case-insensitive) and it cannot be required.

## What makes members orderable and filterable

Ordering and filtering are available on a reference whose target is mapped and has at least one non-`TRANSIENT` attribute of a supported type. Orderable: string, numeric, date, timestamp, time and boolean. Filterable: the same plus enumeration. `TRANSIENT` members are excluded. The same rules govern input-parameter ordering and the generated column filters, so they decide which sort and filter controls the generated UI offers.

## Creatable transfer objects

A transfer object used as a `CREATE_INSTANCE` or `VALIDATE_CREATE` target must not map to an abstract entity, and it must bind every required feature of the mapped entity (required relations with a lower bound above zero and required attributes), otherwise EVL fails with `AllRequiredFeaturesHaveBindingIfCreatable`.

## Transformation Mode and Generation Switches

The tatami engine runs in `ETL` (Epsilon), `ZETA` (Java) or `DUAL` mode (it does not compare results, see below), chosen with `-Djudo.transformation.mode=ETL` or per step with `transformationMode(...)`. The default is `ZETA` (`TransformationMode.DEFAULT`, used by the ESM client workflow, which has no mode parameter); to compare the two engines when debugging, build the same model with `ETL` and with `ZETA` and diff the generated output. Exception: the JSL workflow plugin (`default-model-workflow`) defaults to `ETL`; set `transformationMode=ZETA` there to use Zeta ([generator plugins](../deployment/generator-plugins.md#jsl-model-workflow-judo-tatami-jsl-workflow-maven-plugin-goal-default-model-workflow)).

ESM-to-PSM is gated by `generateActors`, `generateOperations`, `generateBehaviours`, `generateTransferObjectTypes` and `generateDefaultTransferObjectTypes` (all `true`) and `stringMaxLength` (65536). The switches are not uniform: default-transfer-object attribute rules follow `generateDefaultTransferObjectTypes`, and the query customizer, ordering and filter families follow `generateBehaviours`; but not every rule is guarded (query ordering, filter and seeking types and the upload-token type are generated regardless).

- **DUAL does not compare results.** The ESM-to-PSM step runs only the ZETA engine; no ETL run and no comparison happen. The ESM validation step runs EPSILON, then the ZETA validator, whose outcome is discarded (a TODO remains in the code).
- **Actor metadata types**: in the ETL engine, `_MetadataFor<Actor>` and its security type (`CreateMetadataType`, `CreateMetadataSecurityType`) are generated even when `generateActors` is `false` (they are created by the `_metadata` operation output rule, which `generateBehaviours` gates). The ZETA engine guards `CreateMetadataType` with `generateActors`.
- **Default transfer-object relations** always get lower bound `0` in both engines, whatever the lower bound of the ESM relation. A required relation therefore shows as optional in the generated default transfer object.
- **Junction foreign keys differ by engine**: ZETA marks them NOT NULL when the relation lower bound is above `0`; ETL only when both bounds are `1`. Compare the generated junction tables when you switch engines.

### Embedding the transformations

`Esm2Ui.executeEsm2UiTransformation(Esm2UiParameter)` (built with `esm2UiParameter()`; defaults ETL, `parallel=false`, `applicationType` `default`, `applicationColumns` 12, `useCache=true`) or the work unit `Esm2UiWork` inside a `TransformationContext` run the ESM-to-UI step from Java. Workflows compose with `SequentialFlow`, `ParallelFlow`, `ConditionalFlow` and `RepeatFlow` builders; work names must be unique and each work must catch exceptions and report `WorkStatus.FAILED`. `TransformationTraceService` navigates the trace chain from one element (`getAscendantsOfInstanceByModelType`, `getRootAscendantsOfInstance`, `getTraceEntriesForInstance`); it throws `IllegalArgumentException` for an unregistered model name.

## Known issues

- A derived attribute that navigates through a member **inherited** from a supertype can produce SQL with a missing join in the RDBMS query generator (for example `lastWorkReport = self.workReports!any().lastDocument.document` with `lastDocument` inherited from `Task`). It works when the member is declared locally; declare the member on the subtype or avoid the inherited navigation.
- A non-principal `SYSTEM` actor (an unmapped transfer object with `kind = SYSTEM`, no principal) still receives `realm = DEFAULT` in the generated ASM and a default `MenuItemAccess`; remove or ignore the menu item so the actor is not surfaced in the UI.
- CRUD flags are declared on the relation members, not once on a transfer object. The REST endpoints of a relation are only generated when the relation carries the corresponding create/update/delete flag; the entity DAO always keeps full CRUD. A lean transfer object therefore hides mutations from a system actor.
