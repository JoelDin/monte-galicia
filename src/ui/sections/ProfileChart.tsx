import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useStore } from '../../app/store';
import type { ProfilePoint } from '../../domain/types';
import { useI18n } from '../../i18n';
import { useWidth } from '../common/useWidth';

const HEIGHT = 168;
const PAD = { top: 26, right: 10, bottom: 24, left: 44 };

/** Round values inside [min, max], at most `count` + 1 of them. */
function ticks(min: number, max: number, count: number): number[] {
  const span = Math.max(max - min, 0.5);
  const magnitude = 10 ** Math.floor(Math.log10(span / count));
  const step = [1, 2, 5, 10].map((s) => s * magnitude).find((s) => span / s <= count) ?? span;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-6; v += step) out.push(v);
  return out;
}

export function ProfileChart({ points }: { points: ProfilePoint[] }) {
  const { t, f } = useI18n();
  const [ref, width] = useWidth<HTMLDivElement>(380);
  const [index, setIndex] = useState<number | null>(null);

  const chart = useMemo(() => {
    const valid = points.filter((p) => Number.isFinite(p.z));
    if (valid.length < 2) return null;
    const length = points[points.length - 1].d;
    const low = Math.min(...valid.map((p) => p.z));
    const high = Math.max(...valid.map((p) => p.z));
    const margin = Math.max((high - low) * 0.08, 1);
    const x = (d: number) => PAD.left + (d / length) * (width - PAD.left - PAD.right);
    const y = (z: number) =>
      HEIGHT -
      PAD.bottom -
      ((z - low + margin) / (high - low + 2 * margin)) * (HEIGHT - PAD.top - PAD.bottom);
    // A gap in the terrain data is a gap in the line, never an invented slope.
    const runs: ProfilePoint[][] = [[]];
    for (const p of points) {
      if (Number.isFinite(p.z)) runs[runs.length - 1].push(p);
      else if (runs[runs.length - 1].length > 0) runs.push([]);
    }
    const drawn = runs.filter((run) => run.length > 1);
    const base = HEIGHT - PAD.bottom;
    const trace = (run: ProfilePoint[]) =>
      run.map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)} ${y(p.z).toFixed(1)}`).join('');
    const line = drawn.map(trace).join('');
    const area = drawn
      .map(
        (run) =>
          `${trace(run)}L${x(run[run.length - 1].d).toFixed(1)} ${base}L${x(run[0].d).toFixed(1)} ${base}Z`,
      )
      .join('');
    const climb = drawn
      .flatMap((run) => run.slice(1).map((p, i) => Math.max(0, p.z - run[i].z)))
      .reduce((sum, rise) => sum + rise, 0);
    return { valid, length, low, high, x, y, line, area, climb };
  }, [points, width]);

  if (!chart) return <p className="missing">{t('terrain.noData')}</p>;
  const { valid, length, low, high, x, y } = chart;
  const current = index === null ? null : valid[Math.min(index, valid.length - 1)];

  const move = (next: number | null) => {
    const clamped = next === null ? null : Math.min(valid.length - 1, Math.max(0, next));
    setIndex(clamped);
    useStore.setState({ profileCursor: clamped === null ? null : valid[clamped].xy });
  };
  const onPointer = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const d = ((event.clientX - box.left - PAD.left) / (width - PAD.left - PAD.right)) * length;
    let best = 0;
    valid.forEach((p, i) => {
      if (Math.abs(p.d - d) < Math.abs(valid[best].d - d)) best = i;
    });
    move(best);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const jump = Math.max(1, Math.round(valid.length / 40));
    const from = index ?? 0;
    const target = { ArrowRight: from + jump, ArrowLeft: from - jump, Home: 0, End: valid.length - 1 }[
      event.key
    ];
    if (target === undefined) return;
    event.preventDefault();
    move(target);
  };

  const read = (p: ProfilePoint) => t('profile.at', { d: f.distance(p.d), z: f.unit(p.z, 1, 'm') });
  // On flat ground the scale is so tight that the labels would touch.
  const all = ticks(low, high, 4);
  const apart = all.length > 1 ? Math.abs(y(all[1]) - y(all[0])) : Infinity;
  const levels = all.filter((_, i) => i % Math.ceil(16 / apart) === 0);
  const cursorX = current ? x(current.d) : 0;
  return (
    <div ref={ref} className="profile-chart">
      <svg
        width={width}
        height={HEIGHT}
        role="slider"
        tabIndex={0}
        aria-label={t('profile.aria', {
          length: f.distance(length),
          min: f.unit(low, 0, 'm'),
          max: f.unit(high, 0, 'm'),
        })}
        aria-valuemin={0}
        aria-valuemax={Math.round(length)}
        aria-valuenow={Math.round(current?.d ?? 0)}
        aria-valuetext={read(current ?? valid[0])}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={(e) => e.pointerType === 'mouse' && move(null)}
        onBlur={() => move(null)}
        onKeyDown={onKeyDown}
      >
        {levels.map((z) => (
          <g key={z}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(z)} y2={y(z)} className="chart-grid" />
            <text x={PAD.left - 6} y={y(z) + 4} textAnchor="end">
              {f.num(z, high - low < 4 ? 1 : 0)}
            </text>
          </g>
        ))}
        <path d={chart.area} className="chart-area" />
        <path d={chart.line} className="chart-line" />
        <line
          x1={PAD.left}
          x2={width - PAD.right}
          y1={HEIGHT - PAD.bottom}
          y2={HEIGHT - PAD.bottom}
          className="chart-axis"
        />
        {ticks(0, length, Math.max(2, Math.floor(width / 90))).map((d) => (
          <text key={d} x={x(d)} y={HEIGHT - 7} textAnchor={d === 0 ? 'start' : 'middle'}>
            {d === 0 ? '0' : length < 1000 ? f.unit(d, 0, 'm') : f.unit(d / 1000, d % 1000 ? 1 : 0, 'km')}
          </text>
        ))}
        {current && (
          <g className="chart-cursor">
            <line x1={cursorX} x2={cursorX} y1={PAD.top - 6} y2={HEIGHT - PAD.bottom} />
            <circle cx={cursorX} cy={y(current.z)} r={5} />
            <text
              x={Math.min(width - PAD.right - 60, Math.max(PAD.left + 60, cursorX))}
              y={13}
              textAnchor="middle"
              className="chart-reading"
            >
              {read(current)}
            </text>
          </g>
        )}
      </svg>
      <p className="hint">
        {t('profile.summary', { length: f.distance(length), climb: f.unit(chart.climb, 0, 'm') })}
      </p>
    </div>
  );
}
