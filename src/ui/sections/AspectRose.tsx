import type { Aspect, TerrainMetrics } from '../../domain/types';
import { useI18n } from '../../i18n';

const DIRECTIONS: Exclude<Aspect, 'flat'>[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const RADIUS = 46;

function petal(index: number, radius: number): string {
  const angle = (index * Math.PI) / 4;
  const half = Math.PI / 8 - 0.04;
  const at = (a: number) => `${(radius * Math.sin(a)).toFixed(2)} ${(-radius * Math.cos(a)).toFixed(2)}`;
  return `M0 0L${at(angle - half)}A${radius} ${radius} 0 0 1 ${at(angle + half)}Z`;
}

/** Share of the plot facing each direction; petal area is proportional to the share. */
export function AspectRose({ metrics }: { metrics: TerrainMetrics }) {
  const { t, f } = useI18n();
  const { aspectShares, dominantAspect } = metrics;
  const max = Math.max(...DIRECTIONS.map((d) => aspectShares[d]), 0.001);
  const ranked = [...DIRECTIONS, 'flat' as const]
    .filter((d) => aspectShares[d] >= 0.05)
    .sort((a, b) => aspectShares[b] - aspectShares[a])
    .slice(0, 3);
  return (
    <div className="aspect">
      <svg viewBox="-64 -64 128 128" width="128" height="128" aria-hidden="true">
        <circle r={RADIUS} className="rose-ring" />
        <circle r={RADIUS / Math.SQRT2} className="rose-ring" />
        {DIRECTIONS.map((d, i) => (
          <path
            key={d}
            d={petal(i, RADIUS * Math.sqrt(aspectShares[d] / max))}
            className={d === dominantAspect ? 'rose-petal is-main' : 'rose-petal'}
          />
        ))}
        <path d="M0-61l4 9h-8z" className="rose-north" />
      </svg>
      <div>
        <h3>{t('terrain.aspect')}</h3>
        <p className="aspect-main">{t(`dir.${dominantAspect}`)}</p>
        <ul>
          {ranked.map((d) => (
            <li key={d}>
              {t(`dir.${d}`)} <span>{f.percent(aspectShares[d])}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
