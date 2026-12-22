import type { LoadedPlot, Scope } from '../../app/store';
import { useI18n } from '../../i18n';
import { DataList, DataRow } from '../common/DataList';
import { Provenance } from '../common/Provenance';
import { useFerrados } from '../panel/useFerrados';

function sumOrNull(values: (number | null)[]): number | null {
  return values.reduce<number | null>((sum, v) => (sum === null || v === null ? null : sum + v), 0);
}

function Shape({ plot }: { plot: LoadedPlot }) {
  const { t, f } = useI18n();
  const { metrics } = plot;
  return (
    <DataList>
      <DataRow label={t('measures.perimeter')} value={f.distance(metrics.perimeter)} />
      <DataRow
        label={t('measures.lengthWidth')}
        value={`${f.distance(metrics.length)} × ${f.distance(metrics.width)}`}
        note={t('measures.lengthWidthNote')}
      />
      {metrics.parts > 1 && <DataRow label={t('measures.parts')} value={metrics.parts} />}
      {metrics.holes > 0 && (
        <DataRow label={t('measures.holes')} value={metrics.holes} note={t('measures.holesNote')} />
      )}
    </DataList>
  );
}

export function MeasuresSection({ scope }: { scope: Scope }) {
  const { t, f } = useI18n();
  const ferrados = useFerrados(scope.plots);
  const calculated = scope.plots.reduce((sum, p) => sum + p.metrics.area, 0);
  const official = sumOrNull(scope.plots.map((p) => p.parcel.officialArea));
  const difference = official ? (calculated - official) / official : null;
  // The registered area has no decimals: on tiny plots the rounding alone is over 1 %.
  const small =
    difference !== null && (Math.abs(difference) < 0.01 || Math.abs(calculated - (official ?? 0)) <= 1);
  const first = scope.plots[0].parcel;

  return (
    <>
      <DataList>
        <DataRow
          label={t('measures.official')}
          value={official !== null && f.m2(official)}
          note={official !== null && f.ha(official)}
        />
      </DataList>
      <Provenance
        source={first.areaSource ?? 'catastro-wfs'}
        date={scope.plots.length === 1 && !first.areaSource ? first.validFrom : null}
        fetchedAt={first.fetchedAt}
        stale={scope.plots.some((p) => p.parcel.stale)}
      />
      <DataList>
        <DataRow label={t('measures.calculated')} value={f.m2(calculated)} note={f.ha(calculated)} />
        {difference !== null && official !== null && (
          <DataRow
            label={t('measures.difference')}
            value={`${difference >= 0.00005 ? '+' : ''}${f.percent(difference, 2)}`}
            note={f.m2(calculated - official)}
          />
        )}
      </DataList>
      <Provenance source="calculo" />
      {difference !== null && (
        <p className="explain">{small ? t('measures.diffSmall') : t('measures.diffLarge')}</p>
      )}
      <DataList>
        <DataRow
          label={t('measures.ferrados')}
          value={
            ferrados.total !== null
              ? f.ferrados(ferrados.total)
              : ferrados.loading
                ? t('status.loading')
                : null
          }
          note={ferrados.values
            .map((v) => t('measures.ferradoOf', { municipality: v.municipality, area: f.m2(v.squareMetres) }))
            .join('; ')}
        />
      </DataList>
      <Provenance source="ferrados" date={null} />
      {scope.plots.length === 1 && (
        <>
          <Shape plot={scope.plots[0]} />
          <Provenance source="calculo" />
        </>
      )}
    </>
  );
}
