import { useMemo } from 'react';
import type { PointCloud } from '../../domain/types';
import { useI18n, type MessageKey } from '../../i18n';
import { CLASS_COLORS, HEIGHT_RAMP, OTHER_CLASS_COLOR } from '../../scene';
import { Segmented } from '../common/Segmented';
import { useScene } from './sceneStore';

const CLASS_NAMES: Record<number, MessageKey> = {
  0: 'class.unclassified',
  1: 'class.unclassified',
  2: 'class.ground',
  3: 'class.low',
  4: 'class.medium',
  5: 'class.high',
  6: 'class.building',
  7: 'class.noise',
  9: 'class.water',
  12: 'class.overlap',
  17: 'class.bridge',
  18: 'class.noise',
};

function ClassLegend({ cloud }: { cloud: PointCloud }) {
  const { t, f } = useI18n();
  const hidden = useScene((s) => s.hiddenClasses);
  const counts = useMemo(() => {
    if (cloud.classCounts) return [...cloud.classCounts.entries()].filter(([, n]) => n > 0);
    const total = new Map<number, number>();
    for (const c of cloud.classes) total.set(c, (total.get(c) ?? 0) + 1);
    return [...total].sort((a, b) => a[0] - b[0]);
  }, [cloud]);
  const toggle = (c: number) =>
    useScene.setState({ hiddenClasses: hidden.includes(c) ? hidden.filter((h) => h !== c) : [...hidden, c] });
  return (
    <fieldset>
      <legend>{t('scene.classes')}</legend>
      {counts.map(([c, n]) => (
        <label key={c} className="check-row">
          <input type="checkbox" checked={!hidden.includes(c)} onChange={() => toggle(c)} />
          <span
            className="swatch"
            style={{ background: CLASS_COLORS[c] ?? OTHER_CLASS_COLOR }}
            aria-hidden="true"
          />
          <span>
            {CLASS_NAMES[c] ? t(CLASS_NAMES[c]) : t('class.other', { n: c })}
            <span className="layer-status">
              {f.share(n / (cloud.classCounts ? cloud.totalInClip : cloud.count))}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function HeightLegend() {
  const { t } = useI18n();
  const max = HEIGHT_RAMP[HEIGHT_RAMP.length - 1][0];
  return (
    <div className="height-legend">
      <p className="hint">{t('scene.heightLegend')}</p>
      <div>
        {HEIGHT_RAMP.map(([height, color]) => (
          <span key={height}>
            <span className="swatch" style={{ background: color }} aria-hidden="true" />
            {height}
            {height === max ? '+' : ''}
          </span>
        ))}
      </div>
    </div>
  );
}

export function CloudControls({ cloud }: { cloud: PointCloud }) {
  const { t, f } = useI18n();
  const { cloudMode, cloudVisible, pointSize } = useScene();
  return (
    <div className="cloud-controls">
      <label className="check-row">
        <input
          type="checkbox"
          checked={cloudVisible}
          onChange={() => useScene.setState({ cloudVisible: !cloudVisible })}
        />
        <span>{t('scene.showCloud')}</span>
      </label>
      <Segmented
        legend={t('scene.colorBy')}
        value={cloudMode}
        onChange={(value) => useScene.setState({ cloudMode: value })}
        options={[
          { value: 'class', label: t('scene.color.class') },
          { value: 'height', label: t('scene.color.height') },
          ...(cloud.colors ? [{ value: 'rgb' as const, label: t('scene.color.rgb') }] : []),
        ]}
      />
      <label className="range-row">
        <span>{t('scene.pointSize')}</span>
        <input
          type="range"
          min={0.1}
          max={2}
          step={0.1}
          value={pointSize}
          onChange={(e) => useScene.setState({ pointSize: Number(e.target.value) })}
        />
        <output>{f.unit(pointSize, 1, 'm')}</output>
      </label>
      {cloudMode === 'class' && <ClassLegend cloud={cloud} />}
      {cloudMode === 'height' && <HeightLegend />}
    </div>
  );
}
