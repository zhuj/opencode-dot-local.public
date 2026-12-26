# Pinned ADP schemas

These unmodified JSON schemas are vendored from
[`casabre/agent-definition-protocol`](https://github.com/casabre/agent-definition-protocol/tree/ccb8e5d034e985cbdbc750ce7b8d804cab238a8a/schemas),
commit `ccb8e5d034e985cbdbc750ce7b8d804cab238a8a`, retrieved 2026-12-02.
They are licensed under Apache-2.0; the upstream license is in `LICENSE`.
`provenance.json` records the SHA-256 digest of each checked-in schema.

The importer registers the complete transitive schema reference set locally and
validates the original definition with JSON Schema Draft 2020-12. It does not
download `$ref` targets, resolve ADP composition, or claim ADP runtime conformance.
The schemas intentionally retain upstream requirements and inconsistencies rather
than weakening them to fit an editor-specific example.
