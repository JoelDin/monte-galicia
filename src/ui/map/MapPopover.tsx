import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useResource } from '../../app/resources';
import type { XY } from '../../domain/types';
import { useI18n } from '../../i18n';
import type { MapController } from '../../map/MapController';
import { closePopover, useMapController } from '../../map/controllerStore';
import { findByPoint } from '../../services/catastro';
import { Icon } from '../common/Icon';
import { Failure, Loading } from '../common/Status';
import { MOBILE, useMediaQuery } from '../common/useMediaQuery';
import { PlotCard } from './PlotCard';

/** Asks the Catastro which plot is at a point. */
function Picked({ at }: { at: XY }) {
  const { t } = useI18n();
  const found = useResource({
    key: `point:${at.map((v) => v.toFixed(1)).join()}`,
    load: (signal) => findByPoint(at, signal),
  });
  if (found.status === 'error') {
    if (found.code === 'not-found') return <p>{t('pick.nothing')}</p>;
    return <Failure code={found.code} source="catastro-datos" onRetry={found.retry} />;
  }
  if (found.status !== 'ok') return <Loading label={t('pick.searching')} />;
  return <PlotCard ref14={found.value} />;
}

/** Card of a plot: over its point or, on a phone, at the foot of the screen. */
export function MapPopover({ controller }: { controller: MapController }) {
  const { t } = useI18n();
  const popover = useMapController((s) => s.popover);
  const mobile = useMediaQuery(MOBILE);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popover) return;
    const element = card.current;
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && closePopover();
    window.addEventListener('keydown', onKeyDown);
    if (!element) return () => window.removeEventListener('keydown', onKeyDown);
    element.querySelector('button')?.focus({ preventScroll: true });
    // It grows when the data arrive, and the map places it on its next frame.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => controller.reveal(popover.at, element, !mobile));
      });
    });
    observer.observe(element);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [popover, controller, mobile]);

  if (!popover) return null;
  return createPortal(
    <div
      ref={card}
      className={`popover ${mobile ? 'is-sheet' : ''}`}
      role="dialog"
      aria-label={t('pick.title')}
    >
      <button
        type="button"
        className="icon-button popover-close"
        aria-label={t('action.close')}
        onClick={closePopover}
      >
        <Icon name="close" size={18} />
      </button>
      {popover.ref14 ? (
        <PlotCard key={popover.ref14} ref14={popover.ref14} />
      ) : (
        <Picked key={popover.at.join()} at={popover.at} />
      )}
    </div>,
    mobile ? document.body : controller.popoverElement,
  );
}
