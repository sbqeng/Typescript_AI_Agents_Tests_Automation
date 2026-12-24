import fs from 'node:fs';
import path from 'node:path';
import { libraryIndex } from './source_index';

/**
 * Skills are reusable markdown instructions in `skills/<name>/SKILL.md`. An agent's skills are
 * put in full into its instructions, so they are always in context.
 * `{{placeholder}}` entries are filled from the real source at load time.
 */
const PROVIDERS: Record<string, (root: string) => string> = {
  library_index: libraryIndex,
};

export function loadSkill(root: string, name: string): string {
  const text = fs.readFileSync(path.join(root, 'skills', name, 'SKILL.md'), 'utf8');
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, '');
  return body.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    if (!Object.hasOwn(PROVIDERS, key)) throw new Error(`Skill "${name}" uses the unknown placeholder {{${key}}}`);
    return PROVIDERS[key](root);
  });
}

export function preloadSkills(root: string, ...names: string[]): string {
  return names.map((name) => `<skill name="${name}">\n${loadSkill(root, name).trim()}\n</skill>`).join('\n\n');
}
