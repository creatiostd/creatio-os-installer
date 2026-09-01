import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function renderTemplate(content, vars) {
  return content.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path) => {
    const value = path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), vars);
    return value == null ? '' : String(value);
  });
}

// W3 + W5 FINAL: scaffoldFromSpec supports a per-entry `kind` switch
// AND a per-entry `source` switch for the legacy 17-row spec.
//
//   kind: undefined / 'standard'  (default)  -> legacy spec flow:
//     - mkdir entry.dir + each entry.subdir
//     - for each file: read source/<entry.dir>/<name> (or skill source)
//       and write to <entry.dir>/<name>, renderTemplate'd.
//   kind: 'managed' | 'empty' | 'domain'  -> mkdir-only:
//     - mkdir entry.dir + each entry.subdir. No files written.
//   kind: 'canonical-context' -> NOT handled here. The W3 spec's
//     canonical-context row is rendered by `scaffoldInstance` in
//     instanceSpec.js, which knows the source-to-target mapping for the
//     15 templates.
//
// Per-entry `source` (only meaningful for `kind: 'standard'`):
//   source: 'studio' -> read body from `studioTemplatesDir/<dir>/<name>`
//   source: 'legacy' -> read body from `legacyTemplatesDir/<dir>/<name>`
//   source: 'skill'  -> read body from `skillReferencesDir/<name>` (per-file)
//   (no `source`)   -> read body from `templatesDir/<dir>/<name>` (legacy
//                      single-source fallback; deprecated by W5 FINAL for
//                      legacy 17-row spec; preserved here for any other
//                      caller that already uses a single templatesDir).
//
// The `studioTemplatesDir` / `legacyTemplatesDir` two-source model is
// the W5 FINAL single-authority rule: a canonical Studio template body
// is NEVER duplicated into `src/legacy-templates/`. The legacy 17-row
// renderer resolves each row from its single authoritative source.
export async function scaffoldFromSpec(
  targetDir,
  spec,
  { templatesDir, studioTemplatesDir, legacyTemplatesDir, skillReferencesDir, vars }
) {
  for (const entry of spec) {
    const kind = entry.kind ?? 'standard';
    const dirPath = join(targetDir, entry.dir);

    if (kind === 'managed' || kind === 'empty' || kind === 'domain') {
      // mkdir-only: no files written for these kinds in the W3 surface.
      await mkdir(dirPath, { recursive: true });
      for (const sub of entry.subdirs ?? []) {
        await mkdir(join(dirPath, sub), { recursive: true });
      }
      continue;
    }

    if (kind === 'canonical-context') {
      // The W3 fresh-install renderer lives in `instanceSpec.js` because
      // the source-to-target mapping (templatesDir/<group>/<file>.md ->
      // domain/canonical-context/<group>/<file>.md) is specific to the
      // W3 spec. scaffoldFromSpec intentionally does not duplicate it.
      throw new Error(
        'scaffoldFromSpec does not handle kind: "canonical-context" — ' +
        'use scaffoldInstance from instanceSpec.js instead.'
      );
    }

    // 'standard' (default) — legacy behavior.
    await mkdir(dirPath, { recursive: true });
    for (const sub of entry.subdirs ?? []) {
      await mkdir(join(dirPath, sub), { recursive: true });
    }
    for (const file of entry.files ?? []) {
      const name = typeof file === 'string' ? file : file.name;
      const fileSource = typeof file === 'string' ? 'template' : (file.source ?? 'template');
      // Per-entry `source` (W5 FINAL): overrides the fileSource for
      // template-bodied files. Skill-sourced files (fileSource ===
      // 'skill') always read from skillReferencesDir regardless of
      // per-entry source.
      const entrySource = entry.source;
      const sourcePath = fileSource === 'skill'
        ? join(skillReferencesDir, name)
        : entrySource === 'studio'
          ? join(studioTemplatesDir, entry.dir, name)
          : entrySource === 'legacy'
            ? join(legacyTemplatesDir, entry.dir, name)
            : join(templatesDir, entry.dir, name);

      const raw = await readFile(sourcePath, 'utf-8');
      await writeFile(join(dirPath, name), renderTemplate(raw, vars), 'utf-8');
    }
  }
}
