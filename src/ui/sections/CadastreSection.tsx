import { attributesRequest } from '../../app/requests';
import { useResource } from '../../app/resources';
import type { LoadedPlot } from '../../app/store';
import type { CropSubplot, ParcelAttributes, PropertyUnit } from '../../domain/types';
import { useI18n } from '../../i18n';
import { sedeUrl } from '../../services/catastro';
import { municipalityName } from '../../services/ferrado';
import { DataList, DataRow } from '../common/DataList';
import { Icon } from '../common/Icon';
import { Provenance } from '../common/Provenance';
import { SourcedView } from '../common/Status';
import { Buildings } from './Buildings';
import { plotClass } from './codes';
import { titleCase } from '../panel/titleCase';

function Crops({ crops }: { crops: CropSubplot[] }) {
  const { t, f } = useI18n();
  if (crops.length === 0) return null;
  const sorted = [...crops].sort((a, b) => a.code.localeCompare(b.code));
  return (
    <table className="data-table">
      <caption>{t('cadastre.crops')}</caption>
      <thead>
        <tr>
          <th scope="col">{t('cadastre.subplot')}</th>
          <th scope="col">{t('cadastre.crop')}</th>
          <th scope="col">{t('cadastre.intensity')}</th>
          <th scope="col">{t('cadastre.area')}</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((crop, i) => (
          <tr key={`${crop.code}-${i}`}>
            <td>{crop.code || '–'}</td>
            <td>{titleCase(crop.crop)}</td>
            <td>{crop.intensity ?? '–'}</td>
            <td>{crop.area === null ? '–' : f.m2(crop.area)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Units({ units }: { units: PropertyUnit[] }) {
  const { t, f } = useI18n();
  if (units.length === 0) return null;
  return (
    <table className="data-table">
      <caption>{t('cadastre.units')}</caption>
      <thead>
        <tr>
          <th scope="col">{t('cadastre.reference')}</th>
          <th scope="col">{t('cadastre.use')}</th>
          <th scope="col">{t('cadastre.built')}</th>
          <th scope="col">{t('cadastre.year')}</th>
        </tr>
      </thead>
      <tbody>
        {units.map((unit) => (
          <tr key={unit.ref20}>
            <td>
              <code>{unit.ref20}</code>
            </td>
            <td>{unit.use ?? (unit.class ? plotClass(t, unit.class) : '–')}</td>
            <td>{unit.builtArea ? f.m2(unit.builtArea) : '–'}</td>
            <td>{unit.year ?? '–'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Attributes({ data }: { data: ParcelAttributes }) {
  const { t } = useI18n();
  const place = data.municipality ? municipalityName(data.municipality) : null;
  return (
    <>
      <DataList>
        <DataRow label={t('cadastre.placeName')} value={data.placeName && titleCase(data.placeName)} />
        <DataRow
          label={t('search.municipality')}
          value={place && data.province ? `${place} (${titleCase(data.province)})` : place}
        />
        <DataRow label={t('search.polygon')} value={data.polygon} />
        <DataRow label={t('search.parcel')} value={data.parcel} />
        <DataRow label={t('cadastre.class')} value={data.class && plotClass(t, data.class)} />
        <DataRow label={t('cadastre.mainUse')} value={data.use} />
        {data.address && <DataRow label={t('cadastre.address')} value={data.address} />}
      </DataList>
      <Crops crops={data.crops} />
      <Units units={data.units} />
    </>
  );
}

export function CadastreSection({ plot }: { plot: LoadedPlot }) {
  const { t, f } = useI18n();
  const attributes = useResource(attributesRequest(plot.ref14));
  const { parcel } = plot;
  return (
    <>
      <SourcedView resource={attributes} source="catastro-datos">
        {(data) => <Attributes data={data} />}
      </SourcedView>
      <Buildings plot={plot} />
      <DataList>
        <DataRow label={t('cadastre.validFrom')} value={parcel.validFrom && f.date(parcel.validFrom)} />
      </DataList>
      <Provenance
        source="catastro-wfs"
        date={parcel.validFrom}
        fetchedAt={parcel.fetchedAt}
        stale={parcel.stale}
      />
      <div className="note">
        <p>{t('cadastre.protected')}</p>
        <a className="button" href={sedeUrl(plot.ref14)} target="_blank" rel="noreferrer">
          {t('cadastre.openSede')}
          <Icon name="external" size={16} />
        </a>
      </div>
    </>
  );
}
