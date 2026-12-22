import type { Translate } from '../../i18n';

const PLOT_CLASSES = ['RU', 'UR', 'BI'] as const;

/** INSPIRE codes of the current use of a building. */
const BUILDING_USES = [
  '1_residential',
  '2_agriculture',
  '3_industrial',
  '4_1_office',
  '4_2_retail',
  '4_3_publicServices',
] as const;

export function plotClass(t: Translate, code: string): string {
  const known = PLOT_CLASSES.find((c) => c === code);
  return known ? t(`class.${known}`) : code;
}

export function buildingUse(t: Translate, code: string): string {
  const known = BUILDING_USES.find((u) => u === code);
  return known ? t(`use.${known}`) : code;
}
