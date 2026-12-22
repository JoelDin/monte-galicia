import { useMemo } from 'react';
import { nameOf, useList } from '../../app/list';
import { attributesRequest } from '../../app/requests';
import { useResourceList } from '../../app/resources';
import { isLoaded, useStore } from '../../app/store';
import type { ImageOptions, ImagePlot, ImageTexts } from '../../export/image';
import { useI18n } from '../../i18n';
import type { Translate } from '../../i18n';
import type { Formatters } from '../../i18n/format';
import { TOXO } from '../../map/palette';
import { ferradoFor } from '../../services/ferrado';
import { titleCase } from '../panel/titleCase';
import { isoDay } from './saveBlob';
import { outputSize, useImageDialog } from './imageStore';

function sheetTexts(t: Translate, f: Formatters): ImageTexts {
  return {
    number: f.num,
    date: f.day(isoDay(new Date())),
    north: t('image.north'),
    scale: (n) => t('sheet.scale', { n }),
    plotCount: (n) => (n === 1 ? t('list.countOne') : t('list.count', { n })),
    table: {
      name: t('list.name'),
      ref: t('cadastre.reference'),
      m2: 'm²',
      ha: 'ha',
      ferrados: t('measures.ferrados'),
      total: t('list.total'),
      more: (n) => t('sheet.more', { n }),
      missing: '–',
    },
    sources: t('sheet.sources'),
    notice: t('sheet.notice'),
    projection: t('sheet.projection'),
    cadastreTooFar: t('sheet.cadastreTooFar'),
    cadastrePartly: t('sheet.cadastrePartly'),
  };
}

export interface Sheet {
  plots: ImagePlot[];
  /** Title that is used if the user does not write one. */
  suggested: string;
  /** False while the names and the ferrados of the plots are still being asked for. */
  ready: boolean;
  options: (longSide?: number) => ImageOptions;
}

/** Everything the image needs, from the plots on the list and the choices of the dialog. */
export function useSheet(): Sheet {
  const { t, f } = useI18n();
  const { refs, choice } = useImageDialog();
  const all = useStore((s) => s.plots);
  const notes = useList((s) => s.notes);
  const chosen = useMemo(() => all.filter(isLoaded).filter((p) => refs.includes(p.ref14)), [all, refs]);
  const attributes = useResourceList(chosen.map((p) => attributesRequest(p.ref14)));
  const ready = attributes.every((a) => a.status === 'ok' || a.status === 'error');
  // The list is new on every render; this says when its content changes.
  const attributesKey = attributes.map((a) => a.status).join();

  return useMemo(() => {
    const plots = chosen.map((p, i): ImagePlot => {
      const data = attributes[i].value?.value;
      const ferrado = ferradoFor(data?.municipality ?? null);
      return {
        ref14: p.ref14,
        name: nameOf(notes, p.ref14) ?? (data?.placeName ? titleCase(data.placeName) : null),
        geometry: p.parcel.geometry,
        area: p.metrics.area,
        ferrados: ferrado ? p.metrics.area / ferrado.squareMetres : null,
        color: TOXO,
      };
    });
    const suggested = plots.length === 1 ? (plots[0].name ?? plots[0].ref14) : t('image.headingDefault');
    const { layout, background, cadastre, labels, table, format, title } = choice;
    return {
      plots,
      suggested,
      ready,
      options: (longSide) => ({
        layout,
        background,
        cadastre,
        labels,
        table,
        format,
        ...outputSize(choice, longSide),
        title: (title ?? suggested).trim() || null,
        texts: sheetTexts(t, f),
      }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `attributes` is followed through its key
  }, [chosen, attributesKey, notes, choice, t, f, ready]);
}
