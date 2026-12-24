import { useEffect, useRef } from 'react';
import { addFromMap, removeFromMap, showOnMap } from '../../app/actions';
import { nameOf, useList } from '../../app/list';
import { attributesRequest, parcelRequest } from '../../app/requests';
import { useResource } from '../../app/resources';
import { useStore } from '../../app/store';
import type { Parcel, ParcelAttributes } from '../../domain/types';
import { useI18n } from '../../i18n';
import { multiPolygonArea } from '../../lib/geometry';
import { splitRusticRef } from '../../lib/refcat';
import { closePopover, useMapController } from '../../map/controllerStore';
import { ferradoFor, municipalityName } from '../../services/ferrado';
import { CopyButton } from '../common/CopyButton';
import { DataList, DataRow } from '../common/DataList';
import { Icon } from '../common/Icon';
import { Failure, Loading } from '../common/Status';
import { usePanel } from '../panel/panelStore';
import { titleCase } from '../panel/titleCase';

/** What the plot is used for: its crops, the largest first, or its use when it has none. */
function mainUse({ crops, use }: ParcelAttributes): string | null {
  const names = crops.toSorted((a, b) => (b.area ?? 0) - (a.area ?? 0)).map((c) => c.crop);
  const different = [...new Set(names)].map(titleCase);
  if (different.length === 0) return use && titleCase(use);
  return different.slice(0, 2).join(', ') + (different.length > 2 ? ` +${different.length - 2}` : '');
}

function Actions({ parcel }: { parcel: Parcel }) {
  const { t } = useI18n();
  const { ref14 } = parcel;
  const known = useStore((s) => s.plots.some((p) => p.ref14 === ref14));
  const linked = useStore((s) => s.linked);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The button that was pressed is another one now.
    row.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [known]);
  if (!known)
    return (
      <div ref={row} className="card-actions">
        <button type="button" className="button primary" onClick={() => addFromMap(parcel)}>
          <Icon name="plus" size={18} />
          {t(linked ? 'pick.add' : 'pick.addToList')}
        </button>
      </div>
    );
  return (
    <>
      <p className="card-known" role="status">
        <Icon name="check" size={18} /> {t(linked ? 'pick.already' : 'pick.inList')}
      </p>
      <div ref={row} className="card-actions">
        <button
          type="button"
          className="button primary"
          onClick={() => {
            closePopover();
            showOnMap(ref14);
            usePanel.setState((s) => ({ snap: s.snap === 'peek' ? 'half' : s.snap }));
          }}
        >
          {t('pick.details')}
        </button>
        <button type="button" className="button" onClick={() => removeFromMap(ref14)}>
          <Icon name="trash" size={18} />
          {t(linked ? 'pick.remove' : 'pick.removeFromList')}
        </button>
      </div>
    </>
  );
}

/** Summary of any plot of the map, in the list or not, to decide what to do with it. */
export function PlotCard({ ref14 }: { ref14: string }) {
  const { t, f } = useI18n();
  const controller = useMapController((s) => s.controller);
  const parcel = useResource(parcelRequest(ref14));
  const attributes = useResource(attributesRequest(ref14));
  const own = useList((s) => nameOf(s.notes, ref14));
  const known = useStore((s) => s.plots.some((p) => p.ref14 === ref14));
  const geometry = parcel.value?.geometry ?? null;

  useEffect(() => {
    controller?.setPreview(known ? null : geometry);
    return () => controller?.setPreview(null);
  }, [controller, geometry, known]);

  if (parcel.status === 'error')
    return parcel.code === 'not-found' ? (
      <p>{t('plots.notFound')}</p>
    ) : (
      <Failure code={parcel.code} source="catastro-wfs" onRetry={parcel.retry} />
    );
  if (!parcel.value) return <Loading label={t('pick.searching')} />;

  const data = attributes.value?.value ?? null;
  const waiting = attributes.status === 'loading' || attributes.status === 'idle';
  const rustic = splitRusticRef(ref14);
  const numbers =
    rustic && t('title.polygonParcel', { polygon: Number(rustic.polygon), parcel: Number(rustic.parcel) });
  const place = data?.placeName ? titleCase(data.placeName) : null;
  const title = own ?? place ?? numbers ?? (data?.address ? titleCase(data.address) : ref14);
  const town = data?.municipality ? municipalityName(data.municipality) : null;
  const area = parcel.value.officialArea ?? multiPolygonArea(parcel.value.geometry);
  const ferrado = ferradoFor(data?.municipality ?? null);
  const text = (value: string | null) => value ?? (waiting ? t('status.loading') : null);

  return (
    <div className="plot-card">
      <div>
        <h2>{title}</h2>
        <p className="card-where">
          {[own ? place : null, title === numbers ? null : numbers, town].filter(Boolean).join(' · ')}
        </p>
        <p className="title-ref">
          <code>{ref14}</code>
          <CopyButton text={ref14} label={t('copy.ref')} />
        </p>
      </div>
      <DataList>
        <DataRow
          label={t(parcel.value.officialArea === null ? 'measures.calculated' : 'measures.official')}
          value={area < 10_000 ? f.m2(area) : f.ha(area)}
          note={ferrado && t('measures.ferradosValue', { n: f.ferrados(area / ferrado.squareMetres) })}
        />
        <DataRow label={t('pick.use')} value={text(data && mainUse(data))} />
      </DataList>
      <p className="hint">{t(`source.${parcel.value.areaSource ?? 'catastro-wfs'}`)}</p>
      <Actions parcel={parcel.value} />
    </div>
  );
}
