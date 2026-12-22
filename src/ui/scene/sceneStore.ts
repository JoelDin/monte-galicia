import { create } from 'zustand';
import type { MonteScene, SceneErrorCode, SceneMode } from '../../scene';

export type CloudMode = 'class' | 'height' | 'rgb';

interface SceneState {
  scene: MonteScene | null;
  error: SceneErrorCode | null;
  mode: SceneMode;
  exaggeration: number;
  /** Degrees clockwise from north. */
  heading: number;
  cloudMode: CloudMode;
  cloudVisible: boolean;
  /** Point diameter, metres. */
  pointSize: number;
  hiddenClasses: number[];
  /** LiDAR files dropped on the window, waiting for the import panel. */
  dropped: File[];
  /** Null: open where there is room for them. */
  settingsOpen: boolean | null;
  importing: boolean;
}

export const useScene = create<SceneState>()(() => ({
  scene: null,
  error: null,
  mode: 'orbit',
  exaggeration: 1,
  heading: 0,
  cloudMode: 'class',
  cloudVisible: true,
  pointSize: 0.5,
  hiddenClasses: [],
  dropped: [],
  settingsOpen: null,
  importing: false,
}));
