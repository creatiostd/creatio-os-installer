# Backlog — external frameworks to evaluate

Registered: 2026-09-23. Order agreed with the operator: finish competitive-brief first, then take these in sequence. Each item goes through the usual gap analysis → brainstorming → spec → plan; nothing here is approved for implementation.

| # | Candidate | What it brings | Fit with Creatio | Source |
|---|---|---|---|---|
| 1 | Tavily (knowledge-work-plugins catalog) | Web search, extract, crawl and research APIs | Bound as the `class: research` tool of `competitive-source-capture` (done); turns manual capture into live capture | plugin `tavily` |
| 2 | digital-marketing-pro | Marketing "operating system": strategy, SEO, AEO/GEO, paid media, CRM, analytics; brand context, human approval, verifiable outputs | Closest philosophy to the Studio standards; run a gap analysis like the knowledge-work-plugins one | https://github.com/indranilbanerjee/digital-marketing-pro |
| 3 | searchfit-seo (catalog) | SEO audit, keyword clustering, AI visibility (GEO), schema markup | Next capability after competitive-brief (SEO/GEO) | plugin `searchfit-seo` |
| 4 | brand-voice (catalog, Tribe AI) | Voice discovery from documents and conversations; voice enforcement on generated content | Could strengthen `quality-reviewer` and `brand-strategy-formulation` | plugin `brand-voice` |
| 5 | marketingskills | CRO, copywriting, growth frameworks | Method/reference material for `multichannel-producer` | https://github.com/coreyhaines31/marketingskills |
| 6 | ai-marketing-claude-code-skills | quick / standard / deep execution modes | Idea: configurable depth per Work in Studio skills | https://github.com/BrianRWagner/ai-marketing-claude-code-skills |
| 7 | MLflow / DeepEval | Agent evaluation with golden datasets; LLM-judge calibration from human labels | Missing piece of the agency-eval layer (golden tasks + human review): calibrate automated judges against human review records. Idea only — importing must respect `platform-core` boundaries | https://mlflow.org/top-5-agent-evaluation-frameworks/ · https://deepeval.com/blog/top-5-llm-evaluation-frameworks |

Proposed order: 1 → 2 → 3, then 4–7 as the gap analyses dictate.

Item 1 status (2026-09-23): Tavily done — spec `docs/superpowers/specs/2026-09-23-tavily-research-binding-design.md`.

Item 2 status (2026-09-23): claim verification implemented on `feat/claim-verification` (spec `docs/superpowers/specs/2026-09-23-claim-verification-design.md`, command `creatio-os claims check`). Stone-vs-Opinion intake + Two-Views implemented on `feat/stone-opinion-two-views` (spec `docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md`, Method `client-input-discipline`); executable `intake check` gate deferred. No Vertical binds a storage location for `client-input-register` yet (needed by `intake check`).
Next: item 3 (searchfit-seo).
