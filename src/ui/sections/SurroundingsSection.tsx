import { contextRequest, type ContextKind } from '../../app/requests';
import { useResource } from '../../app/resources';
import { toggleOverlay } from '../../app/actions';
import { useStore, type LoadedPlot, type OverlayId } from '../../app/store';
import type { ContextItem, SourceId } from '../../domain/types';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { SourcedView } from '../common/Status';
import { contextText } from './contextText';

const LAYERS: { kind: ContextKind; source: SourceId; overlay: OverlayId | null }[] = [
  { kind: 'sigpac', source: 'sigpac', overlay: 'sigpac' },
  { kind: 'mvmc', source: 'xunta-mvmc', overlay: 'mvmc' },
  { kind: 'natura', source: 'eea-natura', overlay: 'natura' },
  { kind: 'protected', source: 'eea-cdda', overlay: 'protected' },
  { kind: 'fire', source: 'effis', overlay: 'fire' },
  { kind: 'water', source: 'ign-hidrografia', overlay: 'water' },
  { kind: 'geology', source: 'igme-geode', overlay: null },
];
const VISIBLE_ITEMS = 6;

function Item({ item }: { item: ContextItem }) {
  const { t, f } = useI18n();
  const { title, detail } = contextText(item, t, f);
  return (
    <li>
      <span className="context-title">
        {item.link ? (
          <a href={item.link} target="_blank" rel="noreferrer">
            {title} <Icon name="external" size={13} />
          </a>
        ) : (
          title
        )}
      </span>
      {item.share !== null && (
        <span className="context-share">{t('context.share', { share: f.share(item.share) })}</span>
      )}
      {(detail || item.date) && (
        <span className="context-detail">
          {[detail, item.date && f.date(item.date)].filter(Boolean).join(' · ')}
        </span>
      )}
    </li>
  );
}

function Items({ items }: { items: ContextItem[] }) {
  const { t } = useI18n();
  const first = items.slice(0, VISIBLE_ITEMS);
  const rest = items.slice(VISIBLE_ITEMS);
  const row = (item: ContextItem, i: number) => <Item key={`${item.title}-${i}`} item={item} />;
  return (
    <>
      <ul className="context-items">{first.map(row)}</ul>
      {rest.length > 0 && (
        <details className="more">
          <summary>
            {t('context.more', { n: rest.length })} <Icon name="chevron" size={16} />
          </summary>
          <ul className="context-items">{rest.map(row)}</ul>
        </details>
      )}
    </>
  );
}

function Layer({ plot, layer }: { plot: LoadedPlot; layer: (typeof LAYERS)[number] }) {
  const { t } = useI18n();
  const { kind, source, overlay } = layer;
  const resource = useResource(contextRequest(kind, plot.ref14, plot.parcel.geometry));
  const shown = useStore((s) => (overlay ? s.overlays[overlay] : false));
  const none = t(`context.${kind}.none`);
  return (
    <div className="context-layer">
      <div className="context-head">
        <h3>{t(`context.${kind}`)}</h3>
        {overlay && (resource.value?.value?.length ?? 0) > 0 && (
          <button
            type="button"
            className="link-button"
            aria-pressed={shown}
            onClick={() => toggleOverlay(overlay)}
          >
            {shown ? t('context.hide') : t('context.show')}
          </button>
        )}
      </div>
      <SourcedView resource={resource} source={source} missing={none}>
        {(items) => (items.length > 0 ? <Items items={items} /> : <p>{none}</p>)}
      </SourcedView>
    </div>
  );
}

export function SurroundingsSection({ plot }: { plot: LoadedPlot }) {
  return LAYERS.map((layer) => <Layer key={layer.kind} plot={plot} layer={layer} />);
}
