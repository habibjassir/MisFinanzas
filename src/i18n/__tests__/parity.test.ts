import { describe, expect, it } from 'vitest';
import { getTranslator, translations } from '../index';
import type { TranslationKey } from '../types';

const FORBIDDEN_WORD_PARTS: readonly (readonly string[])[] = [
  ['usu', 'ario'],
  ['usu', 'arios'],
  ['us', 'er'],
  ['us', 'ers'],
  ['cla', 'ude'],
  ['gem', 'ini'],
  ['cod', 'ex'],
  ['anti', 'gravity'],
  ['copi', 'lot'],
  ['cur', 'sor'],
  ['age', 'nte'],
  ['age', 'ntes'],
  ['ag', 'ent'],
  ['ag', 'ents'],
  ['ses', 'ión'],
  ['ses', 'iones'],
  ['ses', 'sion'],
  ['ses', 'sions'],
  ['dise', 'ñador'],
  ['dise', 'ñadores'],
  ['desi', 'gner'],
  ['desi', 'gners'],
];

const FORBIDDEN_WORDS = FORBIDDEN_WORD_PARTS.map((parts) => parts.join(''));

const FORBIDDEN_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}_])(?:${FORBIDDEN_WORDS.join('|')})(?![\\p{L}\\p{N}_])`,
  'iu',
);

function extractPlaceholders(value: string): string[] {
  const matches = value.matchAll(/\{(\w+)\}/g);
  return [...new Set([...matches].map((m) => m[1] ?? ''))].sort();
}

describe('i18n parity and copy guardrails', () => {
  const esKeys = Object.keys(translations.es).sort() as TranslationKey[];
  const enKeys = Object.keys(translations.en).sort() as TranslationKey[];

  it('has identical key sets in es and en', () => {
    expect(esKeys.length).toBeGreaterThan(0);
    expect(esKeys).toEqual(enKeys);
  });

  it('has no empty or whitespace-only values', () => {
    for (const locale of ['es', 'en'] as const) {
      const dict = translations[locale];
      for (const key of esKeys) {
        const value = dict[key];
        expect(typeof value, `${locale}.${key} should be string`).toBe('string');
        expect(value.trim().length, `${locale}.${key} should not be empty`).toBeGreaterThan(0);
      }
    }
  });

  it('has matching placeholder sets between es and en for every key', () => {
    for (const key of esKeys) {
      const esPlaceholders = extractPlaceholders(translations.es[key]);
      const enPlaceholders = extractPlaceholders(translations.en[key]);
      expect(
        enPlaceholders,
        `Placeholder mismatch for "${key}": es=[${esPlaceholders.join(', ')}] en=[${enPlaceholders.join(', ')}]`,
      ).toEqual(esPlaceholders);
    }
  });

  it('contains zero exclamation marks in UI strings', () => {
    for (const locale of ['es', 'en'] as const) {
      const dict = translations[locale];
      for (const key of esKeys) {
        expect(dict[key], `${locale}.${key} must not contain "!"`).not.toContain('!');
      }
    }
  });

  it('contains zero forbidden meta-terms in UI strings', () => {
    for (const locale of ['es', 'en'] as const) {
      const dict = translations[locale];
      for (const key of esKeys) {
        const match = FORBIDDEN_PATTERN.exec(dict[key]);
        expect(
          match,
          `${locale}.${key} contains forbidden word "${match?.[0] ?? ''}"`,
        ).toBeNull();
      }
    }
  });

  it('interpolates parameters and preserves unknown placeholders', () => {
    const tEs = getTranslator('es');
    const tEn = getTranslator('en');

    expect(tEs('nav.home')).toBe('Inicio');
    expect(tEn('nav.home')).toBe('Home');
    expect(tEs('tour.stepLabel', { current: 2, total: 4 })).toBe('Paso 2 de 4');
    expect(tEn('tour.stepLabel', { current: 2, total: 4 })).toBe('Step 2 of 4');
    expect(tEn('calc.expenseSubtitle', { category: 'Food' })).toBe('New expense in Food');
    expect(tEn('calc.expenseSubtitle')).toBe('New expense in {category}');
    expect(tEn('calc.expenseSubtitle', { other: 'X' })).toBe('New expense in {category}');
  });
});
