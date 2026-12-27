import { readFileSync } from 'node:fs';
import { buildContent, type Content } from './content.ts';
import type { Question } from '../domain/types.ts';
const read = (name: string) => JSON.parse(readFileSync(new URL(`../../content/${name}.json`, import.meta.url), 'utf8'));
/** Synchronous loader for tests and scripts. */
export function readContent(): { content: Content; variants: Question[] } {
  const variants = read('variants') as Question[];
  return { content: buildContent(read('manifest'), read('curriculum'), variants, read('glossary')), variants };
}
