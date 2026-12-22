import { useState } from 'react';
import { nameOf, useList } from '../../app/list';
import { useStore, type Scope } from '../../app/store';
import { useTerrain } from '../../app/useTerrain';
import type { PointCloud, SourceId } from '../../domain/types';
import { useI18n } from '../../i18n';
import type { SceneMode } from '../../scene';
import { Icon, type IconName } from '../common/Icon';
import { Segmented } from '../common/Segmented';
import { useMediaQuery } from '../common/useMediaQuery';
import { CloudControls } from './CloudControls';
import { isoDay } from '../export/saveBlob';
import { LidarPanel } from './LidarPanel';
import { saveSceneImage } from './saveSceneImage';
import { useScene } from './sceneStore';

const MODES: { value: SceneMode; icon: IconName }[] = [
  { value: 'orbit', icon: 'orbit' },
  { value: 'walk', icon: 'walk' },
  { value: 'flyover', icon: 'fly' },
];

function SaveImage({ scope, cloud }: { scope: Scope; cloud: PointCloud | null }) {
  const { t, f } = useI18n();
  const scene = useScene((s) => s.scene);
  const terrain = useTerrain(scope).value;
  const [failed, setFailed] = useState(false);
  const single = scope.plots.length === 1 ? scope.plots[0].ref14 : null;
  const name = useList((s) => (single ? nameOf(s.notes, single) : null));

  const save = async () => {
    if (!scene || !terrain) return;
    const caption = single
      ? [name, single].filter(Boolean).join(', ')
      : t('title.plots', { n: scope.plots.length });
    const file = `${single ?? 'montes'}-3d-${isoDay(new Date())}.png`;
    try {
      const { exaggeration, cloudVisible } = useScene.getState();
      const sources: SourceId[] = [terrain.source, 'ign-pnoa', 'catastro-wfs'];
      if (cloud && cloudVisible) sources.push('lidar-local');
      const heights = t('scene.exaggerationValue', { n: f.num(exaggeration, 1) });
      await saveSceneImage(scene, { sources, heights, caption, file });
      setFailed(false);
    } catch (e) {
      console.warn(e);
      setFailed(true);
    }
  };
  return (
    <>
      <button
        type="button"
        className="tool"
        aria-label={t('scene.saveImage')}
        title={t('scene.saveImage')}
        disabled={!scene || !terrain}
        onClick={() => void save()}
      >
        <Icon name="image" />
      </button>
      {failed && (
        <p className="scene-save-failed" role="alert">
          {t('scene.saveFailed')}
        </p>
      )}
    </>
  );
}

export function SceneControls({ scope, cloud }: { scope: Scope; cloud: PointCloud | null }) {
  const { t, f } = useI18n();
  const { mode, exaggeration, scene } = useScene();
  const wide = useMediaQuery('(min-width: 1400px) and (min-height: 600px)');
  const open = useScene((s) => s.settingsOpen) ?? wide;
  const coarse = useMediaQuery('(pointer: coarse)');
  const importing = useScene((s) => s.importing);

  return (
    <div className="scene-controls">
      <div className="scene-bar">
        <Segmented
          legend={t('scene.mode')}
          value={mode}
          onChange={(value) =>
            // The settings would be under the joystick.
            useScene.setState({ mode: value, ...(value === 'walk' && coarse ? { settingsOpen: false } : {}) })
          }
          options={MODES.map(({ value, icon }) => ({
            value,
            label: (
              <>
                <Icon name={icon} size={20} />
                <span>{t(`scene.mode.${value}`)}</span>
              </>
            ),
            name: t(`scene.mode.${value}`),
          }))}
        />
        <button
          type="button"
          className="tool"
          aria-label={t('scene.reset')}
          title={t('scene.reset')}
          onClick={() => {
            useScene.setState({ mode: 'orbit' });
            scene?.resetView();
          }}
        >
          <Icon name="reset" />
        </button>
        <SaveImage scope={scope} cloud={cloud} />
        <button
          type="button"
          className="tool"
          aria-label={t('scene.settings')}
          title={t('scene.settings')}
          aria-expanded={open}
          onClick={() => useScene.setState({ settingsOpen: !open })}
        >
          <Icon name="layers" />
        </button>
      </div>
      {open && (
        <div className="scene-settings">
          <label className="range-row">
            <span>{t('scene.exaggeration')}</span>
            <input
              type="range"
              min={1}
              max={5}
              step={0.5}
              value={exaggeration}
              onChange={(e) => useScene.setState({ exaggeration: Number(e.target.value) })}
            />
            <output>{f.num(exaggeration, 1)}×</output>
          </label>
          {cloud ? (
            <>
              <CloudControls cloud={cloud} />
              <button type="button" className="button" onClick={() => useStore.setState({ cloud: null })}>
                <Icon name="trash" size={18} />
                {t('lidar.remove')}
              </button>
            </>
          ) : (
            <p className="hint">{t('scene.noLidarLong')}</p>
          )}
          <button
            type="button"
            className="button"
            aria-expanded={importing}
            onClick={() => useScene.setState({ importing: !importing })}
          >
            <Icon name="upload" size={18} />
            {t('lidar.import')}
          </button>
          {importing && <LidarPanel key={scope.key} scope={scope} />}
        </div>
      )}
    </div>
  );
}
