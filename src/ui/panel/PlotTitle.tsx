import { useEffect, useRef } from 'react';
import { nameOf, useList } from '../../app/list';
import { rememberRecent } from '../../app/recents';
import { attributesRequest } from '../../app/requests';
import { useResource } from '../../app/resources';
import type { Scope } from '../../app/store';
import type { ParcelAttributes } from '../../domain/types';
import { useI18n } from '../../i18n';
import { splitRusticRef } from '../../lib/refcat';
import { municipalityName } from '../../services/ferrado';
import { CopyButton } from '../common/CopyButton';
import { NoteEditor } from '../list/NoteEditor';
import { titleCase } from './titleCase';
import { useFerrados } from './useFerrados';

/** "CL MAIOR 3 XOVE (LUGO)": the municipality is already below the title. */
function shortAddress({ address, municipality, province }: ParcelAttributes): string | null {
  const suffix = ` ${municipality} (${province})`.toUpperCase();
  if (!address) return null;
  return titleCase(address.toUpperCase().endsWith(suffix) ? address.slice(0, -suffix.length) : address);
}

function AreaLine({ scope }: { scope: Scope }) {
  const { t, f } = useI18n();
  const ferrados = useFerrados(scope.plots);
  const area = scope.plots.reduce((sum, p) => sum + p.metrics.area, 0);
  return (
    <p className="title-area">
      <strong>{area < 10_000 ? f.m2(area) : f.ha(area)}</strong>
      {ferrados.total !== null && (
        <span>{t('measures.ferradosValue', { n: f.ferrados(ferrados.total) })}</span>
      )}
    </p>
  );
}

function SinglePlotTitle({ scope }: { scope: Scope }) {
  const { t } = useI18n();
  const { ref14 } = scope.plots[0];
  const attributes = useResource(attributesRequest(ref14));
  const data = attributes.value?.value ?? null;
  const rustic = splitRusticRef(ref14);
  const number = (text: string) => String(Number(text));
  const polygonParcel = rustic
    ? t('title.polygonParcel', { polygon: number(rustic.polygon), parcel: number(rustic.parcel) })
    : ((data && shortAddress(data)) ?? ref14);
  const own = useList((s) => nameOf(s.notes, ref14));
  const place = data?.placeName ? titleCase(data.placeName) : null;
  const town = data?.municipality ? municipalityName(data.municipality) : null;

  useEffect(() => {
    const label = [place, town].filter(Boolean).join(', ');
    if (label) rememberRecent({ ref14, label });
  }, [ref14, place, town]);

  return (
    <>
      <h1 tabIndex={-1}>{own ?? place ?? polygonParcel}</h1>
      <p className="title-admin">
        {[
          own ? place : null,
          own || place ? polygonParcel : null,
          town && data?.province ? `${town} (${titleCase(data.province)})` : town,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <p className="title-ref">
        <code>{ref14}</code>
        <CopyButton text={ref14} label={t('copy.ref')} />
      </p>
    </>
  );
}

export function PlotTitle({ scope }: { scope: Scope }) {
  const { t } = useI18n();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    // The search form that had the focus is gone: go on from the result.
    if (document.activeElement === document.body)
      ref.current?.querySelector('h1')?.focus({ preventScroll: true });
  }, []);
  return (
    <header ref={ref} className="plot-title">
      {scope.plots.length === 1 ? (
        <SinglePlotTitle scope={scope} />
      ) : (
        <>
          <h1 tabIndex={-1}>{t('title.plots', { n: scope.plots.length })}</h1>
          <p className="title-admin">{t('title.combined')}</p>
        </>
      )}
      <AreaLine scope={scope} />
      {scope.plots.length === 1 && <NoteEditor ref14={scope.plots[0].ref14} />}
    </header>
  );
}
