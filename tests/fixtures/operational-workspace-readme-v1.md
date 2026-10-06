# Creatio OS Operational Workspace

This directory is the human-facing navigation and materialization layer for Creatio OS.
It is intentionally non-authoritative: the system preserves one writable authority in the canonical domain, records, managed, intake, derived, and runtime structures governed by the installer.

The folders below provide practical operator entry points in editors such as VS Code. They must not become independent sources of truth, bypass governance, weaken client isolation, or grant authority to generated material.

| Surface | Materialization | Canonical backing |
| --- | --- | --- |
| `brand` | index | `domain/canonical-context/brand`, `records/context`, `records/decisions`, `records/approvals` |
| `strategy` | index | `domain/canonical-context/strategy`, `records/context`, `records/decisions`, `records/approvals` |
| `creative-direction` | index | `domain/works`, `records/deliverables`, `managed/studio` |
| `brand-system` | index | `domain/canonical-context/brand`, `domain/assets`, `domain/references` |
| `design-system` | index | `domain/canonical-context/design-system` |
| `marketing` | index | `domain/works`, `domain/campaigns`, `domain/projects` |
| `communication` | index | `domain/canonical-context/strategy`, `domain/works`, `records/deliverables` |
| `social-media` | index | `domain/canonical-context/strategy`, `domain/channels`, `domain/works`, `records/deliverables`, `derived` |
| `channels` | physical | `domain/channels` |
| `campaigns` | physical | `domain/campaigns`, `domain/works`, `records/deliverables` |
| `projects` | physical | `domain/projects`, `domain/works`, `records/deliverables` |
| `web` | index | `domain/works`, `records/deliverables`, `domain/assets` |
| `editorial` | index | `domain/works`, `records/deliverables`, `domain/assets` |
| `presentations` | index | `domain/works`, `records/deliverables`, `domain/assets` |
| `references` | physical | `domain/references`, `records/evidence` |
| `moodboards` | physical | `domain/source-material`, `domain/references`, `records/evidence` |
| `assets` | physical | `domain/assets` |
| `deliverables` | generated | `records/deliverables`, `records/reviews`, `records/qa` |
| `analytics` | generated | `derived`, `records/evaluations` |
| `memory` | index | `domain/memory`, `records/context`, `records/approvals` |
| `knowledge` | index | `domain/source-material`, `records/evidence`, `derived` |
| `standards` | index | `managed/studio` |
| `workflows` | index | `managed/studio` |
| `templates` | index | `managed/studio` |

Agency Status is a virtual/dashboard-only surface backed by `records/agency` and `derived`; it is not materialized as a workspace directory.
