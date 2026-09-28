# Codex Repository Instructions

This repository implements Creatio OS. Before any implementation or review:

1. Read `docs/architecture/creatio-implementation-control.yaml`.
2. Read `docs/architecture/creatio-implementation-continuity-v1.md`.
3. Read the canonical documents referenced by the active checkpoint.
4. Inspect the live Git state and preserve all pre-existing work.

## Context-efficient repository access

Use the smallest authoritative read surface that can answer the question:

1. For architecture, ownership, and file relationships, query the existing
   `graphify-out/graph.json` first with a bounded budget. Treat Graphify as a
   navigation index and verify decisions against live repository files.
2. For source code, activate this project in Serena and prefer symbol
   overviews, symbol bodies, declarations, and references over whole-file
   reads. Keep result-size limits bounded.
3. Use `rg` for narrow discovery and RTK-condensed shell output for commands.
   Do not dump complete logs, JSONL sessions, generated graphs, lockfiles, or
   large files into the conversation when a filtered query can answer it.
4. Batch independent reads and summarize evidence before requesting more
   context. Read a complete file only when its full contract is required.

Conversation compaction is not a repository continuity mechanism. Before a
long-running task changes thread, surface, or provider, stop at a safe work-unit
boundary and persist the required tracked handoff. After a failed or ambiguous
compaction, inspect durable state before retrying; never automatically repeat a
mutation, external action, publication, promotion, or other side effect.

The repository is authoritative; conversational memory and `.ai-loop/` are not.
Do not bypass human gates, broaden the active phase, repeat uncertain side
effects, or treat a provider/model change as permission to change architecture.

Codex Desktop must remain native-only. In VS Code, Native/OmniRoute selection
must remain explicit and isolated to VS Code. Separate VS Code profiles are not
required by the current architecture.

When work remains incomplete across a surface, provider, owner, or worktree
change, create or update a tracked handoff under
`docs/architecture/handoffs/` using the canonical continuity protocol.
