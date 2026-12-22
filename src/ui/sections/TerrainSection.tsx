import { useMemo } from 'react';
import { setTool } from '../../app/actions';
import { useStore, type Scope } from '../../app/store';
import { isTooSpread, useTerrain } from '../../app/useTerrain';
import type { TerrainGrid } from '../../domain/types';
import { useI18n } from '../../i18n';
import { elevationProfile, longestProfileLine, terrainMetrics } from '../../services/terrain';
import { DataList, DataRow } from '../common/DataList';
import { Icon } from '../common/Icon';
import { Provenance } from '../common/Provenance';
import { Failure, Loading } from '../common/Status';
import { AspectRose } from './AspectRose';
import { ProfileChart } from './ProfileChart';

function TerrainFigures({ grid, scope }: { grid: TerrainGrid; scope: Scope }) {
  const { t, f } = useI18n();
  const metrics = useMemo(() => terrainMetrics(grid, scope.geometry), [grid, scope]);
  const source = <Provenance source={grid.source} date={grid.date} stale={grid.stale} />;
  if (!metrics) {
    return (
      <>
        <p className="missing">{t('terrain.noData')}</p>
        {source}
      </>
    );
  }
  const altitude = (z: number) => f.unit(z, 1, 'm');
  return (
    <>
      <DataList>
        <DataRow label={t('terrain.min')} value={altitude(metrics.min)} />
        <DataRow label={t('terrain.mean')} value={altitude(metrics.mean)} />
        <DataRow label={t('terrain.max')} value={altitude(metrics.max)} />
        <DataRow
          label={t('terrain.slopeMean')}
          value={f.unit(metrics.slopeMean, 0, '%')}
          note={f.degrees(metrics.slopeMeanDegrees)}
        />
        <DataRow label={t('terrain.slopeMax')} value={f.unit(metrics.slopeMax, 0, '%')} />
      </DataList>
      <AspectRose metrics={metrics} />
      {metrics.coverage < 0.98 && (
        <p className="explain">{t('terrain.coverage', { share: f.percent(metrics.coverage) })}</p>
      )}
      <p className="explain">
        {t('terrain.resolution', { cell: f.num(grid.nativeCell, grid.nativeCell < 1 ? 1 : 0) })}
      </p>
      {source}
    </>
  );
}

function Profile({ grid, scope }: { grid: TerrainGrid; scope: Scope }) {
  const { t } = useI18n();
  const drawn = useStore((s) => s.profileLine);
  const drawing = useStore((s) => s.tool === 'profile');
  const line = useMemo(() => drawn ?? longestProfileLine(scope.geometry), [drawn, scope]);
  const points = useMemo(() => elevationProfile(grid, [...line]), [grid, line]);
  return (
    <div className="profile">
      <h3>{t('profile.title')}</h3>
      <p className="hint">{drawn ? t('profile.drawnAxis') : t('profile.defaultAxis')}</p>
      <ProfileChart points={points} />
      <div className="button-row">
        <button type="button" className="button" aria-pressed={drawing} onClick={() => setTool('profile')}>
          <Icon name="profile" size={18} />
          {t('profile.draw')}
        </button>
        {drawn && (
          <button type="button" className="button" onClick={() => useStore.setState({ profileLine: null })}>
            {t('profile.reset')}
          </button>
        )}
      </div>
    </div>
  );
}

export function TerrainSection({ scope }: { scope: Scope }) {
  const { t } = useI18n();
  const terrain = useTerrain(scope);
  if (isTooSpread(scope)) return <p className="explain">{t('terrain.tooSpread')}</p>;
  if (terrain.status === 'error')
    return <Failure code={terrain.code} source="xunta-mdt2" onRetry={terrain.retry} />;
  if (terrain.status !== 'ok') return <Loading label={t('terrain.loading')} />;
  return (
    <>
      <TerrainFigures grid={terrain.value} scope={scope} />
      <Profile grid={terrain.value} scope={scope} />
    </>
  );
}
