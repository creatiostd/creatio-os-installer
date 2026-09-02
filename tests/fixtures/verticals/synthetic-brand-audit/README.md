# W7 — Synthetic Vertical Fixture: `synthetic-brand-audit`

## Purpose

This directory exists ONLY to give the W7 generic registry / discovery
tests a second, structurally different Vertical manifest to operate on.

It is:

- A **test fixture** (`tests/fixtures/**`).
- **NOT** a real product Vertical.
- **NOT** installed into any client instance.
- **NOT** part of the canonical `verticals/` tree.
- **NOT** part of any distribution / install path.

The actual Creatio-OS Product source tree for verticals is
`verticals/` at the repo root. This directory is sibling to `tests/`,
not a sibling to `verticals/`. The two surfaces are kept physically
separate to make the non-authoritative status obvious in any directory
listing.

## Why structurally different

The W6 real `monthly-content-planning` Vertical exercises one shape of
the generic Vertical manifest contract: many capabilities, many
bindings, multiple registries, a workflow, a state machine, a
deliverable contract, and a complex `extension_surface` carrying
binding records.

This fixture deliberately exercises a *different* shape so W7 can
prove the registry does not special-case the W6 shape:

- `capabilities` set differs (no overlap with monthly).
- `content_types` empty (the real one has them populated).
- `agents` list is non-empty but uses synthetic ids.
- `adapters` empty.
- `schema_refs` references a synthetic Core-public schema path.
- `extension_surface` declares a small `audit_target` field with
  different shape and zero `bindings`.
- `compatibility` carries a different but still valid Core-public
  constraint.

If the registry can hold both shapes without code changes, it is
generic.

## File

Only one file is present:

- `manifest.creatio-vertical.json` — the manifest object.

The other W6-era source surfaces (blueprint/, state-machine/,
workflow/, contracts/, registries/, bindings/) are intentionally
absent to prove that the registry does not require any of them at
insertion time. The registry only requires a valid manifest object;
the source surfaces are *advisory* metadata inside `extension_surface`.

## Non-canonical

This fixture must NEVER be:

- Copied into `verticals/`.
- Installed into a client instance under `managed/`.
- Listed in any product distribution manifest.
- Referenced from Studio or any real Vertical as an authority.

The fixture lives behind `tests/` and is reachable only by the W7
test suite.
