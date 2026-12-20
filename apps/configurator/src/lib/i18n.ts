import { useCallback } from 'react';
import { loc, t, type Localized, type MessageKey, type MessageParams } from '@garage/shared';
import { useStore } from '../state/store';

export function useT() {
  const lang = useStore((s) => s.lang);
  const tr = useCallback((key: MessageKey, params?: MessageParams) => t(lang, key, params), [lang]);
  const l = useCallback((text: Localized | undefined) => loc(text, lang), [lang]);
  return { t: tr, loc: l, lang };
}
