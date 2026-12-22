import { buildingsRequest } from '../../app/requests';
import { useResource } from '../../app/resources';
import type { LoadedPlot } from '../../app/store';
import type { Building } from '../../domain/types';
import { useI18n } from '../../i18n';
import { SourcedView } from '../common/Status';
import { buildingUse } from './codes';

function BuildingRow({ building }: { building: Building }) {
  const { t, f } = useI18n();
  return (
    <tr>
      <td>{building.use ? buildingUse(t, building.use) : '–'}</td>
      <td>{building.floors ?? '–'}</td>
      <td>{building.year ?? '–'}</td>
      <td>{building.builtArea ? f.m2(building.builtArea) : '–'}</td>
    </tr>
  );
}

function BuildingTable({ items }: { items: Building[] }) {
  const { t } = useI18n();
  return (
    <table className="data-table">
      <caption className="visually-hidden">{t('buildings.title')}</caption>
      <thead>
        <tr>
          <th scope="col">{t('cadastre.use')}</th>
          <th scope="col">{t('buildings.floors')}</th>
          <th scope="col">{t('cadastre.year')}</th>
          <th scope="col">{t('cadastre.built')}</th>
        </tr>
      </thead>
      <tbody>
        {items.map((b) => (
          <BuildingRow key={b.id} building={b} />
        ))}
      </tbody>
    </table>
  );
}

export function Buildings({ plot }: { plot: LoadedPlot }) {
  const { t } = useI18n();
  const buildings = useResource(buildingsRequest(plot.ref14, plot.parcel.geometry));
  return (
    <div className="context-layer">
      <h3>{t('buildings.title')}</h3>
      <SourcedView resource={buildings} source="catastro-edificios" missing={t('buildings.none')}>
        {(items) => (items.length > 0 ? <BuildingTable items={items} /> : <p>{t('buildings.none')}</p>)}
      </SourcedView>
    </div>
  );
}
