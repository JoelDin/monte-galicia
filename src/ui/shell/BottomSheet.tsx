import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { usePanel, type Snap } from '../panel/panelStore';

const ORDER: Snap[] = ['peek', 'half', 'full'];
/** Faster than this (px/ms) counts as a flick towards the next position. */
const FLICK = 0.5;

function snapHeights(): Record<Snap, number> {
  const height = window.innerHeight;
  return { peek: 192, half: Math.round(height * 0.52), full: height - 64 };
}

interface Props {
  children: ReactNode;
  footer: ReactNode;
}

/** Panel for small screens with three positions; the handle can be dragged, tapped or used by keyboard. */
export function BottomSheet({ children, footer }: Props) {
  const { t } = useI18n();
  const snap = usePanel((s) => s.snap);
  const [heights, setHeights] = useState(snapHeights);
  const [dragged, setDragged] = useState<number | null>(null);
  const drag = useRef({ y: 0, height: 0, lastY: 0, lastTime: 0, speed: 0, moved: false });
  const height = dragged ?? heights[snap];

  useEffect(() => {
    const onResize = () => setHeights(snapHeights());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  useEffect(() => {
    // The map never recentres for the full position: it is completely covered.
    usePanel.setState({ covered: Math.min(heights[snap], heights.half) });
    return () => usePanel.setState({ covered: 0 });
  }, [snap, heights]);

  const onDown = (event: PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      y: event.clientY,
      height,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      speed: 0,
      moved: false,
    };
  };
  const onMove = (event: PointerEvent) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const d = drag.current;
    if (!d.moved && Math.abs(event.clientY - d.y) < 5) return;
    d.moved = true;
    const elapsed = Math.max(1, event.timeStamp - d.lastTime);
    d.speed = (d.lastY - event.clientY) / elapsed;
    d.lastY = event.clientY;
    d.lastTime = event.timeStamp;
    setDragged(Math.min(heights.full, Math.max(90, d.height + d.y - event.clientY)));
  };
  const onUp = () => {
    const d = drag.current;
    if (!d.moved || dragged === null) return setDragged(null);
    let next = ORDER.reduce((best, s) =>
      Math.abs(heights[s] - dragged) < Math.abs(heights[best] - dragged) ? s : best,
    );
    if (Math.abs(d.speed) > FLICK) {
      const candidates = ORDER.filter((s) => (d.speed > 0 ? heights[s] > dragged : heights[s] < dragged));
      next = (d.speed > 0 ? candidates[0] : candidates[candidates.length - 1]) ?? next;
    }
    usePanel.setState({ snap: next });
    setDragged(null);
  };
  const step = () => {
    if (drag.current.moved) return;
    usePanel.setState({ snap: snap === 'half' ? 'full' : 'half' });
  };

  return (
    <aside
      className={`sheet snap-${snap} ${dragged !== null ? 'is-dragging' : ''}`}
      style={{ height }}
      aria-label={t('panel.label')}
    >
      <button
        type="button"
        className="sheet-handle"
        aria-label={snap === 'full' ? t('panel.lower') : t('panel.raise')}
        aria-expanded={snap !== 'peek'}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClick={step}
        onKeyDown={(e) => {
          const i = ORDER.indexOf(snap) + (e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0);
          if (ORDER[i] && ORDER[i] !== snap) {
            e.preventDefault();
            usePanel.setState({ snap: ORDER[i] });
          }
        }}
      >
        <span className={`sheet-arrow ${snap === 'full' ? '' : 'is-up'}`}>
          <Icon name="chevron" size={20} />
        </span>
      </button>
      <div className="panel-scroll">{children}</div>
      {footer}
    </aside>
  );
}
