import { setView } from '../../app/actions';
import { useStore } from '../../app/store';
import { useI18n } from '../../i18n';
import { usePanel } from '../panel/panelStore';
import { Segmented } from '../common/Segmented';

export function ViewSwitch() {
  const { t } = useI18n();
  const view = useStore((s) => s.view);
  return (
    <Segmented
      className="view-switch"
      legend={t('view.label')}
      value={view}
      onChange={(next) => {
        setView(next);
        // On a phone the 3D scene needs the whole screen.
        if (next === '3d') usePanel.setState({ snap: 'peek' });
      }}
      options={[
        { value: '2d', label: '2D', name: t('view.2d') },
        { value: '3d', label: '3D', name: t('view.3d') },
        { value: 'list', label: t('view.list'), name: t('view.listName') },
      ]}
    />
  );
}
