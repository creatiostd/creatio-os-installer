import { scaffoldFromSpec } from './scaffold.js';

// LEGACY 17-ROW SPEC — product/legacy compatibility renderer.
//
// This spec is a HISTORICAL ARTIFACT: it predates W3 (instance scaffold) and
// W5 (Studio isolation). The 17 rows it declares include three groups whose
// source of truth lives in `studio/context-templates/` (brand, strategy,
// design-system) and 14 product/legacy placeholder groups whose source of
// truth lives in `src/legacy-templates/`.
//
// W5 FINAL single-authority rule: each legacy spec row declares which
// authoritative source to resolve from. The renderer NEVER copies a
// canonical Studio body into `src/legacy-templates/`; it reads each
// template body directly from its single authoritative source.
//
// W3 fresh installs do NOT wire through this renderer. They wire through
// `scaffoldInstance` in `instanceSpec.js`, which also reads the 15
// canonical bodies from `studio/context-templates/`. Both code paths
// share the same Studio source — that is the single-authority contract.
//
// Allowed per-entry `source` values:
//   - 'studio' : read template body from `studioTemplatesDir/<dir>/<file>`
//                (Studio canonical methodology — single authority).
//   - 'legacy' : read template body from `legacyTemplatesDir/<dir>/<file>`
//                (product/legacy compatibility placeholders).

const STUDIO_GROUPS = new Set(['brand', 'strategy', 'design-system']);

function withSource(entry) {
  return {
    ...entry,
    source: STUDIO_GROUPS.has(entry.dir) ? 'studio' : 'legacy',
  };
}

export const CREATIVE_MARKETING_OS_SPEC = [
  { dir: 'brand', files: ['README.md', 'context.md', 'positioning.md', 'audience.md', 'voice.md', 'messaging.md'] },
  { dir: 'strategy', files: ['README.md', 'objectives.md', 'marketing-strategy.md', 'communication-strategy.md', 'content-pillars.md'] },
  { dir: 'marketing', files: ['README.md'] },
  { dir: 'communication', files: ['README.md'] },
  { dir: 'channels', files: ['README.md'], subdirs: ['instagram', 'facebook', 'linkedin', 'other'] },
  { dir: 'design-system', files: ['README.md', 'foundations.md', 'colors.md', 'typography.md', 'composition.md', 'photography.md', 'visual-language.md'] },
  { dir: 'references', files: ['README.md'], subdirs: ['graphic', 'photography', 'typography', 'editorial', 'social', 'campaigns', 'competitors'] },
  { dir: 'moodboards', files: ['README.md', 'moodboard-template.md'] },
  { dir: 'assets', files: ['README.md'], subdirs: ['logos', 'images', 'icons', 'fonts-reference', 'other'] },
  { dir: 'campaigns', files: ['README.md'] },
  { dir: 'projects', files: ['README.md'] },
  { dir: 'analytics', files: ['README.md'] },
  { dir: 'memory', files: ['README.md'] },
  { dir: 'knowledge', files: ['README.md'] },
  { dir: 'standards', files: ['README.md', { name: 'checklist-qualidade.md', source: 'skill' }] },
  { dir: 'workflows', files: ['README.md', { name: 'briefing-diario.md', source: 'skill' }] },
  { dir: 'templates', files: ['README.md', { name: 'roteiro-autoridade.md', source: 'skill' }] },
].map(withSource);

// Render the legacy 17-row compatibility tree.
//
// Both `studioTemplatesDir` and `legacyTemplatesDir` are REQUIRED: the
// legacy 17-row spec declares template bodies from BOTH sources. We do
// NOT accept a single `templatesDir` because that would force a copy of
// the 15 Studio canonical bodies into `src/legacy-templates/`, violating
// the W5 FINAL single-authority rule.
//
// Skill-sourced files (where `file.source === 'skill'`) are still read
// from `skillReferencesDir`, which is unrelated to the template sources.
export async function scaffoldCreativeMarketingOS(
  targetDir,
  { client, studioTemplatesDir, legacyTemplatesDir, skillReferencesDir }
) {
  if (!studioTemplatesDir) {
    throw new Error(
      'scaffoldCreativeMarketingOS requires studioTemplatesDir (the authoritative Studio canonical source at studio/context-templates/)'
    );
  }
  if (!legacyTemplatesDir) {
    throw new Error(
      'scaffoldCreativeMarketingOS requires legacyTemplatesDir (the product/legacy compatibility placeholders at src/legacy-templates/)'
    );
  }
  await scaffoldFromSpec(targetDir, CREATIVE_MARKETING_OS_SPEC, {
    studioTemplatesDir,
    legacyTemplatesDir,
    skillReferencesDir,
    vars: { client },
  });
}
