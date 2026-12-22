import { useEffect } from 'react';
import { useResource } from '../../app/resources';
import { isLoaded, useStore, type Scope } from '../../app/store';
import { useTerrain } from '../../app/useTerrain';
import type { BBox, TerrainGrid } from '../../domain/types';
import { TOXO } from '../../map/palette';
import { loadOrthophoto } from '../../scene';
import { useAccess } from '../sections/useAccess';
import { useScene } from './sceneStore';

/** Outer pixel edges of the grid: its x0/y0 are cell centres. */
function gridBBox(g: TerrainGrid): BBox {
  const left = g.x0 - g.cell / 2;
  const top = g.y0 + g.cell / 2;
  return [left, top - g.height * g.cell, left + g.width * g.cell, top];
}

/** Phones have little graphics memory: a quarter of the desktop texture is enough for their screen. */
const textureLimit = () => (matchMedia('(pointer: coarse)').matches ? 2048 : 4096);

/** Pushes store and data into the 3D engine. */
export function useSceneSync(scope: Scope) {
  const scene = useScene((s) => s.scene);
  const { mode, exaggeration, cloudMode, cloudVisible, pointSize, hiddenClasses } = useScene();
  const plots = useStore((s) => s.plots);
  const cloud = useStore((s) => (s.cloud?.scope === scope.key ? s.cloud.data : null));
  const single = scope.plots.length === 1 ? scope.plots[0] : null;
  const { chosen } = useAccess(single);
  const terrain = useTerrain(scope);
  const grid = terrain.value ?? null;
  const bbox = grid && gridBBox(grid);
  const ortho = useResource(
    bbox &&
      scene && {
        key: `ortho:${bbox.join()}`,
        load: (signal) => loadOrthophoto(bbox, Math.min(textureLimit(), scene.maxTextureSize), signal),
      },
  );
  const texture = ortho.value ?? null;

  useEffect(() => {
    if (scene && grid) scene.setTerrain(grid, texture);
  }, [scene, grid, texture]);

  useEffect(() => {
    scene?.setPlots(
      plots.filter(isLoaded).map((p) => ({ ref14: p.ref14, geometry: p.parcel.geometry, color: TOXO })),
      scope.geometry,
    );
  }, [scene, plots, scope]);

  useEffect(() => {
    scene?.setAccess(chosen && single ? { point: chosen.point, central: single.metrics.centralPoint } : null);
  }, [scene, chosen, single]);

  useEffect(() => scene?.setPointCloud(cloud), [scene, cloud]);
  useEffect(() => {
    scene?.setCloudStyle({ mode: cloudMode, visible: cloudVisible, size: pointSize, hiddenClasses });
  }, [scene, cloudMode, cloudVisible, pointSize, hiddenClasses]);
  useEffect(() => scene?.setExaggeration(exaggeration), [scene, exaggeration]);
  useEffect(() => scene?.setMode(mode), [scene, mode, grid]);

  return { terrain, ortho, cloud };
}
