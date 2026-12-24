import { useEffect, useState } from 'react';
import { useStore } from '../../app/store';
import { useI18n } from '../../i18n';
import { useMapController } from '../../map/controllerStore';
import { Icon } from '../common/Icon';
import { useMediaQuery } from '../common/useMediaQuery';

const KEY = 'monte.tip.card';

function wasSeen(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false; // Storage blocked.
  }
}

function remember(): void {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // It will be shown again next time.
  }
}

/** Nothing on the map says that a double click opens the card of a plot, until somebody has done it once. */
export function MapTip() {
  const { t } = useI18n();
  const [seen, setSeen] = useState(wasSeen);
  const opened = useMapController((s) => s.popover !== null);
  const busy = useStore((s) => s.tool !== null);
  const coarse = useMediaQuery('(pointer: coarse)');
  useEffect(() => {
    if (opened) remember();
  }, [opened]);
  if (seen || opened || busy || wasSeen()) return null;
  return (
    <div className="map-tip">
      <p>{t(coarse ? 'tip.cardTouch' : 'tip.card')}</p>
      <button
        type="button"
        className="icon-button"
        aria-label={t('action.close')}
        onClick={() => {
          remember();
          setSeen(true);
        }}
      >
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}
