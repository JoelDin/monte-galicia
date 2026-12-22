import type { ContextItem } from '../../domain/types';
import type { Translate } from '../../i18n';
import type { Formatters } from '../../i18n/format';

import { titleCase } from '../panel/titleCase';

/** Land uses that exist in Galicia; any other keeps the official description. */
const SIGPAC_USES = [
  ...(['AG', 'CA', 'ED', 'EP', 'FO', 'FS', 'FY', 'IM', 'IV', 'MT'] as const),
  ...(['OV', 'PA', 'PR', 'PS', 'TA', 'TH', 'VI', 'ZC', 'ZU'] as const),
];

/** Services answer with codes or untranslated text; this is what people read. */
export function contextText(
  item: ContextItem,
  t: Translate,
  f: Formatters,
): { title: string; detail: string | null } {
  if (item.kind === 'sigpac') {
    const use = SIGPAC_USES.find((code) => code === item.detail);
    return {
      title: use ? t(`sigpac.${use}`) : item.title,
      detail: item.detail && t('context.sigpac.code', { code: item.detail }),
    };
  }
  if (item.kind === 'geology') return { title: item.title, detail: item.detail && titleCase(item.detail) };
  if (item.kind === 'water') {
    const metres = Number.parseFloat(item.detail ?? '');
    const near = Number.isNaN(metres)
      ? null
      : metres < 1
        ? t('context.water.touching')
        : t('context.water.near', { distance: f.distance(metres) });
    return { title: item.title || t('context.noTitle.water'), detail: near };
  }
  if (item.kind === 'fire') {
    const hectares = Number.parseFloat(item.detail ?? '');
    const detail = Number.isNaN(hectares) ? null : f.unit(hectares, 0, 'ha');
    return { title: item.title || t('context.noTitle.other'), detail };
  }
  return { title: item.title || t('context.noTitle.other'), detail: item.detail };
}
