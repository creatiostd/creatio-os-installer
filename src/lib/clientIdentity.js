// W3 — Client Identity
// ============================================================================
// Client-owned business identity lives at <root>/client-identity.json —
// distinct from:
//   - instance.json   (technical install/version pins)
//   - .creatio-os.json (transitional installer manifest)
//
// W3 contract:
//   - slug is a STABLE DETERMINISTIC kebab-case derived from real wizard
//     input. NEVER random. Idempotent.
//   - Only fields the wizard actually produced are written. Empty/undefined
//     fields are OMITTED — not blanked.
//   - Drift on existing semantic content raises
//     CREATIO_OS_CLIENT_IDENTITY_CONFLICT.
//   - Idempotent re-runs only refresh updatedAt; installedAt is preserved.

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const CLIENT_IDENTITY_FILENAME = 'client-identity.json';
export const CLIENT_IDENTITY_SCHEMA_VERSION = 1;

// Maximum length of the slug, in characters. The slug is a kebab-case
// label derived from the client name/brand; 48 is enough for ~6 words.
const SLUG_MAX_LENGTH = 48;

// Derive a stable kebab-case slug from a wizard-produced client object.
// The slug formula is:
//   1. Take `name` (preferred) or fall back to `brand`.
//   2. ASCII-fold to lowercase; replace any run of non-[a-z0-9] with `-`.
//   3. Dedupe leading/trailing/repeated dashes; cap at SLUG_MAX_LENGTH.
//
// Inputs that produce an empty slug (e.g. { name: '', brand: '' }) yield
// an empty string. Callers are expected to gate on that condition before
// writing client-identity.json.
export function deriveStableClientSlug(client) {
  const source = String(client?.name ?? client?.brand ?? '').trim();
  if (!source) return '';

  // ASCII-fold: lowercase + remove diacritics via NFKD normalization.
  const folded = source
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

  // Strip non-alphanumeric into dashes; dedupe.
  let slug = folded
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');

  if (slug.length > SLUG_MAX_LENGTH) {
    slug = slug.slice(0, SLUG_MAX_LENGTH).replace(/-+$/g, '');
  }
  return slug;
}

// Build the canonical client-identity object from a wizard-produced
// `client` and a `now()` injection. Pure: no I/O, no side effects.
//
// Empty / undefined fields are OMITTED from the result (not blanked).
// `createdAt` is stamped on first build and preserved on re-builds by
// the writer; this function accepts a `createdAt` for that purpose.
export function buildClientIdentity({ client, now = () => new Date().toISOString(), createdAt } = {}) {
  if (!client || typeof client !== 'object') {
    throw new Error('buildClientIdentity: client object is required');
  }

  const slug = deriveStableClientSlug(client);
  if (!slug) {
    throw new Error(
      'buildClientIdentity: cannot derive a stable slug from client. ' +
      'client.name and client.brand are both empty.'
    );
  }

  const out = {
    schemaVersion: CLIENT_IDENTITY_SCHEMA_VERSION,
    slug,
  };

  if (client.name)     out.name = String(client.name);
  if (client.brand)    out.brand = String(client.brand);
  if (client.industry) out.industry = String(client.industry);
  if (client.website)  out.website = String(client.website);

  // social: only include non-empty handles.
  if (client.social && typeof client.social === 'object') {
    const social = {};
    for (const key of Object.keys(client.social)) {
      const value = client.social[key];
      if (value) social[key] = String(value);
    }
    if (Object.keys(social).length > 0) out.social = social;
  }

  const stamp = now();
  out.createdAt = createdAt ?? stamp;
  out.updatedAt = stamp;

  return out;
}

// Fields that constitute semantic identity content. Two identity objects
// are "the same identity" iff they have the same values for these fields
// (createdAt/updatedAt excluded). Drift on any of them = conflict.
function comparableIdentity(identity) {
  if (!identity || typeof identity !== 'object') return null;
  return {
    schemaVersion: identity.schemaVersion,
    slug: identity.slug,
    name: identity.name,
    brand: identity.brand,
    industry: identity.industry,
    website: identity.website,
    social: identity.social,
  };
}

// Read a client-identity file. Returns the parsed object, or null if
// the file is absent. Throws on parse failure (drift) — caller decides
// whether to surface a `CREATIO_OS_CLIENT_IDENTITY_CONFLICT` or recover.
export async function readClientIdentity(targetDir) {
  const fullPath = join(targetDir, CLIENT_IDENTITY_FILENAME);
  let raw;
  try {
    raw = await readFile(fullPath, 'utf-8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const e = new Error(
      `client-identity.json em ${fullPath} nao eh JSON valido: ${err.message}. ` +
      'Resolva manualmente (restaure a partir de backup ou remova o arquivo) ' +
      'antes de rodar "creatio-os init" novamente.'
    );
    e.code = 'CREATIO_OS_CLIENT_IDENTITY_CONFLICT';
    e.detail = { existingSlug: null, reason: 'parse-failure' };
    throw e;
  }
  return parsed;
}

// Write client-identity.json drift-safely.
//
// Idempotency:
//   - File absent            -> write with createdAt/updatedAt = now().
//   - File present + same semantic content -> refresh updatedAt only,
//     preserve createdAt.
//   - File present + different semantic content -> throw
//     CREATIO_OS_CLIENT_IDENTITY_CONFLICT. detail carries existingSlug.
export async function writeClientIdentity(targetDir, identity, {
  now = () => new Date().toISOString(),
} = {}) {
  const fullPath = join(targetDir, CLIENT_IDENTITY_FILENAME);

  // Read existing for drift detection.
  let existing = null;
  try {
    const raw = await readFile(fullPath, 'utf-8');
    existing = JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') {
      existing = null;
    } else {
      const e = new Error(
        `client-identity.json em ${fullPath} nao eh JSON valido. ` +
        'Resolva manualmente antes de rodar "creatio-os init" novamente.'
      );
      e.code = 'CREATIO_OS_CLIENT_IDENTITY_CONFLICT';
      e.detail = { existingSlug: null, reason: 'parse-failure' };
      throw e;
    }
  }

  if (existing) {
    if (existing.schemaVersion !== identity.schemaVersion) {
      const e = new Error(
        `client-identity.json em ${fullPath} tem schemaVersion=${existing.schemaVersion}, ` +
        `esperado ${identity.schemaVersion}. Atualize manualmente ou remova o arquivo.`
      );
      e.code = 'CREATIO_OS_CLIENT_IDENTITY_CONFLICT';
      e.detail = { existingSlug: existing.slug ?? null, reason: 'schema-mismatch' };
      throw e;
    }
    if (JSON.stringify(comparableIdentity(existing)) !== JSON.stringify(comparableIdentity(identity))) {
      const e = new Error(
        `client-identity.json em ${fullPath} diverge do esperado (slug existente=${existing.slug}, ` +
        `slug derivado=${identity.slug}). Edicao manual (drift) ou versao incompativel do installer. ` +
        'Resolva manualmente antes de rodar "creatio-os init" novamente.'
      );
      e.code = 'CREATIO_OS_CLIENT_IDENTITY_CONFLICT';
      e.detail = { existingSlug: existing.slug, derivedSlug: identity.slug, reason: 'content-drift' };
      throw e;
    }
    // Idempotent: refresh updatedAt only, preserve createdAt.
    const refreshed = { ...identity, createdAt: existing.createdAt, updatedAt: now() };
    await writeFile(fullPath, JSON.stringify(refreshed, null, 2) + '\n', 'utf-8');
    return refreshed;
  }

  await writeFile(fullPath, JSON.stringify(identity, null, 2) + '\n', 'utf-8');
  return identity;
}
