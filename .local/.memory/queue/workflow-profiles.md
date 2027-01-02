# Workflow profiles and capability discovery

`structree_capabilities` is a read-only description of the running application
host. It reports the selected profile, actual registered operations, effective
schema fingerprints, lifecycle vocabulary, limits, source locations, optional
host features, and checksum policy. Fields a minimal or older facade does not
advertise are explicitly unknown. An unknown field is not a promise of support.

## Select a profile at startup

```sh
bun src/cli.ts serve --config examples/fulltext.config.json --profile ordinary-capture
bun src/cli.ts serve --config examples/fulltext.config.json --profile planning
bun src/cli.ts serve --config examples/fulltext.config.json --profile strict-read-only
bun src/cli.ts status --config examples/fulltext.config.json --profile strict-read-only
```

Selection changes this runtime's configuration in memory. It does not edit JSON
or YAML configuration, restart another host, install packages, grant permissions,
or authorize execution of a plan. Unknown profiles and incompatible `sync`
requests fail before startup work.

| Profile | Source mutations | Derived writes | Embeddings | Intended use |
| --- | --- | --- | --- | --- |
| `ordinary-capture` | Available; checksums enforced | Available | Existing configured provider and download policy | Authorized work, intent and memory capture |
| `planning` | Available; checksums enforced | Available | Existing configured provider and download policy | Authorized discovery and planning artifacts |
| `strict-read-only` | Unavailable | Unavailable | No provider construction, inference or download | Inspect existing source files |

Capture and planning deliberately share the storage safety contract. The selected
workflow and the user's authorization decide what content to write. Calling a
profile `planning` neither starts implementation nor changes approval semantics.

An omitted `--profile` retains the host's configured compatibility policy. The
descriptor reports its actual `writes.checksumGuard` value; required checksum
arguments alone do not prove enforcement. A selected mutable profile enables the
guard even when the selected file configured compatibility writes. Existing files
are not rewritten to make this change.

## Strict read-only guarantees and limits

The strict profile opens the existing source reader without constructing its
optional writer/index factory. CLI startup skips local-state `.gitignore`,
directory bootstrap, SQLite/index initialization, source coordination locks,
watchers and model setup. A missing root remains missing and produces an error.
Reading a noncanonical source filename never renames it.

The application registration boundary disables every tool lacking an explicit
read-only annotation. Disabled tools cannot be called by name. The host also
omits source-repair registration, because repair owns a separate session factory.
Validation and bounded doctor probes remain read-only; persisted materialization
is unavailable. Direct facade create/update/delete/resync calls reject writes.

Source get/list, lexical search, memory recall/review, progress resume/review and
other source-only read tools remain available. Search responses identify their
source mode and completeness. Explicit semantic or hybrid requests fail with
`PROFILE_OPERATION_UNAVAILABLE`, rather than returning a different search mode
without the caller choosing it. The current source-only runtime has no optional
relation engine: `objects_relations` is disabled and direct calls report
`CAPABILITY_UNAVAILABLE`. The descriptor names this limitation.

The guarantee covers persistent source content, derived indexes, generated
artifacts and model caches controlled by this runtime. Reading files can still
affect operating-system access timestamps. It does not isolate the filesystem
from external editors, provide a cross-source transactional snapshot, or constrain
independent processes using the same project.

## Descriptor contract

The descriptor's `version` is `1`. Each effective registered object schema has a
`sha256:` fingerprint of its canonical generated JSON schema, plus the exact
`objects_definitions` selector needed to inspect it. A package version is not
treated as proof of a schema contract. The descriptor does not publish embedding
API keys, environment values, source contents or raw configuration.

`operations` is collected from actual application/host registrations. It includes
disabled operations with their reason, so omission from MCP `tools/list` is
explainable. `optionalHostFeatures` distinguishes true, false and unadvertised.
The `sideEffects` section distinguishes source mutation, startup source renames,
derived writes, model downloads and inference; these are configured behaviors,
not a claim that an action has already occurred.

`concurrency.expectedChecksums` is `enforced`, `compatibility` or `unknown`.
Protection applies to participating writers. Arbitrary editors do not join the
protocol, and several Markdown replacements are not a filesystem transaction.

## Application embedding

Use `createWorkflowRuntime({ profile, config, definitions })` to select a supported
profile. Applications that supply their own facade can register an accurate
`WorkflowHostContext`; absent declarations remain unknown. Application-level
facade guards use `inheritWorkflowProfile(source, wrapper)` to preserve the same
host context, operation inventory and optional feature declarations.

Wrap the MCP server with `workflowToolServer(server, facade)` before registering
tools, then register `structree_capabilities` alongside the application tools.
Every additional host tool must pass through that same policy boundary. Profiles
and Structree vocabulary live in the application layer; the reusable library
does not acquire application-specific schemas or registration rules.

## Verification

`test/workflow-profiles.test.ts` checks strict runtime and CLI startup against
byte fingerprints of source files, existing index bytes, generated artifacts,
model-cache sentinels and configuration. It also exercises MCP tool availability,
direct mutation rejection, explicit unsupported search, invalid profiles, minimal
host diagnostics and guard-proxy context inheritance. These checks use isolated
temporary directories and do not load a model or contact an embedding provider.
