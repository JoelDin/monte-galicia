import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { addPlots } from '../../app/actions';
import { useResource } from '../../app/resources';
import { useStore } from '../../app/store';
import type { XY } from '../../domain/types';
import { useI18n } from '../../i18n';
import type { MapController } from '../../map/MapController';
import { closePopover, useMapController } from '../../map/controllerStore';
import { findByPoint } from '../../services/catastro';
import { Icon } from '../common/Icon';
import { Failure, Loading } from '../common/Status';

function Confirm({ ref14, detail }: { ref14: string; detail?: string }) {
  const { t } = useI18n();
  const known = useStore((s) => s.plots.some((p) => p.ref14 === ref14));
  const first = useStore((s) => s.plots.length === 0);
  const add = () => {
    addPlots([ref14]);
    useStore.setState({ tool: null });
    closePopover();
  };
  return (
    <>
      <p className="popover-ref">
        <code>{ref14}</code>
        {detail && <span>{detail}</span>}
      </p>
      {known ? (
        <p className="hint">{t('pick.already')}</p>
      ) : (
        <button type="button" className="button primary" onClick={add} autoFocus>
          {first ? t('pick.open') : t('pick.add')}
        </button>
      )}
    </>
  );
}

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
  return <Confirm ref14={found.value} />;
}

export function MapPopover({ controller }: { controller: MapController }) {
  const { t, f } = useI18n();
  const popover = useMapController((s) => s.popover);
  useEffect(() => {
    if (!popover) return;
    const element = controller.popoverElement;
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && closePopover();
    window.addEventListener('keydown', onKeyDown);
    // The map places it on its next frame; before that it cannot take the focus.
    const timer = setTimeout(() => {
      const sheet = document.querySelector('.start-sheet');
      if (sheet) controller.moveClearOf(element, sheet);
      const first = element.querySelector<HTMLElement>('.button.primary') ?? element.querySelector('button');
      first?.focus({ preventScroll: true });
    }, 260);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearTimeout(timer);
    };
  }, [popover, controller]);
  if (!popover) return null;
  return createPortal(
    <div className="popover" role="dialog" aria-label={t('pick.title')}>
      <button
        type="button"
        className="icon-button popover-close"
        aria-label={t('action.close')}
        onClick={closePopover}
      >
        <Icon name="close" size={18} />
      </button>
      {popover.kind === 'pick' ? (
        <Picked key={popover.at.join()} at={popover.at} />
      ) : (
        <Confirm
          ref14={popover.parcel.ref14}
          detail={
            popover.parcel.officialArea === null
              ? t('status.missing')
              : `${f.m2(popover.parcel.officialArea)} (${t('source.catastro-wfs')})`
          }
        />
      )}
    </div>,
    controller.popoverElement,
  );
}
