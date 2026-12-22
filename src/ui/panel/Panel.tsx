import { useState } from 'react';
import { setView } from '../../app/actions';
import { useList } from '../../app/list';
import { useStore, type Scope } from '../../app/store';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { SearchTabs } from '../search/SearchTabs';
import { LinkedNotice } from '../list/LinkedNotice';
import { AccessSection } from '../sections/AccessSection';
import { CadastreSection } from '../sections/CadastreSection';
import { CoordinatesSection } from '../sections/CoordinatesSection';
import { ExportSection } from '../sections/ExportSection';
import { GroundSection } from '../sections/GroundSection';
import { MeasuresSection } from '../sections/MeasuresSection';
import { OwnDataSection } from '../sections/OwnDataSection';
import { SurroundingsSection } from '../sections/SurroundingsSection';
import { TerrainSection } from '../sections/TerrainSection';
import { VegetationSection } from '../sections/VegetationSection';
import { PlotList } from './PlotList';
import { PlotTitle } from './PlotTitle';
import { Section } from './Section';
import { SectionNav } from './SectionNav';
import { SECTIONS } from './panelStore';

function PanelTools() {
  const { t } = useI18n();
  const [searching, setSearching] = useState(false);
  return (
    <div className="panel-tools">
      <div className="button-row">
        <button
          type="button"
          className="button"
          aria-expanded={searching}
          onClick={() => {
            setSearching(!searching);
            useStore.setState({ tool: null });
          }}
        >
          <Icon name={searching ? 'close' : 'plus'} size={18} />
          {searching ? t('action.close') : t('plots.add')}
        </button>
        <button type="button" className="button" onClick={() => setView('list')}>
          <Icon name="table" size={18} />
          {t('list.title')}
        </button>
      </div>
      {searching && <SearchTabs autoFocus onDone={() => setSearching(false)} />}
    </div>
  );
}

function Sections({ scope }: { scope: Scope }) {
  const single = scope.plots.length === 1 ? scope.plots[0] : null;
  const hasOwn = useList((s) => !!single && !!s.notes[single.ref14]?.extra);
  const visible = SECTIONS.filter((id) =>
    id === 'own' ? hasOwn : single || (id !== 'cadastre' && id !== 'surroundings'),
  );
  return (
    <>
      <SectionNav sections={visible} />
      {single && (
        <Section id="cadastre">
          <CadastreSection plot={single} />
        </Section>
      )}
      {single && hasOwn && (
        <Section id="own">
          <OwnDataSection ref14={single.ref14} />
        </Section>
      )}
      <Section id="measures">
        <MeasuresSection scope={scope} />
      </Section>
      <Section id="access">
        <AccessSection scope={scope} />
      </Section>
      <Section id="terrain">
        <TerrainSection scope={scope} />
      </Section>
      <Section id="vegetation">
        <VegetationSection scope={scope} />
      </Section>
      {single && (
        <Section id="surroundings">
          <SurroundingsSection plot={single} />
        </Section>
      )}
      <Section id="coordinates">
        <CoordinatesSection scope={scope} />
      </Section>
      <Section id="export">
        <ExportSection scope={scope} />
      </Section>
      <Section id="ground">
        <GroundSection scope={scope} />
      </Section>
    </>
  );
}

export function Panel({ scope }: { scope: Scope | null }) {
  const { t } = useI18n();
  const total = useStore((s) => s.plots.length);
  const loading = useStore((s) => s.plots.filter((p) => p.status === 'loading').length);
  return (
    <>
      <LinkedNotice />
      {scope && <PlotTitle key={`title-${scope.key}`} scope={scope} />}
      {!scope && loading > 0 && (
        <p className="loading panel-loading" role="status">
          {total > 1 ? t('plots.progress', { done: total - loading, total }) : t('plots.loading')}
        </p>
      )}
      <PlotList />
      <PanelTools />
      {scope && <Sections key={`sections-${scope.key}`} scope={scope} />}
    </>
  );
}
