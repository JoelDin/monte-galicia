import type OlMap from 'ol/Map';
import type { MonteScene } from '../scene';
import { useMapController } from '../map/controllerStore';
import { useScene } from '../ui/scene/sceneStore';
import { useStore } from './store';

declare global {
  interface Window {
    __monte?: { store: typeof useStore; readonly map: OlMap | null; readonly scene: MonteScene | null };
  }
}

/** Handles for browser tests: in development, or in production with `?debug`. */
export function exposeForTests(): void {
  if (!import.meta.env.DEV && !location.search.includes('debug')) return;
  window.__monte = {
    store: useStore,
    get map() {
      return useMapController.getState().controller?.map ?? null;
    },
    get scene() {
      return useScene.getState().scene;
    },
  };
}
