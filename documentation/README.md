# dot-local documentation

Use dot-local in the browser, in an MCP client such as OpenCode, or both.

| If you want to… | Start here |
| --- | --- |
| Open a project, connect an MCP client, or make your first progress record | [Getting started](getting-started.md) |
| Track work, keep searchable notes, draw diagrams, or link requirements to tests | [Workflows and feature guides](workflows.md) |
| Find source files, set storage options, diagnose problems, or upgrade a vault | [Storage and maintenance](storage-and-maintenance.md) |
| Install a copy without a source checkout | [Portable build](../docs/portable-build.md) |
| Find available MCP tools and their call shapes | [MCP profiles, catalogs, and tool references](getting-started.md#choose-a-profile-and-tool-catalog) |
| Work on dot-local itself | [Development and verification](development.md) |

## Agent skills

Dot-local ships [Agent Skills](../skills/README.md) with examples and tool
references. Start with [dot-local](../skills/dot-local/dot-local/SKILL.md) for
storage and tool selection. Use [project intent](../skills/project-workflows/project-intent/SKILL.md)
and [Structree](../skills/dot-local/dot-local-structree/SKILL.md) for structured
project records, [task management](../skills/dot-local/dot-local-tasks/SKILL.md)
for queues, [progress tracking](../skills/project-workflows/progress-tracking/SKILL.md)
for work logs, and [project memory](../skills/project-workflows/project-memory/SKILL.md)
for reusable findings.

A compatible MCP client can discover bundled skills through the
[MCP Skills extension](https://modelcontextprotocol.io/extensions/skills/overview):
`skills/list` lists available skills, `skills/get` returns metadata and file digests,
and `resources/read` reads the skill files. The server exports its bundled skills.
It does not export skills installed separately for a project or user.
