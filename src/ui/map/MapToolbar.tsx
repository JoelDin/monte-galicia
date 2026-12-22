import { useState } from 'react';
import { setTool } from '../../app/actions';
import { startGps, stopGps } from '../../app/gps';
import { useStore } from '../../app/store';
import { useScope } from '../../app/useScope';
import { useI18n, type MessageKey } from '../../i18n';
import { bboxOf } from '../../lib/geometry';
import { useMapController } from '../../map/controllerStore';
import { Icon, type IconName } from '../common/Icon';
import { LayersPanel } from './LayersPanel';
import { fitPadding } from './useMapSync';

interface ToolProps {
  icon: IconName;
  label: MessageKey;
  onClick: () => void;
  pressed?: boolean;
  className?: string;
}

function Tool({ icon, label, onClick, pressed, className }: ToolProps) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      className={`tool ${className ?? ''}`}
      aria-label={t(label)}
      title={t(label)}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}

export function MapToolbar() {
  const [layers, setLayers] = useState(false);
  const controller = useMapController((s) => s.controller);
  const tool = useStore((s) => s.tool);
  const gps = useStore((s) => s.gps);
  const scope = useScope();

  const locate = () => {
    if (gps.status === 'off' || gps.status === 'error') {
      stopGps();
      startGps();
    } else if (gps.position) controller?.centerOn(gps.position, 0.8);
  };

  return (
    <div className="map-tools">
      <div className="tool-group">
        <Tool icon="layers" label="map.layers" pressed={layers} onClick={() => setLayers(!layers)} />
        {scope && (
          <Tool
            icon="fit"
            label="map.fit"
            onClick={() => controller?.fit(bboxOf(scope.geometry), fitPadding)}
          />
        )}
        <Tool icon="locate" label="map.locate" pressed={gps.status === 'on'} onClick={locate} />
      </div>
      <div className="tool-group measure-tools">
        <Tool
          icon="ruler"
          label="map.distance"
          pressed={tool === 'distance'}
          onClick={() => setTool('distance')}
        />
        <Tool icon="area" label="map.area" pressed={tool === 'area'} onClick={() => setTool('area')} />
      </div>
      <div className="tool-group zoom-tools">
        <Tool icon="plus" label="map.zoomIn" onClick={() => controller?.zoomBy(0.5)} />
        <Tool icon="minus" label="map.zoomOut" onClick={() => controller?.zoomBy(2)} />
      </div>
      {layers && <LayersPanel onClose={() => setLayers(false)} />}
    </div>
  );
}
