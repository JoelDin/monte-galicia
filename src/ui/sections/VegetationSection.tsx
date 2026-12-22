import { useMemo } from 'react';
import { setView } from '../../app/actions';
import { heightClassesRequest } from '../../app/requests';
import { useResource } from '../../app/resources';
import { useStore, type Scope } from '../../app/store';
import { isTooSpread } from '../../app/useTerrain';
import type { HeightClassGrid, PointCloud, VegetationStats } from '../../domain/types';
import { useI18n } from '../../i18n';
import { vegetationFromCloud } from '../../lidar';
import { vegetationFromClasses } from '../../services/terrain';
import { DataList, DataRow } from '../common/DataList';
import { Provenance } from '../common/Provenance';
import { Failure, Loading } from '../common/Status';

function Figures({ stats, objects = false }: { stats: VegetationStats; objects?: boolean }) {
  const { t, f } = useI18n();
  const metres = (value: number | null) => (value === null ? null : f.unit(value, 1, 'm'));
  const classes = stats.classes.filter((c) => c.share > 0.0005);
  return (
    <>
      <DataList>
        <DataRow
          label={objects ? t('vegetation.coverObjects') : t('vegetation.cover')}
          value={f.share(stats.cover)}
          note={t('vegetation.coverNote', { threshold: f.unit(stats.threshold, 0, 'm') })}
        />
        {stats.meanHeight !== null && (
          <>
            <DataRow label={t('vegetation.meanHeight')} value={metres(stats.meanHeight)} />
            <DataRow
              label={t('vegetation.p95')}
              value={metres(stats.p95Height)}
              note={t('vegetation.p95Note')}
            />
            <DataRow label={t('vegetation.maxHeight')} value={metres(stats.maxHeight)} />
          </>
        )}
      </DataList>
      <h3>{t('vegetation.classes')}</h3>
      <ul className="class-bars">
        {classes.map((c) => (
          <li key={c.from}>
            <span>
              {c.to === null
                ? t('vegetation.over', { from: f.num(c.from) })
                : c.from === 0
                  ? t('vegetation.under', { to: f.num(c.to) })
                  : t('vegetation.range', { from: f.num(c.from), to: f.num(c.to) })}
            </span>
            <span className="bar" aria-hidden="true">
              <span
                style={{
                  width: `${Math.max(0.5, c.share * 100)}%`,
                  opacity: Math.min(1, 0.35 + c.from / 22),
                }}
              />
            </span>
            <span className="bar-value">{f.share(c.share)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function FromCloud({ cloud, scope }: { cloud: PointCloud; scope: Scope }) {
  const { t } = useI18n();
  const stats = useMemo(() => vegetationFromCloud(cloud, scope.geometry), [cloud, scope]);
  return (
    <>
      {stats ? <Figures stats={stats} /> : <p className="missing">{t('vegetation.noPoints')}</p>}
      <p className="explain">{t('vegetation.fromCloud')}</p>
      <Provenance source="lidar-local" date={cloud.date} estimate />
    </>
  );
}

function FromClasses({ grid, scope }: { grid: HeightClassGrid; scope: Scope }) {
  const { t } = useI18n();
  const stats = useMemo(() => vegetationFromClasses(grid, scope.geometry), [grid, scope]);
  return (
    <>
      {stats ? <Figures stats={stats} objects /> : <p className="missing">{t('status.missing')}</p>}
      <p className="explain">{t('vegetation.fromClasses')}</p>
      <button type="button" className="link-button" onClick={() => setView('3d')}>
        {t('vegetation.importHint')}
      </button>
      <Provenance source="xunta-alturas" date="2009/2010" estimate />
    </>
  );
}

export function VegetationSection({ scope }: { scope: Scope }) {
  const { t } = useI18n();
  const cloud = useStore((s) => (s.cloud?.scope === scope.key ? s.cloud.data : null));
  const spread = isTooSpread(scope);
  const classes = useResource(cloud || spread ? null : heightClassesRequest(scope.key, scope.geometry));
  if (cloud) return <FromCloud cloud={cloud} scope={scope} />;
  if (spread) return <p className="explain">{t('terrain.tooSpread')}</p>;
  if (classes.status === 'error') {
    if (classes.code === 'not-found') return <p className="missing">{t('vegetation.tooLarge')}</p>;
    return <Failure code={classes.code} source="xunta-alturas" onRetry={classes.retry} />;
  }
  if (classes.status !== 'ok') return <Loading />;
  return <FromClasses grid={classes.value} scope={scope} />;
}
