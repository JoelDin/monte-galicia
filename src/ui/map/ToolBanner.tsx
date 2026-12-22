import { useEffect } from 'react';
import { useStore } from '../../app/store';
import { useI18n } from '../../i18n';
import { closePopover, useMapController } from '../../map/controllerStore';
import { Icon } from '../common/Icon';

/** Instructions of the tool in use and the way out of it. */
export function ToolBanner() {
  const { t } = useI18n();
  const tool = useStore((s) => s.tool);
  const controller = useMapController((s) => s.controller);

  useEffect(() => {
    if (!tool) return;
    // The answer of another tool would stay in the way.
    closePopover();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      useStore.setState({ tool: null });
      closePopover();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tool]);

  if (!tool) return null;
  return (
    <div className="tool-banner" role="status">
      <p>{t(`tool.${tool}`)}</p>
      {tool !== 'pick' && (
        <button
          type="button"
          className="icon-button"
          aria-label={t('tool.undo')}
          title={t('tool.undo')}
          onClick={() => controller?.draw.undo()}
        >
          <Icon name="undo" size={18} />
        </button>
      )}
      <button
        type="button"
        className="button small"
        onClick={() => {
          useStore.setState({ tool: null });
          closePopover();
        }}
      >
        {t('tool.finish')}
      </button>
    </div>
  );
}
