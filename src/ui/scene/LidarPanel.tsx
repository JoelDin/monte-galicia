import { useEffect, useMemo, useRef, useId, useState, type DragEvent } from 'react';
import { tilesRequest } from '../../app/requests';
import { useResource } from '../../app/resources';
import { useStore, type Scope } from '../../app/store';
import { useTerrain } from '../../app/useTerrain';
import type { LidarTile, PointCloud, TerrainGrid } from '../../domain/types';
import { useI18n } from '../../i18n';
import { cnigTiles } from '../../lidar';
import { sampleElevation } from '../../services/terrain';
import { CopyButton } from '../common/CopyButton';
import { Icon } from '../common/Icon';
import { Failure, Loading } from '../common/Status';
import { useScene } from './sceneStore';
import { useImport } from './useImport';

function Tile({ tile }: { tile: LidarTile }) {
  const { t, f } = useI18n();
  return (
    <li>
      <div>
        <code>{tile.name}</code>
        <CopyButton text={tile.name} label={t('lidar.copyName')} />
      </div>
      <p>{[t(`source.${tile.source}`), f.date(tile.date), tile.sizeHint].filter(Boolean).join(' · ')}</p>
      <a href={tile.url} target="_blank" rel="noreferrer">
        {t('lidar.officialPage')} <Icon name="external" size={14} />
      </a>
    </li>
  );
}

function TileList({ tiles }: { tiles: LidarTile[] }) {
  return (
    <ul className="tile-list">
      {tiles.map((tile) => (
        <Tile key={`${tile.source}-${tile.name}`} tile={tile} />
      ))}
    </ul>
  );
}

function Tiles({ scope }: { scope: Scope }) {
  const { t } = useI18n();
  const tiles = useResource(tilesRequest(scope.key, scope.geometry));
  if (tiles.status === 'error') {
    return (
      <>
        <Failure code={tiles.code} source="xunta-lidar" onRetry={tiles.retry} />
        <p className="hint">{t('lidar.approximate')}</p>
        <TileList tiles={cnigTiles(scope.geometry)} />
      </>
    );
  }
  if (tiles.status !== 'ok') return <Loading label={t('lidar.searching')} />;
  if (tiles.value.length === 0) return <p className="missing">{t('lidar.noTiles')}</p>;
  return (
    <>
      <TileList tiles={tiles.value} />
      <p className="hint">{t('lidar.cnigNames')}</p>
    </>
  );
}

function DropZone({ onFiles }: { onFiles: (files: File[]) => void }) {
  const { t } = useI18n();
  const id = useId();
  const [over, setOver] = useState(false);
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    onFiles([...event.dataTransfer.files]);
  };
  return (
    <div
      className={`dropzone ${over ? 'is-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <input
        id={id}
        type="file"
        multiple
        accept=".laz,.las,.zip,.tif,.tiff"
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      <label htmlFor={id}>
        <Icon name="upload" size={24} />
        <strong>{t('lidar.choose')}</strong>
        <span>{t('lidar.formats')}</span>
      </label>
    </div>
  );
}

/** How far the ground points of the file are from the terrain model: typical value, metres. */
function groundOffset(cloud: PointCloud, grid: TerrainGrid | null): number | null {
  if (!grid) return null;
  const gaps: number[] = [];
  const step = Math.max(1, Math.floor(cloud.count / 20_000));
  for (let i = 0; i < cloud.count; i += step) {
    if (cloud.classes[i] !== 2) continue;
    const [x, y, z] = [0, 1, 2].map((k) => cloud.positions[3 * i + k] + cloud.origin[k]);
    const gap = z - sampleElevation(grid, [x, y]);
    if (!Number.isNaN(gap)) gaps.push(gap);
  }
  return gaps.length > 20 ? gaps.sort((a, b) => a - b)[gaps.length >> 1] : null;
}

export function LidarPanel({ scope }: { scope: Scope }) {
  const { t, f } = useI18n();
  const terrain = useTerrain(scope);
  const { state, start, cancel } = useImport(scope, terrain.value ?? null);
  const ready = terrain.status === 'ok' || terrain.status === 'error';
  useEffect(() => {
    // The heights of the points are measured from the terrain, so it has to be there first.
    const { dropped } = useScene.getState();
    if (!ready || dropped.length === 0) return;
    useScene.setState({ dropped: [] });
    void start(dropped);
  });

  const cloud = useStore((s) => (s.cloud?.scope === scope.key ? s.cloud.data : null));
  const offset = useMemo(() => cloud && groundOffset(cloud, terrain.value ?? null), [cloud, terrain.value]);

  // The list of tiles is long and pushes the answer out of sight.
  const answer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status !== 'idle') answer.current?.scrollIntoView({ block: 'nearest' });
  }, [state.status]);

  return (
    <div className="lidar-panel">
      <p>{t('lidar.explain')}</p>
      <h3>{t('lidar.tiles')}</h3>
      <Tiles scope={scope} />
      <h3>{t('lidar.yourFile')}</h3>
      <div ref={answer} className="lidar-answer">
        {state.status === 'working' ? (
          <div className="import-progress" role="status">
            <p>{t('lidar.reading', { file: state.file, percent: f.percent(state.fraction) })}</p>
            <progress value={state.fraction} max={1} />
            <button type="button" className="button" onClick={cancel}>
              {t('action.cancel')}
            </button>
          </div>
        ) : (
          <DropZone onFiles={(files) => void start(files)} />
        )}
        {state.status === 'error' && <Failure code={state.code} />}
        {state.status === 'done' && offset !== null && Math.abs(offset) > 8 && (
          <p className="field-error" role="alert">
            {t('lidar.offset', { n: f.distance(Math.abs(offset)) })}
          </p>
        )}
        {state.status === 'done' && (
          <p role="status">{state.cloud ? t('lidar.doneCloud') : t('lidar.doneTerrain')}</p>
        )}
      </div>
      {terrain.imported && (
        <button
          type="button"
          className="link-button"
          onClick={() => useStore.setState({ terrainFile: null })}
        >
          {t('lidar.removeTerrain')}
        </button>
      )}
      <p className="hint">{t('lidar.local')}</p>
    </div>
  );
}
