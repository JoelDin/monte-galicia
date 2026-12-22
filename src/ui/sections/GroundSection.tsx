import { useMemo } from 'react';
import { compassPoint } from '../../access';
import { startGps, stopGps } from '../../app/gps';
import { useStore, type GpsState, type Scope } from '../../app/store';
import type { XY } from '../../domain/types';
import { useI18n } from '../../i18n';
import { distanceToBoundary, pointInMultiPolygon } from '../../lib/geometry';
import { DataList, DataRow } from '../common/DataList';
import { Icon } from '../common/Icon';

function bearingTo(from: XY, to: XY): number {
  return ((Math.atan2(to[0] - from[0], to[1] - from[1]) * 180) / Math.PI + 360) % 360;
}

function Position({ gps, position, scope }: { gps: GpsState; position: XY; scope: Scope }) {
  const { t, f } = useI18n();
  const { inside, distance, bearing } = useMemo(() => {
    const nearest = distanceToBoundary(position, scope.geometry);
    return {
      inside: pointInMultiPolygon(position, scope.geometry),
      distance: nearest.distance,
      bearing: bearingTo(position, nearest.point),
    };
  }, [position, scope]);
  const uncertain = gps.accuracy !== null && gps.accuracy > distance;
  const direction = t(`dir.${compassPoint(bearing)}`);
  return (
    <>
      <p className={`ground-verdict ${uncertain ? 'is-uncertain' : ''}`} role="status">
        {uncertain ? t('ground.uncertain') : inside ? t('ground.inside') : t('ground.outside')}
      </p>
      <DataList>
        <DataRow
          label={t('ground.boundary')}
          value={f.distance(distance)}
          note={t('access.direction', { direction, degrees: f.degrees(bearing) })}
        />
        <DataRow
          label={t('ground.accuracy')}
          value={gps.accuracy !== null && `± ${f.distance(gps.accuracy)}`}
        />
        <DataRow
          label={t('ground.heading')}
          value={gps.heading === null ? null : f.degrees(gps.heading)}
          note={gps.heading === null ? null : t(`dir.${compassPoint(gps.heading)}`)}
        />
      </DataList>
      <p className="hint">{gps.awake ? t('ground.awake') : t('ground.notAwake')}</p>
    </>
  );
}

export function GroundSection({ scope }: { scope: Scope }) {
  const { t } = useI18n();
  const gps = useStore((s) => s.gps);
  const running = gps.status !== 'off' && !(gps.status === 'error' && gps.position === null);
  return (
    <>
      <p>{t('ground.intro')}</p>
      {gps.status === 'error' && gps.error && (
        <div className="failure" role="alert">
          <Icon name="warning" size={18} />
          <p>{t(`ground.error.${gps.error}`)}</p>
        </div>
      )}
      {gps.status === 'waiting' && (
        <p className="loading" role="status">
          {t('ground.waiting')}
        </p>
      )}
      {gps.position && <Position gps={gps} position={gps.position} scope={scope} />}
      <button
        type="button"
        className={running ? 'button' : 'button primary'}
        onClick={() => {
          if (running) return stopGps();
          stopGps();
          startGps();
        }}
      >
        <Icon name={running ? 'stop' : 'locate'} size={20} />
        {running ? t('ground.stop') : t('ground.start')}
      </button>
      <p className="note">{t('ground.notice')}</p>
    </>
  );
}
