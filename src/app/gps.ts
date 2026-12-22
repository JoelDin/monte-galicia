import { fromLonLat } from '../lib/crs';
import { GPS_OFF, useStore, type GpsErrorCode, type GpsState } from './store';

let watch: number | null = null;
let wakeLock: WakeLockSentinel | null = null;

const patch = (part: Partial<GpsState>) => useStore.setState((s) => ({ gps: { ...s.gps, ...part } }));

const fail = (error: GpsErrorCode) => patch({ status: 'error', error });

async function keepAwake(): Promise<void> {
  if (watch === null || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    patch({ awake: true });
    wakeLock.addEventListener('release', () => patch({ awake: false }));
  } catch {
    patch({ awake: false }); // Low battery or refused: not essential.
  }
}

function onOrientation(event: DeviceOrientationEvent): void {
  if (event.absolute && event.alpha !== null) patch({ heading: (360 - event.alpha) % 360 });
}

export function startGps(): void {
  if (watch !== null) return;
  if (!window.isSecureContext) return fail('insecure');
  if (!('geolocation' in navigator)) return fail('unsupported');
  useStore.setState({ gps: { ...GPS_OFF, status: 'waiting' } });
  watch = navigator.geolocation.watchPosition(
    ({ coords }) => {
      const moving = coords.heading !== null && !Number.isNaN(coords.heading) && (coords.speed ?? 0) > 0.7;
      patch({
        status: 'on',
        error: null,
        position: fromLonLat([coords.longitude, coords.latitude]),
        accuracy: coords.accuracy,
        ...(moving ? { heading: coords.heading } : {}),
      });
    },
    (error) => {
      if (error.code === error.PERMISSION_DENIED) {
        stopGps();
        fail('denied');
      } else {
        fail(error.code === error.TIMEOUT ? 'timeout' : 'unavailable');
      }
    },
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 30_000 },
  );
  window.addEventListener('deviceorientationabsolute', onOrientation as EventListener);
  document.addEventListener('visibilitychange', keepAwake);
  void keepAwake();
}

export function stopGps(): void {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null;
  window.removeEventListener('deviceorientationabsolute', onOrientation as EventListener);
  document.removeEventListener('visibilitychange', keepAwake);
  void wakeLock?.release();
  wakeLock = null;
  useStore.setState({ gps: GPS_OFF });
}
