import { directionsUrl, placeUrl } from '../../access';
import type { Scope } from '../../app/store';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { useAccess } from '../sections/useAccess';
import { goToSection } from './panelStore';

/** Always at hand at the bottom of the panel: the way to the plot. */
export function PrimaryAction({ scope }: { scope: Scope }) {
  const { t } = useI18n();
  const single = scope.plots.length === 1 ? scope.plots[0] : null;
  const { resource, chosen } = useAccess(single);

  if (!single) {
    return (
      <div className="primary-action">
        <button type="button" className="button route" onClick={() => goToSection('access')}>
          <Icon name="route" size={20} />
          {t('section.access')}
        </button>
      </div>
    );
  }
  const searching = resource.status === 'loading' || resource.status === 'idle';
  if (searching) {
    return (
      <div className="primary-action">
        <button type="button" className="button route" disabled>
          <Icon name="route" size={20} />
          {t('access.loading')}
        </button>
      </div>
    );
  }
  return (
    <div className="primary-action">
      <a
        className="button route"
        href={chosen ? directionsUrl(chosen.point) : placeUrl(single.metrics.centralPoint)}
        target="_blank"
        rel="noreferrer"
      >
        <Icon name={chosen ? 'route' : 'pick'} size={20} />
        {chosen ? t('access.go') : t('access.viewPlot')}
      </a>
    </div>
  );
}
