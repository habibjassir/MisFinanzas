import { en } from './en';
import { es } from './es';
import type { Locale, TranslationDict, TranslationKey } from './types';

export type { Locale, TranslationDict, TranslationKey } from './types';

export const translations: Record<Locale, TranslationDict> = {
  es,
  en,
};

export type Translator = (
  key: TranslationKey,
  params?: Record<string, string | number>,
) => string;

export function getTranslator(locale: Locale): Translator {
  const dict = translations[locale];
  return (key: TranslationKey, params?: Record<string, string | number>): string => {
    const template = dict[key];
    if (!params) {
      return template;
    }
    return template.replace(/\{(\w+)\}/g, (match, token: string) => {
      if (Object.prototype.hasOwnProperty.call(params, token)) {
        const value = params[token];
        return value !== undefined ? String(value) : match;
      }
      return match;
    });
  };
}
