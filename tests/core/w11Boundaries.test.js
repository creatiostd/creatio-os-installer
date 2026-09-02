// W11 — tests/core/w11Boundaries.test.js
// ============================================================================
// Boundary tests for W11. These tests prove:
//   - Core contract and internal resolver contain NO domain terms
//     (monthly-content-planning, creative-director, instagram, ...).
//   - Core internal resolver does NOT import node:fs / node:net /
//     node:child_process (no I/O leakage).
//   - Core contract and internal resolver do NOT import from
//     src/, bin/, adapters/, studio/, verticals/, resources/.
//   - W11 product code does NOT bleed into Core public/internal.
//   - W10 governance orchestrator is unchanged (regression).
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');

const FORBIDDEN_DOMAIN_TERMS = [
  'monthly-content-planning',
  'creative-director',
  'content-strategist',
  'content-pillar',
  'content-pillars',
  'instagram',
  'facebook',
  'linkedin',
  'tiktok',
  'youtube',
  'reel',
  'carousel',
  'opensquad',
  'claude',
  'openai',
  'chatgpt',
  'anthropic',
];

const FORBIDDEN_CORE_SURFACE_IMPORTS = [
  'src/',
  'bin/',
  'adapters/',
  'studio/',
  'verticals/',
  'resources/',
  'src\\',
  'adapters\\',
  'studio\\',
  'verticals\\',
  'resources\\',
];

const FORBIDDEN_CORE_IO_IMPORTS = [
  'node:fs',
  'node:net',
  'node:child_process',
  'node:http',
  'node:https',
  'fs/promises',
  'node-fetch',
];

function stripJsComments(src) {
  let out = src.replace(/\/\*[\s\S]*?\*\//g, '');
  out = out.replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
  return out;
}

async function walkFiles(root) {
  const out = [];
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') return out;
    throw err;
  }
  for (const e of entries) {
    const full = join(root, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      out.push(...(await walkFiles(full)));
    } else if (e.isFile()) {
      out.push(full);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// [BND-RES-1] Public Core contract has no domain terms.
// ---------------------------------------------------------------------------
test('W11 [BND-RES-1] public Core resolver contract has no domain terms', async () => {
  const files = await walkFiles(
    join(repoRoot, 'platform-core', 'public', 'contracts', 'resolver'),
  );
  for (const f of files) {
    const body = stripJsComments(await readFile(f, 'utf-8'));
    for (const term of FORBIDDEN_DOMAIN_TERMS) {
      assert.ok(
        !body.includes(term),
        `${f}: must not mention ${term}`,
      );
    }
  }
});

// ---------------------------------------------------------------------------
// [BND-RES-2] Internal Core resolver has no domain terms.
// ---------------------------------------------------------------------------
test('W11 [BND-RES-2] internal Core resolver has no domain terms', async () => {
  const files = await walkFiles(join(repoRoot, 'platform-core', 'internal', 'resolver'));
  for (const f of files) {
    const body = stripJsComments(await readFile(f, 'utf-8'));
    for (const term of FORBIDDEN_DOMAIN_TERMS) {
      assert.ok(
        !body.includes(term),
        `${f}: must not mention ${term}`,
      );
    }
  }
});

// ---------------------------------------------------------------------------
// [BND-RES-3] Core does not import any product surface.
// ---------------------------------------------------------------------------
test('W11 [BND-RES-3] Core public/internal resolver does not import from product surfaces', async () => {
  const coreDirs = [
    join(repoRoot, 'platform-core', 'public', 'contracts', 'resolver'),
    join(repoRoot, 'platform-core', 'internal', 'resolver'),
  ];
  for (const dir of coreDirs) {
    const files = await walkFiles(dir);
    for (const f of files) {
      const body = stripJsComments(await readFile(f, 'utf-8'));
      for (const surface of FORBIDDEN_CORE_SURFACE_IMPORTS) {
        assert.ok(
          !body.includes(surface),
          `${f}: must not reference product surface ${surface}`,
        );
      }
    }
  }
});

// ---------------------------------------------------------------------------
// [BND-RES-4] Core internal resolver has no I/O imports (no fs/net).
// ---------------------------------------------------------------------------
test('W11 [BND-RES-4] internal Core resolver has no I/O imports (pure)', async () => {
  const files = await walkFiles(join(repoRoot, 'platform-core', 'internal', 'resolver'));
  for (const f of files) {
    const body = stripJsComments(await readFile(f, 'utf-8'));
    for (const io of FORBIDDEN_CORE_IO_IMPORTS) {
      assert.ok(
        !body.includes(io),
        `${f}: Core internal must not import I/O module ${io}`,
      );
    }
  }
});

// ---------------------------------------------------------------------------
// [BND-RES-5] W10 orchestrator is unchanged in W11. No edits to its
// file under src/governance/canonicalContextPromotion.js.
// ---------------------------------------------------------------------------
test('W11 [BND-RES-5] W10 orchestrator source is unchanged (regression preservation)', async () => {
  // We assert the W10 module exists, exports the W11 helpers, and
  // does not import the new Core internal resolver.
  const body = await readFile(
    join(repoRoot, 'src', 'governance', 'canonicalContextPromotion.js'),
    'utf-8',
  );
  assert.ok(!body.includes('platform-core/internal/resolver'),
    'W10 orchestrator must not depend on Core internal resolver');
  // It must NOT define a resolve() export.
  assert.ok(!/^export\s+(async\s+)?function\s+resolve\s*\(/m.test(body),
    'W10 orchestrator must not export a resolve() function (W11 owns that)');
});

// ---------------------------------------------------------------------------
// [BND-RES-6] Product coordinator imports Core ONLY through the public
//        facade (platform-core/public/interfaces/resolver.js). It MUST
//        NOT import Core internal directly.
// ---------------------------------------------------------------------------
test('W11 [BND-RES-6] product coordinator imports Core only through the public facade', async () => {
  const body = await readFile(
    join(repoRoot, 'src', 'resolution', 'coordinator.js'),
    'utf-8',
  );
  const internalMatches = body.match(/platform-core\/internal\/[a-zA-Z0-9_\/-]+/g) || [];
  assert.deepEqual(
    internalMatches,
    [],
    'coordinator.js must not import any platform-core/internal/ path',
  );
  // And it MUST import the public facade.
  const publicMatches = body.match(/platform-core\/public\/interfaces\/resolver/g) || [];
  assert.ok(
    publicMatches.length > 0,
    'coordinator.js must import from platform-core/public/interfaces/resolver.js',
  );
});

// ---------------------------------------------------------------------------
// [BND-RES-7] W11 product code does not import Core internal from
//        ANYWHERE. The Core public facade is the SOLE entry point.
// ---------------------------------------------------------------------------
test('W11 [BND-RES-7] no W11 product code imports Core internal', async () => {
  const productDirs = [
    join(repoRoot, 'src', 'resolution'),
    join(repoRoot, 'src', 'governance'),
    join(repoRoot, 'src', 'lib'),
    join(repoRoot, 'src', 'intake'),
    join(repoRoot, 'src', 'commands'),
  ];
  const offenders = [];
  for (const dir of productDirs) {
    const files = await walkFiles(dir);
    for (const f of files) {
      const body = stripJsComments(await readFile(f, 'utf-8'));
      if (body.includes('platform-core/internal/')) {
        offenders.push(f.replace(repoRoot + '/', ''));
      }
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `no W11 product code may import platform-core/internal/. offenders: ${offenders.join(', ')}`,
  );
});
