// locale function, only use in this project, do not export in index.ts

import locales from '../locales/index.ts';

const dictionaries: Record<
  'en' | 'zh',
  Readonly<Record<string, string>>
> = locales;

export function translate(key: string): string {
  const lang =
    typeof document === 'undefined' ? '' : document.documentElement.lang.trim();
  if (/^zh(?:[-_]|$)/i.test(lang) && Object.hasOwn(dictionaries.zh, key)) {
    return dictionaries.zh[key];
  }
  return Object.hasOwn(dictionaries.en, key) ? dictionaries.en[key] : key;
}
