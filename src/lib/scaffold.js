import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function renderTemplate(content, vars) {
  return content.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path) => {
    const value = path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), vars);
    return value == null ? '' : String(value);
  });
}

export async function scaffoldFromSpec(targetDir, spec, { templatesDir, skillReferencesDir, vars }) {
  for (const entry of spec) {
    const dirPath = join(targetDir, entry.dir);
    await mkdir(dirPath, { recursive: true });

    for (const sub of entry.subdirs ?? []) {
      await mkdir(join(dirPath, sub), { recursive: true });
    }

    for (const file of entry.files ?? []) {
      const name = typeof file === 'string' ? file : file.name;
      const source = typeof file === 'string' ? 'template' : (file.source ?? 'template');
      const sourcePath = source === 'skill'
        ? join(skillReferencesDir, name)
        : join(templatesDir, entry.dir, name);

      // Um arquivo que já existe é sempre do cliente: numa retomada ou reparo,
      // brand/context.md e afins já podem ter sido preenchidos à mão. Só
      // criamos o que falta — nada é sobrescrito.
      const destPath = join(dirPath, name);
      try {
        await access(destPath);
        continue;
      } catch {
        // não existe — pode escrever
      }

      const raw = await readFile(sourcePath, 'utf-8');
      await writeFile(destPath, renderTemplate(raw, vars), 'utf-8');
    }
  }
}
