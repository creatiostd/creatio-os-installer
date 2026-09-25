# Claude Repository Instructions

This repository implements Creatio OS. Before any implementation or review:

1. Read `docs/architecture/creatio-implementation-control.yaml`.
2. Read `docs/architecture/creatio-implementation-continuity-v1.md`.
3. Read `docs/architecture/claude-code-phases-5-7-9-implementation-protocol.md`.
4. Read the canonical documents referenced by the active checkpoint.
5. Inspect the live Git state and preserve all pre-existing work.

The repository is authoritative; conversational memory and `.ai-loop/` are not.
Do not bypass human gates, broaden the active phase, repeat uncertain side
effects, or treat a provider/model change as permission to change architecture.

Claude Desktop must remain native-only. In VS Code, Native/OmniRoute selection
must remain explicit and isolated to VS Code. Separate VS Code profiles are not
required by the current architecture.

When work remains incomplete across a surface, provider, owner, or worktree
change, create or update a tracked handoff under
`docs/architecture/handoffs/` using the canonical continuity protocol.

