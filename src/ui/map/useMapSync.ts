import { useEffect, useRef } from 'react';
import { nameOf, useList } from '../../app/list';
import { ALL, OVERLAY_IDS, isLoaded, useStore } from '../../app/store';
import { useScope } from '../../app/useScope';
import { useI18n } from '../../i18n';
import { bboxOf } from '../../lib/geometry';
import { splitRusticRef } from '../../lib/refcat';
import type { MapController } from '../../map/MapController';
import { useMapController } from '../../map/controllerStore';
import { usePanel } from '../panel/panelStore';
import { useAccess } from '../sections/useAccess';

/** Space the plot keeps to the map edges, leaving free what the mobile sheet covers. */
export function fitPadding(): [number, number, number, number] {
  const { covered } = usePanel.getState();
  const [top, right, bottom, left] = covered > 0 ? [84, 68, 56, 64] : [90, 100, 90, 90];
  // On small screens those margins would leave the plot tiny.
  const tall = Math.min(1, (window.innerHeight - covered) / 520);
  const wide = Math.min(1, window.innerWidth / 380);
  return [top * tall, right * wide, bottom * tall + covered, left * wide];
}

/** Pushes the store into the imperative map. */
export function useMapSync(controller: MapController): void {
  const { t, f, lang } = useI18n();
  const plots = useStore((s) => s.plots);
  const active = useStore((s) => s.active);
  const chosenBase = useStore((s) => s.base);
  const overlays = useStore((s) => s.overlays);
  const opacity = useStore((s) => s.cadastreOpacity);
  const tool = useStore((s) => s.tool);
  const profileLine = useStore((s) => s.profileLine);
  const profileCursor = useStore((s) => s.profileCursor);
  const gps = useStore((s) => s.gps);
  const notes = useList((s) => s.notes);
  const scope = useScope();
  const single = scope?.plots.length === 1 ? scope.plots[0] : null;
  const { chosen } = useAccess(single);
  // The start screen is a map sheet; with a plot, what people want to see is the ground.
  const base = chosenBase ?? (plots.length > 0 ? 'ortho' : 'topo');

  useEffect(() => controller.setBase(base), [controller, base]);

  useEffect(() => {
    for (const id of OVERLAY_IDS) controller.setOverlayVisible(id, overlays[id]);
  }, [controller, overlays]);

  useEffect(() => controller.setCadastreOpacity(opacity), [controller, opacity]);
  useEffect(() => controller.setTool(tool), [controller, tool]);
  useEffect(
    () => controller.setProfile(profileLine, profileCursor),
    [controller, profileLine, profileCursor],
  );
  useEffect(() => controller.setGps(gps), [controller, gps]);

  useEffect(
    () =>
      controller.setMeasureFormat(({ kind, value }) =>
        kind === 'distance' ? f.distance(value) : value < 10_000 ? f.m2(value) : f.ha(value),
      ),
    [controller, f],
  );

  useEffect(() => {
    const loaded = plots.filter(isLoaded);
    controller.setPlots(
      loaded.map((plot) => {
        const rustic = splitRusticRef(plot.ref14);
        const label = rustic
          ? t('title.short', { polygon: Number(rustic.polygon), parcel: Number(rustic.parcel) })
          : plot.ref14;
        return {
          ref14: plot.ref14,
          geometry: plot.parcel.geometry,
          active: active === ALL || active === plot.ref14,
          labelAt: plot.metrics.centralPoint,
          label: loaded.length > 1 && active !== plot.ref14 ? (nameOf(notes, plot.ref14) ?? label) : null,
        };
      }),
    );
  }, [controller, plots, active, notes, t, lang]);

  useEffect(
    () => controller.setAccess({ point: chosen, central: single?.metrics.centralPoint ?? null }),
    [controller, chosen, single],
  );

  // A long list takes a while: the map goes to the first plot that arrives and then shows them all.
  const scopeKey = scope?.key ?? (plots.some(isLoaded) ? 'partial' : null);
  useEffect(() => {
    const { plots: current, active: selected, keepView } = useStore.getState();
    if (!scopeKey || keepView) return;
    const geometry = current
      .filter(isLoaded)
      .filter((p) => selected === ALL || p.ref14 === selected)
      .flatMap((p) => p.parcel.geometry);
    if (geometry.length > 0) controller.fit(bboxOf(geometry), fitPadding);
  }, [controller, scopeKey]);

  const empty = plots.length === 0;
  const wasEmpty = useRef(empty);
  useEffect(() => {
    if (empty && !wasEmpty.current && !useStore.getState().keepView) controller.home();
    wasEmpty.current = empty;
  }, [controller, empty]);

  const popover = useMapController((s) => s.popover);
  useEffect(() => controller.showPopover(popover?.at ?? null), [controller, popover]);
}
