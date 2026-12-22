import { useState } from 'react';
import { formatDecimal, formatDms, formatUtm } from '../../access';
import type { LoadedPlot, Scope } from '../../app/store';
import type { XY } from '../../domain/types';
import { useI18n } from '../../i18n';
import { CopyButton } from '../common/CopyButton';
import { Provenance } from '../common/Provenance';
import { Segmented } from '../common/Segmented';
import { useAccess } from './useAccess';

const FORMATS = { decimal: formatDecimal, dms: formatDms, utm: formatUtm };
type Format = keyof typeof FORMATS;
const FIRST_VERTICES = 6;

/** Every vertex, without the repeated closing point of each ring. */
function verticesOf(plot: LoadedPlot): XY[] {
  return plot.parcel.geometry.flatMap((polygon) => polygon.flatMap((ring) => ring.slice(0, -1)));
}

function Row({ name, text }: { name: string; text: string }) {
  const { t } = useI18n();
  return (
    <tr>
      <th scope="row">{name}</th>
      <td>
        <code>{text}</code>
      </td>
      <td>
        <CopyButton text={text} label={t('copy.coordinate', { name })} />
      </td>
    </tr>
  );
}

function PlotCoordinates({ plot, format }: { plot: LoadedPlot; format: (p: XY) => string }) {
  const { t, f } = useI18n();
  const [all, setAll] = useState(false);
  const { chosen } = useAccess(plot);
  const vertices = verticesOf(plot);
  const shown = all ? vertices : vertices.slice(0, FIRST_VERTICES);
  return (
    <div className="stack">
      <table className="coordinates">
        <caption className="visually-hidden">{t('section.coordinates')}</caption>
        <tbody>
          <Row name={t('coords.central')} text={format(plot.metrics.centralPoint)} />
          {chosen && <Row name={t('coords.access')} text={format(chosen.point)} />}
        </tbody>
      </table>
      {!plot.metrics.centroidInside && <p className="explain">{t('coords.centroidOutside')}</p>}
      <h3>{t('coords.vertices', { n: f.num(vertices.length) })}</h3>
      <table className="coordinates">
        <caption className="visually-hidden">{t('coords.vertices', { n: vertices.length })}</caption>
        <tbody>
          {shown.map((p, i) => (
            <Row key={i} name={String(i + 1)} text={format(p)} />
          ))}
        </tbody>
      </table>
      <div className="button-row">
        {vertices.length > FIRST_VERTICES && (
          <button type="button" className="button" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? t('coords.showLess') : t('coords.showAll', { n: f.num(vertices.length) })}
          </button>
        )}
        <CopyButton wide text={vertices.map(format).join('\n')} label={t('coords.copyAll')} />
      </div>
      <Provenance source="catastro-wfs" date={plot.parcel.validFrom} fetchedAt={plot.parcel.fetchedAt} />
    </div>
  );
}

export function CoordinatesSection({ scope }: { scope: Scope }) {
  const { t } = useI18n();
  const [format, setFormat] = useState<Format>('decimal');
  return (
    <>
      <Segmented
        legend={t('coords.format')}
        value={format}
        onChange={setFormat}
        options={[
          { value: 'decimal', label: t('coords.decimal') },
          { value: 'dms', label: t('coords.dms') },
          { value: 'utm', label: 'UTM 29N' },
        ]}
      />
      <p className="hint">{t(`coords.${format}Hint`)}</p>
      {scope.plots.map((plot) => (
        <div key={plot.ref14}>
          {scope.plots.length > 1 && (
            <h3>
              <code>{plot.ref14}</code>
            </h3>
          )}
          <PlotCoordinates plot={plot} format={FORMATS[format]} />
        </div>
      ))}
    </>
  );
}
