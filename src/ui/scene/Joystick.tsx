import { useEffect, useRef, type PointerEvent } from 'react';
import { useI18n } from '../../i18n';
import { useMediaQuery } from '../common/useMediaQuery';
import { useScene } from './sceneStore';

const REACH = 44;

/** Touch control for walking. It writes to the engine directly, without rendering on every move. */
export function Joystick() {
  const { t } = useI18n();
  const coarse = useMediaQuery('(pointer: coarse)');
  const knob = useRef<HTMLSpanElement>(null);

  const stop = () => {
    useScene.getState().scene?.setWalkInput(0, 0);
    if (knob.current) knob.current.style.transform = '';
  };
  useEffect(() => () => useScene.getState().scene?.setWalkInput(0, 0), []);

  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = event.currentTarget.getBoundingClientRect();
    let dx = event.clientX - box.left - box.width / 2;
    let dy = event.clientY - box.top - box.height / 2;
    const length = Math.hypot(dx, dy);
    if (length > REACH) {
      dx *= REACH / length;
      dy *= REACH / length;
    }
    if (knob.current) knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
    useScene.getState().scene?.setWalkInput(-dy / REACH, dx / REACH);
  };

  return (
    <>
      <p className="walk-hint">{coarse ? t('scene.walkHint.touch') : t('scene.walkHint.keys')}</p>
      <div
        className="joystick"
        role="img"
        aria-label={t('scene.joystick')}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={move}
        onPointerUp={stop}
        onPointerCancel={stop}
      >
        <span ref={knob} />
      </div>
    </>
  );
}
