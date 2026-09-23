# Tavily Research Binding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bind `tavily` as the concrete `class: research` tool of `competitive-source-capture` and add the live-capture discipline (Method §5.1) with a volume cap.

**Architecture:** Studio methodology only (Markdown/YAML) plus one node:test contract test. No code in `src/`, `adapters/`, `platform-core/` or `verticals/`. The agent session executes the tool through the `tavily` plugin.

**Tech Stack:** Markdown + YAML frontmatter, `node --test`, `js-yaml`.

**Spec:** `docs/superpowers/specs/2026-09-23-tavily-research-binding-design.md`

## Global Constraints

- Studio methodology only; nothing under `src/`, `adapters/`, `platform-core/`, `verticals/`.
- No `adapters/`, `clients/` or `/.claude/` tokens in Studio `.md`; templates never contain `state: approved`.
- New versions: skill, method and corpus template all `0.2.0-experimental`, each with a `changelog` whose newest entry equals `version`, `date: "2026-09-23"`, `issue` pointing to the spec.
- Default volume cap: `max_sources_per_competitor` = 10.
- The API key lives in the operator's environment, never in the repository; the agent never asks for it.
- Every phrase a test matches sits on ONE source line (tests use single-line regexes).
- Tests: `node --test --test-concurrency=1 <explicit files>`.
- Commit with explicit paths only; never `git add -A` / `git add .`. The working tree holds another process's uncommitted edits (studio-intelligence, agency, scratch files) — never stage them.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Task 0: Branch (controller)

- [ ] `git checkout -b feat/tavily-research-binding` from `main`.

### Task 1: Live-capture discipline + tavily binding

**Files:**
- Modify: `studio/skills/competitive-source-capture/SKILL.md`
- Modify: `studio/methods/competitive-evidence-discipline.md`
- Modify: `studio/templates/competitive-corpus.template.md`
- Modify: `docs/superpowers/backlog.md`
- Test: `tests/studio/competitive-analysis.test.js` (append test `[11]`)

**Interfaces:**
- Consumes: helpers already in the test file — `readText`, `frontmatter`, constants `CAPTURE_SKILL_PATH`, `METHOD_PATH`, `CORPUS_TEMPLATE_PATH`.
- Produces: nothing consumed later.

- [ ] **Step 1: Append the failing test** at the end of `tests/studio/competitive-analysis.test.js`:

```js
test('[11] live capture binds tavily under the Method §5.1 discipline', async () => {
  const skill = await readText(CAPTURE_SKILL_PATH);
  const sfm = frontmatter(skill);
  assert.deepEqual(sfm.tool_capabilities.map((t) => [t.tool_id, t.class]), [['tavily', 'research']]);
  assert.equal(sfm.changelog[0].version, sfm.version, 'capture skill newest changelog entry must match version');
  assert.match(skill, /plugin `tavily` habilitado/, 'tool availability precondition missing');
  assert.match(skill, /A chave nunca fica no repositório e o agente nunca a pede/, 'key handling rule missing');
  assert.match(skill, /Não usa relatório autônomo de pesquisa \(`research`\) nem trata snippet ou resposta de busca como evidência/, 'research/snippet exclusion missing');
  assert.match(skill, /`max_sources_per_competitor` fontes por concorrente \(padrão 10\)/, 'volume cap missing in skill');

  const method = await readText(METHOD_PATH);
  const mfm = frontmatter(method);
  assert.equal(mfm.changelog[0].version, mfm.version, 'method newest changelog entry must match version');
  assert.ok(method.includes('### 5.1 Captura com ferramenta ao vivo'), 'Method §5.1 heading missing');
  for (const op of ['`search`', '`extract`', '`map` / `crawl`', '`research`']) {
    assert.ok(method.includes(`| ${op} |`), `operation row ${op} missing`);
  }
  assert.match(method, /Snippets e respostas geradas pela busca nunca são evidência/, 'snippet rule missing');
  assert.match(method, /`extract` é a única operação que gera item do corpus/, 'extract-only rule missing');
  assert.match(method, /Proibido: sintetiza e interpreta/, 'research prohibition missing');
  assert.match(method, /nunca tentar de novo por cache, arquivo da web, espelho ou proxy/, 'no-bypass rule missing');

  const corpus = await readText(CORPUS_TEMPLATE_PATH);
  const cfm = frontmatter(corpus);
  assert.equal(cfm.changelog[0].version, cfm.version, 'corpus template newest changelog entry must match version');
  assert.match(corpus, /^\s*max_sources_per_competitor: 10$/m, 'template scope must carry the default cap');
  assert.match(corpus, /`limite de volume`/, 'template must list the volume-cap reason');
  assert.doesNotMatch(corpus, /state:\s*approved/, 'template must not ship pre-approved');
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `[11]` FAILS (tool_id is `web-research`); `[1]`–`[10b]` pass.

- [ ] **Step 3: Edit the capture skill** `studio/skills/competitive-source-capture/SKILL.md`

3a. Frontmatter: `version: "0.1.0-experimental"` → `version: "0.2.0-experimental"`.

3b. Replace the whole `tool_capabilities:` block (the `web-research` item and its comment) with:

```yaml
tool_capabilities:
  - tool_id: tavily
    class: research
    # Busca e extração de páginas públicas, somente leitura, pelo plugin
    # tavily. Um Vertical consumidor pode vincular outra ferramenta
    # class: research, que segue as mesmas regras (Method §5.1). Sem
    # ferramenta vinculada e autenticada: RESEARCH_CAPABILITY_UNAVAILABLE.
changelog:
  - version: "0.2.0-experimental"
    date: "2026-09-23"
    change: >
      Vincula a ferramenta concreta tavily (class: research) no lugar da
      genérica web-research, submete a captura ao vivo ao Method §5.1
      (search só localiza, extract é a única origem de item, research
      proibido) e adiciona o limite max_sources_per_competitor (padrão 10).
    issue: "tavily research binding design spec (docs/superpowers/specs/2026-09-23-tavily-research-binding-design.md)"
```

Keep the trailing `# Concrete Vertical binding ...` comment lines and the closing `---` as they are.

3c. In `## 1. Inputs`, the **Escopo** bullet becomes (one line for the new clause):

```markdown
- **Escopo** — obrigatório: superfícies dentro do escopo (site, blog,
  rede social pública, vagas publicadas) e as explicitamente fora.
  Opcional: `max_sources_per_competitor` (padrão 10).
```

3d. Replace step 2 of `## 2. Framework operacional` with (each sentence on its own line, exactly):

```markdown
2. Resolver uma ferramenta `class: research` vinculada e autenticada.
   A ferramenta `tavily` só está disponível com o plugin `tavily` habilitado e a chave `TAVILY_API_KEY` configurada pelo operador no ambiente.
   A chave nunca fica no repositório e o agente nunca a pede.
   Sem ferramenta disponível, parar a captura ao vivo com `RESEARCH_CAPABILITY_UNAVAILABLE`.
   O operador pode então anexar capturas manuais no formato do corpus
   (`captured_by: manual`); o restante do fluxo não muda.
```

3e. Step 3 gains, after its current last line, these lines:

```markdown
   A captura ao vivo segue a seção 5.1 do Method.
   No máximo `max_sources_per_competitor` fontes por concorrente (padrão 10); as excedentes vão para "Fontes não capturadas" com o motivo `limite de volume`.
```

3f. `## 4. O que esta Skill não faz` gains a last bullet:

```markdown
- Não usa relatório autônomo de pesquisa (`research`) nem trata snippet ou resposta de busca como evidência.
```

- [ ] **Step 4: Edit the method** `studio/methods/competitive-evidence-discipline.md`

4a. Frontmatter: `version: "0.1.0-experimental"` → `version: "0.2.0-experimental"`, and add after `enforced_by_standards:`:

```yaml
changelog:
  - version: "0.2.0-experimental"
    date: "2026-09-23"
    change: >
      Adiciona a §5.1 (captura com ferramenta ao vivo): search só localiza
      URLs, extract é a única operação que gera item do corpus, map/crawl
      ficam no domínio listado, research é proibido, e falhas nunca são
      contornadas por cache, arquivo da web, espelho ou proxy.
    issue: "tavily research binding design spec (docs/superpowers/specs/2026-09-23-tavily-research-binding-design.md)"
```

4b. Insert between the end of `## 5. Regras de captura` and `## 6. O que a análise não pode inferir`:

```markdown
### 5.1 Captura com ferramenta ao vivo

Vale para qualquer ferramenta `class: research`. A tabela usa as operações do plugin `tavily`, a ferramenta declarada pela Skill `competitive-source-capture`.

| Operação | Uso permitido |
|---|---|
| `search` | Apenas localizar URLs dentro do escopo. Snippets e respostas geradas pela busca nunca são evidência. |
| `extract` | `extract` é a única operação que gera item do corpus: trecho curto do conteúdo extraído, `captured_by: tool:<tool_id>`, `captured_at` igual ao momento da recuperação. |
| `map` / `crawl` | Apenas no domínio listado do concorrente e nas superfícies do escopo, dentro do limite de volume; nunca seguir links para fora desse domínio. |
| `research` | Proibido: sintetiza e interpreta, e pode trazer concorrentes não listados. |

- `access_note` registra a operação usada e, para URLs localizadas por busca, a consulta.
- Extração vazia ou bloqueada é `SOURCE_CAPTURE_FAILED`; nunca tentar de novo por cache, arquivo da web, espelho ou proxy para alcançar o que a origem bloqueia.
- Concorrentes que aparecem nos resultados sem estar na lista do operador vão para "Concorrentes sugeridos, não incluídos".
- Páginas públicas de terceiros (imprensa, avaliações) só entram quando sua superfície está no escopo, via `extract`.
- No máximo `max_sources_per_competitor` fontes por concorrente (padrão 10); as excedentes vão para "Fontes não capturadas" com o motivo `limite de volume`.
```

- [ ] **Step 5: Edit the corpus template** `studio/templates/competitive-corpus.template.md`

5a. File frontmatter (the first `---` block): `version: "0.1.0-experimental"` → `version: "0.2.0-experimental"`, and add after `output_skill: competitive-source-capture`:

```yaml
changelog:
  - version: "0.2.0-experimental"
    date: "2026-09-23"
    change: >
      O escopo ganha max_sources_per_competitor (padrão 10) e "Fontes não
      capturadas" passa a aceitar o motivo limite de volume.
    issue: "tavily research binding design spec (docs/superpowers/specs/2026-09-23-tavily-research-binding-design.md)"
```

5b. In the `## Frontmatter do corpus` example block, the `scope:` mapping becomes:

```yaml
scope:
  in: [site, blog, social-publico, vagas]
  out: []
  max_sources_per_competitor: 10
```

5c. The `## 3. Fontes não capturadas` placeholder becomes:

```markdown
<Uma linha por fonte que falhou ou ficou de fora: concorrente, URL, motivo
(`SOURCE_CAPTURE_FAILED`: erro, paywall, login, bloqueio geográfico; ou `limite de volume`).>
```

- [ ] **Step 6: Mark the backlog item** — in `docs/superpowers/backlog.md`, add after the line `Proposed order: 1 → 2 → 3, then 4–7 as the gap analyses dictate.`:

```markdown

Status: item 1 (Tavily) done on 2026-09-23 — spec `docs/superpowers/specs/2026-09-23-tavily-research-binding-design.md`. Next: item 2.
```

- [ ] **Step 7: Run the gates**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js tests/studio/architecture.test.js tests/adapters/w8-architecture.test.js tests/studio/performance-analysis.test.js`
Expected: all pass, including `[11]`.

Run: `grep -nE "adapters/|clients/|/\.claude/" studio/skills/competitive-source-capture/SKILL.md studio/methods/competitive-evidence-discipline.md studio/templates/competitive-corpus.template.md`
Expected: no output.

- [ ] **Step 8: Commit**

```bash
git add tests/studio/competitive-analysis.test.js studio/skills/competitive-source-capture/SKILL.md studio/methods/competitive-evidence-discipline.md studio/templates/competitive-corpus.template.md docs/superpowers/backlog.md
git commit -m "feat(studio): bind tavily as live research tool under Method §5.1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 2: Verification (controller)

- [ ] `npm test`; compare failures against `main` — only the known agency/studio-intelligence failures from the other process's uncommitted work are acceptable.
