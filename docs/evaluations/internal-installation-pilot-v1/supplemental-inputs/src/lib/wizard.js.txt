import { input } from '@inquirer/prompts';

export function buildClientFromAnswers(answers) {
  return {
    name: answers.name.trim(),
    brand: answers.brand.trim(),
    industry: answers.industry.trim(),
    website: (answers.website ?? '').trim(),
    social: {
      instagram: (answers.instagram ?? '').trim(),
      linkedin: (answers.linkedin ?? '').trim(),
      facebook: (answers.facebook ?? '').trim(),
    },
  };
}

const requireNonEmpty = (value) => (value.trim().length > 0 ? true : 'Campo obrigatório.');

export async function runWizard() {
  const name = await input({ message: 'Nome da empresa/cliente:', validate: requireNonEmpty });
  const brand = await input({ message: 'Marca principal:', validate: requireNonEmpty });
  const industry = await input({ message: 'Segmento/nicho:', validate: requireNonEmpty });
  const website = await input({ message: 'Site (opcional):' });
  const instagram = await input({ message: 'Instagram (opcional):' });
  const linkedin = await input({ message: 'LinkedIn (opcional):' });
  const facebook = await input({ message: 'Facebook (opcional):' });

  return buildClientFromAnswers({ name, brand, industry, website, instagram, linkedin, facebook });
}
