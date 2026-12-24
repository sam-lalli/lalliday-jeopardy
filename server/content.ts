import fs from 'node:fs';
import path from 'node:path';
import type { Content } from '../shared/types.js';

const VALUES = [100, 300, 500];

export class ContentError extends Error {}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

export function validateContent(raw: unknown, mediaDir?: string): Content {
  const errors: string[] = [];
  const err = (m: string) => errors.push(m);
  const c = raw as any;

  if (!c || typeof c !== 'object') throw new ContentError('clues.json must be a JSON object');
  if (!isStr(c.title)) err('"title" must be a non-empty string');

  if (!Array.isArray(c.teams) || c.teams.length !== 2) {
    err('"teams" must contain exactly 2 teams');
  } else {
    const ids = new Set<string>();
    c.teams.forEach((t: any, i: number) => {
      if (!isStr(t?.id)) err(`teams[${i}].id must be a non-empty string`);
      else if (ids.has(t.id)) err(`teams[${i}].id "${t.id}" is not unique`);
      else ids.add(t.id);
      if (!isStr(t?.name)) err(`teams[${i}].name must be a non-empty string`);
      if (t?.color !== 'red' && t?.color !== 'white') err(`teams[${i}].color must be "red" or "white"`);
    });
  }

  if (!Array.isArray(c.categories) || c.categories.length !== 5) {
    err('"categories" must contain exactly 5 categories');
  } else {
    c.categories.forEach((cat: any, ci: number) => {
      const where = `categories[${ci}]${isStr(cat?.name) ? ` ("${cat.name}")` : ''}`;
      if (!isStr(cat?.name)) err(`categories[${ci}].name must be a non-empty string`);
      if (!Array.isArray(cat?.clues) || cat.clues.length !== 3) {
        err(`${where} must have exactly 3 clues`);
        return;
      }
      cat.clues.forEach((cl: any, i: number) => {
        const w = `${where}.clues[${i}]`;
        if (cl?.value !== VALUES[i]) err(`${w}.value must be ${VALUES[i]} (got ${JSON.stringify(cl?.value)})`);
        if (!isStr(cl?.clue)) err(`${w}.clue must be a non-empty string`);
        if (!isStr(cl?.answer)) err(`${w}.answer must be a non-empty string`);
        if (cl?.image !== undefined) {
          if (!isStr(cl.image) || !cl.image.startsWith('/media/') || cl.image.includes('..')) {
            err(`${w}.image must be a path like "/media/file.jpg"`);
          } else if (mediaDir && !fs.existsSync(path.join(mediaDir, cl.image.slice('/media/'.length)))) {
            err(`${w}.image "${cl.image}" not found in ${mediaDir}`);
          }
        }
      });
    });
  }

  if (errors.length) {
    throw new ContentError(`Invalid content/clues.json:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  }
  return c as Content;
}

export function loadContent(file: string, mediaDir?: string): Content {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    throw new ContentError(`Cannot read ${file}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new ContentError(`${file} is not valid JSON: ${(e as Error).message}`);
  }
  return validateContent(json, mediaDir);
}
