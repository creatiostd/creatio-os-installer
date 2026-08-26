import { join } from 'node:path';
import { scaffoldFromSpec } from './scaffold.js';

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
];

export async function scaffoldCreativeMarketingOS(targetDir, { client, templatesDir, skillReferencesDir }) {
  await scaffoldFromSpec(targetDir, CREATIVE_MARKETING_OS_SPEC, {
    templatesDir,
    skillReferencesDir,
    vars: { client },
  });
}
