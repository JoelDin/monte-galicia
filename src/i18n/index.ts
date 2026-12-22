import { useMemo } from 'react';
import { useStore } from '../app/store';
import { en } from './en';
import { es } from './es';
import { formatters } from './format';
import { gl } from './gl';
import type { Lang } from './lang';

export { LANGS, isLang, type Lang } from './lang';

/** Galician is the source dictionary: the other languages must have exactly its keys. */
export type MessageKey = keyof typeof gl;
export type Dictionary = Record<MessageKey, string>;

const DICTIONARIES: Record<Lang, Dictionary> = { gl, es, en };

export type Params = Record<string, string | number>;

export function translate(lang: Lang, key: MessageKey, params?: Params): string {
  const text = DICTIONARIES[lang][key];
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}

export type Translate = (key: MessageKey, params?: Params) => string;

export function useI18n() {
  const lang = useStore((s) => s.lang);
  return useMemo(() => {
    const t: Translate = (key, params) => translate(lang, key, params);
    return { lang, t, f: formatters(lang) };
  }, [lang]);
}
