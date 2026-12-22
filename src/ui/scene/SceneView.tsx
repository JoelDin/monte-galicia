import { useEffect, useRef } from 'react';
import type { Scope } from '../../app/store';
import { isTooSpread } from '../../app/useTerrain';
import { useI18n } from '../../i18n';
import { MonteScene, SceneError } from '../../scene';
import { SOURCES } from '../../domain/sources';
import { Failure, Loading } from '../common/Status';
import { Joystick } from './Joystick';
import { SceneControls } from './SceneControls';
import { useScene } from './sceneStore';
import { useSceneSync } from './useSceneSync';

function SceneOverlay({ scope }: { scope: Scope }) {
  const { t, f } = useI18n();
  const { terrain, ortho, cloud } = useSceneSync(scope);
  const { mode, exaggeration, heading, error, settingsOpen } = useScene();
  const grid = terrain.value;

  return (
    <>
      <div className="scene-messages">
        {error && (
          <p className="failure" role="alert">
            {t(`scene.error.${error}`)}
          </p>
        )}
        {terrain.status === 'loading' && <Loading label={t('terrain.loading')} />}
        {terrain.status === 'error' && (
          <Failure code={terrain.code} source="xunta-mdt2" onRetry={terrain.retry} />
        )}
        {ortho.status === 'loading' && <Loading label={t('scene.loadingOrtho')} />}
        {ortho.status === 'error' && <Failure code={ortho.code} source="ign-pnoa" onRetry={ortho.retry} />}
      </div>
      <SceneControls scope={scope} cloud={cloud} />
      {mode === 'walk' && !settingsOpen && <Joystick />}
      <div className="scene-readout">
        <span
          className="compass"
          role="img"
          aria-label={t('scene.heading', { degrees: Math.round(heading) })}
          style={{ transform: `rotate(${-heading}deg)` }}
        >
          <svg viewBox="-16 -16 32 32" width="34" height="34" aria-hidden="true">
            <path d="M0-14 5 0H-5z" className="needle-north" />
            <path d="M0 14 5 0H-5z" className="needle-south" />
          </svg>
        </span>
        <p>
          <strong>{t('scene.exaggerationValue', { n: f.num(exaggeration, 1) })}</strong>
          {grid && (
            <span>
              {t('scene.terrainSource', {
                source: t(`source.${grid.source}`),
                cell: f.num(grid.cell, grid.cell < 1 ? 1 : 0),
                date: grid.date ? f.date(grid.date) : t('prov.noDate'),
              })}
            </span>
          )}
          {cloud ? (
            <span>{t('scene.lidarLoaded', { n: f.num(cloud.count) })}</span>
          ) : (
            <button
              type="button"
              className="link-button"
              onClick={() => useScene.setState({ settingsOpen: true, importing: true })}
            >
              {t('scene.noLidar')}
            </button>
          )}
          <span className="attribution">
            {[
              ...new Set([
                grid && SOURCES[grid.source].attribution,
                SOURCES['ign-pnoa'].attribution,
                SOURCES['catastro-wfs'].attribution,
                cloud && SOURCES['lidar-local'].attribution,
              ]),
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
        </p>
      </div>
    </>
  );
}

/** Mounted together with its canvas: the engine must never outlive it nor be created without it. */
function SceneStage({ scope }: { scope: Scope }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const onRestored = () => useScene.setState({ error: null });
    element.addEventListener('webglcontextrestored', onRestored);
    let scene: MonteScene | null = null;
    try {
      scene = new MonteScene(element, {
        onError: (e) => useScene.setState({ error: e instanceof SceneError ? e.code : 'context-lost' }),
        onHeading: (heading) => useScene.setState({ heading }),
        onModeChange: (mode) => useScene.setState({ mode }),
      });
      useScene.setState({ scene, error: null });
    } catch (e) {
      console.warn(e);
      useScene.setState({ scene: null, error: 'no-webgl' });
    }
    return () => {
      element.removeEventListener('webglcontextrestored', onRestored);
      useScene.setState({ scene: null, mode: 'orbit' });
      scene?.dispose();
    };
  }, []);

  return (
    <div className="scene-stage">
      <canvas ref={canvas} className="scene-canvas" tabIndex={0} aria-label={t('scene.label')} />
      <SceneOverlay scope={scope} />
    </div>
  );
}

export default function SceneView({ scope }: { scope: Scope }) {
  const { t } = useI18n();
  const error = useScene((s) => s.error);
  if (isTooSpread(scope)) return <p className="scene-spread">{t('terrain.tooSpread')}</p>;
  if (error === 'no-webgl') {
    return (
      <p className="scene-spread" role="alert">
        {t('scene.error.no-webgl')}
      </p>
    );
  }
  return <SceneStage scope={scope} />;
}
