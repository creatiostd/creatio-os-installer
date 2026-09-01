// W1 — Architecture-boundary harness (corrective)
// ================================================
//
// Mecanismo PASSIVO que PROVA que um linter de fronteiras de dominio funciona
// sobre fixtures sinteticas. NAO enforca contra o repo atual (as raizes
// alvo `platform-core/`, `studio/`, `verticals/`, `adapters/`, `product/`
// ainda nao existem). Waves futuras (W2+) ativarao o enforcement.
//
// Regras (W1 referencia, sem enforcement real):
//   - core: nao importa studio, vertical, client, adapters
//   - core: nao contem adapters concretos
//   - studio: nao importa client
//   - studio: nao importa vertical (a menos que a arquitetura permita)
//   - vertical: nao code-dep em client
//   - platform-core/** nao importa studio, verticals, client, top-level adapters
//   - qualquer consumer fora de platform-core NAO pode importar
//     platform-core/internal/** (apenas /public/ e' cross-domain)
//   - adapters concretos NAO vivem sob platform-core/ (devem viver em
//     adapters/<name>/<impl>/...). Apenas platform-core/public/interfaces/
//     de adapter sao permitidas.
//
// O harness valida que essas regras sao DETECTAVEIS via um linter simples
// (scan de imports em arquivos JS) contra fixtures sinteticas.
//
// Formas de import suportadas (testadas):
//   - import ... from "..."
//   - import "..."
//   - require("...")
//   - import("...") (dynamic)
//   - paths absolutos por nome-de-root (ex: "studio/foo")
//   - paths relativos "./...", "../..." (RESOLVIDOS contra o arquivo de
//     origem para classificacao de dominio)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp,
  mkdir,
  writeFile,
  rm,
  readFile,
  readdir,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep, dirname, resolve, isAbsolute } from 'node:path';

// ===========================================================================
// Domain classification
// ===========================================================================

/**
 * Dado o primeiro segmento de um caminho (relativo ao fixture root),
 * classifica o dominio. Retorna `null` se nao for um root conhecido
 * (nao gera violacao).
 */
function classifyDomain(firstSeg) {
  if (!firstSeg) return null;
  if (firstSeg === 'core' || firstSeg === 'platform-core') return 'platform-core';
  if (firstSeg === 'studio') return 'studio';
  if (firstSeg === 'verticals' || firstSeg === 'vertical') return 'verticals';
  if (firstSeg === 'client') return 'client';
  if (firstSeg === 'adapters') return 'adapters';
  if (firstSeg === 'product') return 'product';
  return null;
}

/**
 * Dado um caminho de import resolvido (relativo ao fixture root, normalizado,
 * com separadores de plataforma), extrai:
 *   - fromDomain: dominio do arquivo que importa
 *   - toDomain: dominio alvo
 *   - toPath: caminho normalizado (string)
 *   - toKind: 'public' | 'internal' | 'interface' | 'concrete-adapter' |
 *             'plain' (default)
 *   - resolvedRelative: se foi resolvido a partir de import relativo
 */
function classifyImport(fromRelPath, importSpec) {
  // importSpec ja resolvido (relativo ao fixture root, normalizado)
  const parts = importSpec.split('/').filter(Boolean);
  const toDomain = classifyDomain(parts[0]);
  if (!toDomain) {
    return { toDomain: null, toPath: importSpec, toKind: 'plain' };
  }
  // Refinamento por sub-segmento
  let toKind = 'plain';
  if (toDomain === 'platform-core') {
    if (parts[1] === 'internal') toKind = 'internal';
    else if (parts[1] === 'public') toKind = 'public';
    else if (parts[1] === 'interfaces' && parts[2] && parts[2].startsWith('adapter'))
      toKind = 'interface';
    else if (parts[1] === 'adapters') toKind = 'concrete-adapter';
  }
  const fromParts = fromRelPath.split('/').filter(Boolean);
  const fromDomain = classifyDomain(fromParts[0]);
  return {
    fromDomain,
    toDomain,
    toPath: importSpec,
    toKind,
    fromPath: fromRelPath,
    resolvedRelative: importSpec.startsWith('./') || importSpec.startsWith('../'),
  };
}

// ===========================================================================
// Forbidden rules
// ===========================================================================

/**
 * Cada regra recebe { fromDomain, toDomain, toPath, toKind, fromPath }
 * e retorna uma string com a regra violada ou null.
 */
const FORBIDDEN_RULES_V2 = [
  // core/platform-core NAO importa outros dominios (exceto platform-core/* publico)
  (ctx) => {
    if (ctx.fromDomain !== 'platform-core') return null;
    if (ctx.toDomain === 'studio') return 'platform-core nao pode importar studio';
    if (ctx.toDomain === 'verticals') return 'platform-core nao pode importar verticals';
    if (ctx.toDomain === 'client') return 'platform-core nao pode importar client';
    if (ctx.toDomain === 'adapters') return 'platform-core nao pode importar top-level adapters concretos';
    return null;
  },
  // platform-core NAO contem adapters concretos (apenas interfaces em public/)
  (ctx) => {
    if (ctx.fromDomain !== 'platform-core') return null;
    if (ctx.toKind === 'concrete-adapter') {
      return 'platform-core/adapters/** e proibido; adapters concretos vivem em adapters/';
    }
    return null;
  },
  // SEMANTICA W1 FINAL: platform-core/internal/ e PRIVADO de platform-core.
  // platform-core pode importar seu proprio /internal/ (auto-consumo).
  // O gate contra /internal/ se aplica APENAS a consumidores cross-domain.
  // (regra abaixo trata product/adapters/verticals/studio.)
  //
  // (Nenhuma regra aqui; este comentario documenta a politica.
  //  A auto-permissao NAO precisa de regra positiva — basta NAO listar
  //  platform-core como fromDomain nas regras cross-domain.)
  //
  // studio NAO importa client nem verticals
  (ctx) => {
    if (ctx.fromDomain !== 'studio') return null;
    if (ctx.toDomain === 'client') return 'studio nao pode importar client';
    if (ctx.toDomain === 'verticals') return 'studio nao pode importar verticals';
    return null;
  },
  // verticals NAO code-dep em client
  (ctx) => {
    if (ctx.fromDomain !== 'verticals') return null;
    if (ctx.toDomain === 'client') return 'verticals nao pode importar client (code dependency)';
    return null;
  },
  // product NAO pode importar platform-core/internal
  (ctx) => {
    if (ctx.toDomain !== 'platform-core') return null;
    if (ctx.toKind !== 'internal') return null;
    if (ctx.fromDomain === 'platform-core') return null; // auto-consumo permitido
    if (ctx.fromDomain === 'product') {
      return 'product nao pode importar platform-core/internal (use /public)';
    }
    return null;
  },
  // adapters NAO pode importar platform-core/internal
  (ctx) => {
    if (ctx.toDomain !== 'platform-core') return null;
    if (ctx.toKind !== 'internal') return null;
    if (ctx.fromDomain === 'platform-core') return null; // auto-consumo permitido
    if (ctx.fromDomain === 'adapters') {
      return 'adapters nao pode importar platform-core/internal';
    }
    return null;
  },
  // verticals NAO pode importar platform-core/internal
  (ctx) => {
    if (ctx.toDomain !== 'platform-core') return null;
    if (ctx.toKind !== 'internal') return null;
    if (ctx.fromDomain === 'platform-core') return null; // auto-consumo permitido
    if (ctx.fromDomain === 'verticals') {
      return 'verticals nao pode importar platform-core/internal';
    }
    return null;
  },
  // studio NAO pode importar platform-core/internal
  (ctx) => {
    if (ctx.toDomain !== 'platform-core') return null;
    if (ctx.toKind !== 'internal') return null;
    if (ctx.fromDomain === 'platform-core') return null; // auto-consumo permitido
    if (ctx.fromDomain === 'studio') {
      return 'studio nao pode importar platform-core/internal';
    }
    return null;
  },
  // client NAO pode importar platform-core/internal
  (ctx) => {
    if (ctx.toDomain !== 'platform-core') return null;
    if (ctx.toKind !== 'internal') return null;
    if (ctx.fromDomain === 'platform-core') return null; // auto-consumo permitido
    if (ctx.fromDomain === 'client') {
      return 'client nao pode importar platform-core/internal';
    }
    return null;
  },
];

// ===========================================================================
// Import extraction + relative-path resolution
// ===========================================================================

/**
 * Extrai todas as strings de import de um arquivo JS, com a forma bruta
 * do specifier (./x, ../x, studio/x, etc.).
 */
function extractRawImports(src) {
  const out = [];
  const patterns = [
    /(?:import|export)\s+[^"']*?from\s+["']([^"']+)["']/g,
    /import\s+["']([^"']+)["']/g,
    /require\s*\(\s*["']([^"']+)["']\s*\)/g,
    /import\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(src)) !== null) out.push(m[1]);
  }
  return out;
}

/**
 * Resolve um import specifier para um caminho RELATIVO AO FIXTURE ROOT,
 * normalizado, e retorna tambem `wasRelative`.
 *
 * - "studio/x"  -> "studio/x"  (wasRelative=false)
 * - "./x"       -> "<dir of fromFile>/x" resolvido e tornado relativo ao root
 * - "../x"      -> idem
 *
 * Pacotes npm (sem "/") nao sao classificados como dominio — recebem
 * um prefixo especial "__npm__/<name>" para que o linter os ignore
 * (classifyDomain retornara null).
 */
function resolveImportToFixturePath(importSpec, fromFileAbs, fixtureRoot) {
  // Pacote npm: "lodash", "node:fs", "@scope/pkg" — nao tem dominio
  if (!importSpec.startsWith('.') && !importSpec.startsWith('/') && !/^[a-zA-Z0-9_-]+(\/|$)/.test(importSpec) && !importSpec.includes('/')) {
    return { resolved: null, wasRelative: false, isNpm: true };
  }
  if (importSpec.startsWith('node:')) {
    return { resolved: null, wasRelative: false, isNpm: true };
  }
  // @scope/pkg/sub — npm scoped
  if (importSpec.startsWith('@') && !importSpec.includes('/..') && !importSpec.startsWith('@/')) {
    // tentar distinguir scoped npm de path relativo "@/foo" (raro)
    // Heuristica: se o segundo segmento NAO parece um path interno,
    // trate como npm. Aqui simplificamos: qualquer coisa que comece com
    // "@<name>/<pkg>" e nao tenha "/" subsequente como path component
    // eh tratada como npm.
    const segs = importSpec.split('/');
    if (segs.length <= 2 || (segs[1] && !segs[1].includes('.'))) {
      return { resolved: null, wasRelative: false, isNpm: true };
    }
  }
  if (importSpec.startsWith('.')) {
    const fromDir = dirname(fromFileAbs);
    const abs = resolve(fromDir, importSpec);
    // Normalizar removendo extensao (.js/.ts) e decorando como path
    const relToRoot = relative(fixtureRoot, abs);
    if (relToRoot.startsWith('..')) {
      // Sai do fixture — ignora
      return { resolved: null, wasRelative: true, isNpm: false };
    }
    return {
      resolved: relToRoot.split(sep).join('/'),
      wasRelative: true,
      isNpm: false,
    };
  }
  // Absolute-style ou root-style "studio/x" / "platform-core/x"
  return {
    resolved: importSpec.split(sep).join('/'),
    wasRelative: false,
    isNpm: false,
  };
}

async function listJsFiles(root) {
  const out = [];
  const walk = async (dir, depth = 0) => {
    if (depth > 5) return;
    const items = await readdir(dir, { withFileTypes: true });
    for (const it of items) {
      const p = join(dir, it.name);
      if (it.isDirectory()) {
        await walk(p, depth + 1);
      } else if (it.isFile() && /\.(js|ts|mjs|cjs)$/.test(it.name)) {
        out.push(p);
      }
    }
  };
  await walk(root);
  return out;
}

/**
 * Scan estrutural: detecta a PRESENCA FISICA de adapters concretos sob
 * platform-core/adapters/<concrete>/, independentemente de qualquer
 * import. Concrete adapters pertencem a adapters/<adapter-id>/.
 *
 * Retorna uma lista de violacoes estruturais. Cada violacao contem
 * o path do diretorio problematico (em relacao ao fixture root).
 */
async function lintFixtureStructural(root) {
  const violations = [];
  const top = join(root, 'platform-core', 'adapters');
  let entries;
  try {
    entries = await readdir(top, { withFileTypes: true });
  } catch {
    return violations;
  }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    violations.push({
      file: `platform-core/adapters/${e.name}/`,
      importTarget: null,
      importSpec: null,
      wasRelative: false,
      rule: `adapters concretos NAO vivem em platform-core/adapters/${e.name}/ (devem viver em adapters/${e.name}/)`,
      ctx: { structural: true, kind: 'concrete-adapter-ownership', path: `platform-core/adapters/${e.name}/` },
    });
  }
  return violations;
}

/**
 * Roda o linter de fronteiras contra uma arvore-sintetica e retorna
 * a lista de violacoes encontradas.
 *
 * Inclui:
 *   - violacoes de import (regras FORBIDDEN_RULES_V2)
 *   - violacoes estruturais (lintFixtureStructural) — NAO dependem de
 *     nenhum import.
 *
 * `fromFilter` (opcional): restringe a verificacao a arquivos cujo
 * primeiro segmento casa a regex. Util para testes especificos.
 */
async function lintFixture(root, fromFilter = null) {
  const violations = [];
  // 1) scan estrutural (independente de imports)
  const structural = await lintFixtureStructural(root);
  violations.push(...structural);
  // 2) scan de imports
  const files = await listJsFiles(root);
  for (const f of files) {
    const fromRel = relative(root, f).split(sep).join('/');
    const fromParts = fromRel.split('/').filter(Boolean);
    if (fromFilter && !fromFilter.test(fromParts[0] + '/')) continue;
    const src = await readFile(f, 'utf-8');
    const raws = extractRawImports(src);
    for (const raw of raws) {
      const { resolved, wasRelative, isNpm } = resolveImportToFixturePath(raw, f, root);
      if (isNpm || !resolved) continue;
      const ctx = classifyImport(fromRel, resolved);
      if (!ctx.toDomain) continue;
      for (const rule of FORBIDDEN_RULES_V2) {
        const v = rule(ctx);
        if (v) {
          violations.push({
            file: fromRel,
            importTarget: resolved,
            importSpec: raw,
            wasRelative,
            rule: v,
            ctx,
          });
          break;
        }
      }
    }
  }
  return violations;
}

// ===========================================================================
// Tests
// ===========================================================================

// ---- Pass cases (verde) ----

test('PASS: studio importa platform-core/public/ (root-style)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'studio', 'src'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'public'), { recursive: true });
    await writeFile(
      join(root, 'studio', 'src', 'index.js'),
      `import { x } from "platform-core/public/api.js";\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'public', 'api.js'),
      `export const x = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 0, `espera 0 violacoes; obteve ${JSON.stringify(v)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('PASS: studio importa platform-core/public/ (relative)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'studio', 'src'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'public'), { recursive: true });
    await writeFile(
      join(root, 'studio', 'src', 'index.js'),
      `import { x } from "../../platform-core/public/api.js";\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'public', 'api.js'),
      `export const x = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 0, `espera 0 violacoes; obteve ${JSON.stringify(v)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('PASS: vertical importa platform-core/public/ (root-style)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'verticals', 'monthly-content-planning'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'public'), { recursive: true });
    await writeFile(
      join(root, 'verticals', 'monthly-content-planning', 'index.js'),
      `import { x } from "platform-core/public/contracts.js";\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'public', 'contracts.js'),
      `export const x = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 0, `espera 0 violacoes; obteve ${JSON.stringify(v)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('PASS: vertical importa platform-core/public/ (relative)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'verticals', 'monthly-content-planning'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'public'), { recursive: true });
    await writeFile(
      join(root, 'verticals', 'monthly-content-planning', 'index.js'),
      `import { x } from "../../platform-core/public/contracts.js";\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'public', 'contracts.js'),
      `export const x = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 0, `espera 0 violacoes; obteve ${JSON.stringify(v)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('PASS: vertical com dados opacos de client (sem import de client code)', async () => {
  // Caracterizacao do gate CODE-vs-DATA: a vertical recebe um identificador
  // de contrato como dado, nao como import. O linter nao dispara porque
  // nao ha code dependency em client/.
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'verticals', 'monthly-content-planning'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'public'), { recursive: true });
    await writeFile(
      join(root, 'verticals', 'monthly-content-planning', 'index.js'),
      `
import { ClientContract } from "platform-core/public/contracts.js";
export function run(contract /* dado opaco, nao import */) {
  if (!(contract instanceof ClientContract)) {
    throw new Error("not a contract");
  }
  return contract.id; // ID eh um valor, nao uma import
}
      `,
    );
    await writeFile(
      join(root, 'platform-core', 'public', 'contracts.js'),
      `export class ClientContract { constructor(id){ this.id = id; } }\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 0, `espera 0 violacoes; obteve ${JSON.stringify(v)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('PASS: imports relativos internos ao proprio dominio (./ e ../) nao geram violacao', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'studio', 'src', 'internal'), { recursive: true });
    await writeFile(
      join(root, 'studio', 'src', 'index.js'),
      `import { x } from "./internal/x.js";\nimport { y } from "../other.js";\n`,
    );
    await writeFile(
      join(root, 'studio', 'src', 'internal', 'x.js'),
      `export const x = 1;\n`,
    );
    await writeFile(
      join(root, 'studio', 'src', 'other.js'),
      `export const y = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 0, `espera 0 violacoes; obteve ${JSON.stringify(v)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('PASS: plataforma-core importa platform-core/public/ (auto-consumo)', async () => {
  // platform-core usando seu proprio /public/ de forma cross-module
  // interna. Nao viola. (auto-consumo de /internal/ seria resolvido
  // de outra forma e a regra de /internal/ e' para CROSS-DOMAIN.)
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'src', 'mod'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'public'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'src', 'mod', 'index.js'),
      `import { x } from "../../public/api.js";\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'public', 'api.js'),
      `export const x = 1;\n`,
    );
    const v = await lintFixture(root);
    // platform-core nao tem restricao contra platform-core/public.
    assert.equal(v.length, 0, `espera 0 violacoes; obteve ${JSON.stringify(v)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('PASS: platform-core importa platform-core/internal/ (auto-consumo, root-style)', async () => {
  // SEMANTICA W1 FINAL: platform-core/internal/ e PRIVADO de platform-core.
  // platform-core pode importar seu proprio /internal/. Apenas consumidores
  // CROSS-DOMAIN (product, adapters, verticals, studio, client) sao barrados.
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'internal'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'internal', 'a.js'),
      `import { b } from "./b.js";\nexport const a = 1 + b;\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'internal', 'b.js'),
      `export const b = 2;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 0, `espera 0 violacoes; obteve ${JSON.stringify(v)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('PASS: platform-core importa platform-core/internal/ (auto-consumo, relative)', async () => {
  // Mesmo principio, com caminho relativo. platform-core/src/mod/a.js
  // importa platform-core/internal/b.js via ../../internal/b.js. Permitido.
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'src', 'mod'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'internal'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'src', 'mod', 'a.js'),
      `import { b } from "../../internal/b.js";\nexport const a = 1 + b;\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'internal', 'b.js'),
      `export const b = 2;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 0, `espera 0 violacoes; obteve ${JSON.stringify(v)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('PASS: imports npm (node:fs, lodash) sao ignorados', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'studio', 'src'), { recursive: true });
    await writeFile(
      join(root, 'studio', 'src', 'index.js'),
      `import fs from "node:fs";\nimport _ from "lodash";\nimport x from "@scope/pkg";\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 0, `espera 0 violacoes; obteve ${JSON.stringify(v)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

// ---- Violation cases (vermelho esperado) ----

test('FAIL: studio importa platform-core/internal/ (root-style)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'studio', 'src'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'internal'), { recursive: true });
    await writeFile(
      join(root, 'studio', 'src', 'index.js'),
      `import { x } from "platform-core/internal/secret.js";\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'internal', 'secret.js'),
      `export const x = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /platform-core\/internal/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: studio importa platform-core/internal/ (relative)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'studio', 'src'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'internal'), { recursive: true });
    await writeFile(
      join(root, 'studio', 'src', 'index.js'),
      `import { x } from "../../platform-core/internal/secret.js";\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'internal', 'secret.js'),
      `export const x = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /platform-core\/internal/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: vertical importa platform-core/internal/', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'verticals', 'monthly-content-planning'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'internal'), { recursive: true });
    await writeFile(
      join(root, 'verticals', 'monthly-content-planning', 'index.js'),
      `import { x } from "platform-core/internal/secret.js";\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'internal', 'secret.js'),
      `export const x = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /platform-core\/internal/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: product importa platform-core/internal/', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'product', 'bin'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'internal'), { recursive: true });
    await writeFile(
      join(root, 'product', 'bin', 'cli.js'),
      `import { x } from "platform-core/internal/secret.js";\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'internal', 'secret.js'),
      `export const x = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /platform-core\/internal/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: adapters importa platform-core/internal/', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'adapters', 'opensquad'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'internal'), { recursive: true });
    await writeFile(
      join(root, 'adapters', 'opensquad', 'index.js'),
      `import { x } from "platform-core/internal/secret.js";\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'internal', 'secret.js'),
      `export const x = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /platform-core\/internal/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: platform-core importa studio/ (root-style)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'src'), { recursive: true });
    await mkdir(join(root, 'studio', 'src'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'src', 'index.js'),
      `import { x } from "studio/src/thing.js";\n`,
    );
    await writeFile(
      join(root, 'studio', 'src', 'thing.js'),
      `export const x = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /nao pode importar studio/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: platform-core importa verticals/ (root-style)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'src'), { recursive: true });
    await mkdir(join(root, 'verticals', 'monthly-content-planning'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'src', 'index.js'),
      `import { x } from "verticals/monthly-content-planning/blueprint.js";\n`,
    );
    await writeFile(
      join(root, 'verticals', 'monthly-content-planning', 'blueprint.js'),
      `export const x = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /nao pode importar verticals/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: platform-core importa client/ (root-style)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'src'), { recursive: true });
    await mkdir(join(root, 'client', 'impl'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'src', 'index.js'),
      `import { c } from "client/impl/handler.js";\n`,
    );
    await writeFile(
      join(root, 'client', 'impl', 'handler.js'),
      `export const c = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /nao pode importar client/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: platform-core importa top-level adapters/ (concrete)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'src'), { recursive: true });
    await mkdir(join(root, 'adapters', 'opensquad'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'src', 'index.js'),
      `import { a } from "adapters/opensquad/impl.js";\n`,
    );
    await writeFile(
      join(root, 'adapters', 'opensquad', 'impl.js'),
      `export const a = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /nao pode importar top-level adapters/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: platform-core CONCRETE adapter fisicamente em platform-core/adapters/', async () => {
  // O linter detecta adaptador concreto vivendo em platform-core/adapters/...
  // por dois motivos complementares:
  //   (a) scan estrutural (independente de import): a presenca do diretorio
  //       platform-core/adapters/<concrete>/ ja dispara a regra.
  //   (b) regra de import: importar de platform-core/adapters/** de dentro
  //       de platform-core tbm dispara.
  // Aqui ambos os sinais estao presentes, mas basta um.
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'adapters', 'opensquad'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'public'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'public', 'consumer.js'),
      `import { a } from "../adapters/opensquad/impl.js";\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'adapters', 'opensquad', 'impl.js'),
      `export const a = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.ok(v.length >= 1, `espera >=1 violacao; obteve ${JSON.stringify(v)}`);
    const hasStructural = v.some((x) => x.ctx && x.ctx.structural === true);
    const hasImportRule = v.some((x) => /adapters concretos/i.test(x.rule));
    assert.ok(hasStructural || hasImportRule, `espera sinal estrutural OU regra de import; obteve ${JSON.stringify(v)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: platform-core/adapters/local-fs (concrete local-fs adapter dentro de platform-core)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'adapters', 'local-fs'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'public'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'public', 'consumer.js'),
      `import { fs } from "../adapters/local-fs/impl.js";\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'adapters', 'local-fs', 'impl.js'),
      `export const fs = {};\n`,
    );
    const v = await lintFixture(root);
    assert.ok(v.length >= 1, `espera >=1 violacao; obteve ${JSON.stringify(v)}`);
    const hasStructural = v.some((x) => x.ctx && x.ctx.structural === true);
    const hasImportRule = v.some((x) => /adapters concretos/i.test(x.rule));
    assert.ok(hasStructural || hasImportRule, `espera sinal estrutural OU regra de import; obteve ${JSON.stringify(v)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: studio importa client/ (root-style)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'studio', 'src'), { recursive: true });
    await mkdir(join(root, 'client', 'impl'), { recursive: true });
    await writeFile(
      join(root, 'studio', 'src', 'index.js'),
      `import { c } from "client/impl/x.js";\n`,
    );
    await writeFile(
      join(root, 'client', 'impl', 'x.js'),
      `export const c = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /studio nao pode importar client/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: studio importa verticals/ (root-style)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'studio', 'src'), { recursive: true });
    await mkdir(join(root, 'verticals', 'monthly-content-planning'), { recursive: true });
    await writeFile(
      join(root, 'studio', 'src', 'index.js'),
      `import { v } from "verticals/monthly-content-planning/v.js";\n`,
    );
    await writeFile(
      join(root, 'verticals', 'monthly-content-planning', 'v.js'),
      `export const v = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /studio nao pode importar verticals/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: vertical importa client/ (root-style)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'verticals', 'monthly-content-planning'), { recursive: true });
    await mkdir(join(root, 'client', 'impl'), { recursive: true });
    await writeFile(
      join(root, 'verticals', 'monthly-content-planning', 'index.js'),
      `import { c } from "client/impl/y.js";\n`,
    );
    await writeFile(
      join(root, 'client', 'impl', 'y.js'),
      `export const c = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /verticals nao pode importar client/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL: vertical importa client/ (relative)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'verticals', 'monthly-content-planning'), { recursive: true });
    await mkdir(join(root, 'client', 'impl'), { recursive: true });
    await writeFile(
      join(root, 'verticals', 'monthly-content-planning', 'index.js'),
      `import { c } from "../../client/impl/y.js";\n`,
    );
    await writeFile(
      join(root, 'client', 'impl', 'y.js'),
      `export const c = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /verticals nao pode importar client/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

// ---- Caracterizacoes de comportamento do linter ----

test('CARACTERIZACAO: caminho fora do fixture (../ alem da raiz) e ignorado', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'studio', 'src'), { recursive: true });
    await writeFile(
      join(root, 'studio', 'src', 'index.js'),
      `import { x } from "../../../outside-fixture/x.js";\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 0, `espera 0 violacoes; obteve ${JSON.stringify(v)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('CARACTERIZACAO: caminhos absolutos reais (/) sao tratados como root-style', async () => {
  // Ex.: "/studio/src/thing.js" e' tratado como "studio/src/thing.js"
  // para o classificador de dominio.
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'src'), { recursive: true });
    await mkdir(join(root, 'client', 'impl'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'src', 'index.js'),
      `import { c } from "/client/impl/y.js";\n`,
    );
    await writeFile(
      join(root, 'client', 'impl', 'y.js'),
      `export const c = 1;\n`,
    );
    const v = await lintFixture(root);
    // Heuristica: a string "/client/impl/y.js" NAO e' resolvida
    // relativamente; ela sera classificada como root-style "client/impl/y.js"
    // (porque isAbsolute("/...") == true mas o spec NAO comeca com "."
    // e NAO e' npm). Doc: ver resolveImportToFixturePath. Se a regra
    // mudar no futuro, este teste quebrara — sinal de mudanca.
    assert.equal(v.length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('CARACTERIZACAO: CommonJS require() e processado pelo linter', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'src'), { recursive: true });
    await mkdir(join(root, 'studio', 'src'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'src', 'index.cjs'),
      `const x = require("studio/src/thing.js");\n`,
    );
    await writeFile(
      join(root, 'studio', 'src', 'thing.js'),
      `module.exports = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /nao pode importar studio/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('CARACTERIZACAO: dynamic import() e processado pelo linter', async () => {
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'src'), { recursive: true });
    await mkdir(join(root, 'studio', 'src'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'src', 'index.js'),
      `async function f(){ const m = await import("studio/src/thing.js"); }\n`,
    );
    await writeFile(
      join(root, 'studio', 'src', 'thing.js'),
      `export const x = 1;\n`,
    );
    const v = await lintFixture(root);
    assert.equal(v.length, 1);
    assert.match(v[0].rule, /nao pode importar studio/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

// ---- W1 FINAL: structural concrete-adapter ownership (import-independent) ----

test('FAIL ESTRUTURAL: platform-core/adapters/<concrete>/ detectado SEM nenhum import', async () => {
  // O scan estrutural detecta a PRESENCA FISICA do diretorio
  // platform-core/adapters/<concrete>/, mesmo se NENHUM arquivo no fixture
  // o importar. Isto reflete a regra arquitetural: concrete adapters
  // pertencem a adapters/<adapter-id>/, nao a platform-core/adapters/<id>/.
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    // Apenas o diretorio problematico, sem nenhum arquivo .js alem
    // do proprio adapter (que tampouco eh importado).
    await mkdir(join(root, 'platform-core', 'adapters', 'opensquad'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'adapters', 'opensquad', 'index.js'),
      `export const ok = true;\n`,
    );
    const v = await lintFixture(root);
    assert.ok(v.length >= 1, `espera >=1 violacao estrutural; obteve ${JSON.stringify(v)}`);
    const structural = v.filter((x) => x.ctx && x.ctx.structural === true);
    assert.equal(structural.length, 1, `espera 1 violacao estrutural; obteve ${JSON.stringify(structural)}`);
    assert.match(structural[0].rule, /adapters concretos NAO vivem em platform-core\/adapters\/opensquad\//);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('FAIL ESTRUTURAL: platform-core/adapters/local-fs detectado SEM nenhum import', async () => {
  // Mesmo principio para local-fs. Zero imports no fixture.
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'adapters', 'local-fs'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'adapters', 'local-fs', 'index.js'),
      `export const fs = {};\n`,
    );
    const v = await lintFixture(root);
    assert.ok(v.length >= 1, `espera >=1 violacao estrutural; obteve ${JSON.stringify(v)}`);
    const structural = v.filter((x) => x.ctx && x.ctx.structural === true);
    assert.equal(structural.length, 1, `espera 1 violacao estrutural; obteve ${JSON.stringify(structural)}`);
    assert.match(structural[0].rule, /adapters concretos NAO vivem em platform-core\/adapters\/local-fs\//);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('PASS ESTRUTURAL: platform-core sem /adapters/ NAO dispara scan estrutural', async () => {
  // Contrapositivo: se a pasta platform-core/adapters/ nao existe, o scan
  // estrutural nao dispara. Apenas platform-core/public/ e
  // platform-core/internal/ sao permitidos como filhos diretos de
  // platform-core.
  const root = await mkdtemp(join(tmpdir(), 'w1-bnd-'));
  try {
    await mkdir(join(root, 'platform-core', 'public'), { recursive: true });
    await mkdir(join(root, 'platform-core', 'internal'), { recursive: true });
    await writeFile(
      join(root, 'platform-core', 'public', 'api.js'),
      `export const x = 1;\n`,
    );
    await writeFile(
      join(root, 'platform-core', 'internal', 'helper.js'),
      `export const h = 1;\n`,
    );
    const v = await lintFixture(root);
    const structural = v.filter((x) => x.ctx && x.ctx.structural === true);
    assert.equal(structural.length, 0, `espera 0 violacoes estruturais; obteve ${JSON.stringify(structural)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
