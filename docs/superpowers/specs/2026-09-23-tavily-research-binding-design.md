# Tavily research binding — live capture discipline for `competitive-source-capture` (Design Spec)

Date: 2026-09-23. Status: approved in chat by the operator. Backlog item 1 of `docs/superpowers/backlog.md`.
Depends on: `docs/superpowers/specs/2026-09-23-competitive-brief-design.md` (merged on main at 4b3e650).

## 1. Problem

`competitive-source-capture` declares a generic `web-research` tool (`class: research`) and stops with
`RESEARCH_CAPABILITY_UNAVAILABLE` when none is bound, falling back to manual capture. Nothing names a
concrete provider, and nothing tells the agent how a live search tool may be used without breaking the
evidence discipline: search answers that are really syntheses, autonomous research that discovers
competitors, crawls that wander off the listed domain, caches that sidestep access barriers.

The `tavily` plugin (knowledge-work-plugins catalog; skills `tavily-search`, `tavily-extract`,
`tavily-map`, `tavily-crawl`, `tavily-research`, CLI; requires `TAVILY_API_KEY`) is the chosen provider.

## 2. User decisions (binding)

1. Depth: **Studio methodology only.** Follow the `performance-analysis` precedent (concrete `tool_id`s
   in the SKILL frontmatter, executed by the agent session through the plugin). No code in `src/`,
   `adapters/`, `platform-core/` or `verticals/`.
2. `tavily-research` (autonomous multi-step report) is **forbidden** for capture.
3. Search snippets and search "answers" are **not evidence**. Only extracted page content becomes a corpus item.
4. Volume cap: optional scope field `max_sources_per_competitor`, default **10**.
5. The API key is configured by the operator in the environment, never in the repository; the agent never asks for it.

## 3. Constraints discovered

- `tool_capabilities` is declarative only; no runtime code consumes it (grep of `src/`, `platform-core/`, `verticals/`, `adapters/`).
- No Vertical binds `competitive-source-capture` yet; the SKILL comment says the Vertical binds the concrete tool. The precedent in `performance-analysis` names concrete tools directly in the Studio SKILL; this spec follows that precedent and keeps the note that a Vertical may bind another `class: research` tool.
- Studio bans apply: no `adapters/`, `clients/`, `/.claude/` tokens in Studio `.md`; no `state: approved` in templates.
- `tests/studio/competitive-analysis.test.js` test [3] asserts all capture tools are `class: research`; it does not pin the tool id or versions.

## 4. Changes

### 4.1 Skill `studio/skills/competitive-source-capture/SKILL.md` → `0.2.0-experimental`

- `tool_capabilities`: replace `tool_id: web-research` with `tool_id: tavily`, `class: research`. Comment:
  read-only search and extraction of public pages; a consuming Vertical may bind another `class: research`
  tool, which then follows the same Method §5.1 rules.
- Add a `changelog` (newest first) with a `0.2.0-experimental` entry and `issue` pointing to this spec.
- Step 2: the research tool is available only when the `tavily` plugin is enabled and its key is configured
  by the operator in the environment (never in the repository, never requested by the agent). Otherwise
  `RESEARCH_CAPABILITY_UNAVAILABLE` as today.
- Step 3: live capture follows Method §5.1; at most `max_sources_per_competitor` sources per competitor
  (default 10); sources beyond the cap go to "Fontes não capturadas" with reason `limite de volume`.
- §4 "O que esta Skill não faz": add "Não usa relatório autônomo de pesquisa (`research`) nem trata
  snippet ou resposta de busca como evidência."

### 4.2 Method `studio/methods/competitive-evidence-discipline.md` → `0.2.0-experimental`

Add a `changelog` and a new subsection **§5.1 Captura com ferramenta ao vivo**, tool-agnostic, with a
Tavily mapping table:

| Operação | Uso permitido |
|---|---|
| `search` | Only to locate URLs inside the scope. Snippets and generated answers are never evidence. |
| `extract` | The only operation that produces a corpus item: a short excerpt of the extracted content, `captured_by: tool:<tool_id>`, `captured_at` = retrieval time. |
| `map` / `crawl` | Only inside the competitor's listed domain and in-scope surfaces, bounded by the volume cap; never follow links off that domain. |
| `research` | Forbidden: it synthesizes and interprets and may introduce unlisted competitors. |

Rules in the same subsection:
- `access_note` records the operation and, for URLs located by search, the query used.
- An empty or blocked extraction is `SOURCE_CAPTURE_FAILED`; never retry through caches, web archives,
  mirrors or proxies to reach content the original blocks.
- Competitors surfacing in results that the operator did not list go to "Concorrentes sugeridos, não incluídos".
- Third-party public pages (press, reviews) are captured only when their surface is in scope, via `extract`.

### 4.3 Template `studio/templates/competitive-corpus.template.md` → `0.2.0-experimental`

- Frontmatter example: `scope` gains `max_sources_per_competitor: 10`.
- Section 3 placeholder lists `limite de volume` among the reasons.
- Stays `state: draft`.

### 4.4 Tests — `tests/studio/competitive-analysis.test.js`

New test `[11]` (no exact-version pins beyond "changelog newest entry equals frontmatter version"):
- capture SKILL declares `tool_id: tavily` with `class: research`; changelog newest entry equals `version`;
- capture SKILL forbids `research` and states snippets/answers are not evidence; names `max_sources_per_competitor`;
- Method has §5.1 heading, the four operations, the cache/archive/proxy prohibition, and a changelog whose newest entry equals `version`;
- corpus template has `max_sources_per_competitor: 10` and no `state: approved`.

Single-line regexes only: each asserted phrase sits on one line in the source.

### 4.5 Backlog

`docs/superpowers/backlog.md`: mark item 1 as done with a pointer to this spec.

## 5. Error handling

No new blocking codes. `RESEARCH_CAPABILITY_UNAVAILABLE` covers plugin missing/key missing;
`SOURCE_CAPTURE_FAILED` covers failed/blocked extraction; volume-cap overflow is a recorded reason, not a code.

## 6. Out of scope

- Adapter code calling the Tavily API (rejected option "Adapter com código").
- Vertical binding of `competitive-source-capture` (no Vertical consumes it yet).
- Exa or other providers (allowed by the comment, not declared).
- Third-party estimates (traffic, backlinks) remain not accepted (Method §2).

## 7. Testing and gates

`node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js tests/studio/architecture.test.js tests/adapters/w8-architecture.test.js`
green; full `npm test` shows no new failures versus main (known unrelated failures belong to the
in-progress agency/studio-intelligence work).
