import { lazy, Suspense, type CSSProperties } from 'react';
import { goHome } from '../../app/actions';
import { ErrorBoundary } from '../../app/ErrorBoundary';
import { useStore } from '../../app/store';
import { useScope } from '../../app/useScope';
import { useI18n } from '../../i18n';
import { Loading } from '../common/Status';
import { MOBILE, useMediaQuery } from '../common/useMediaQuery';
import { ImageDialog } from '../export/ImageDialog';
import { DropTarget } from '../import/DropTarget';
import { ListDialog } from '../import/ListDialog';
import { InstallDialog } from '../install/InstallDialog';
import { ListView } from '../list/ListView';
import { MapCanvas } from '../map/MapCanvas';
import { MapReadout } from '../map/MapReadout';
import { MapToolbar } from '../map/MapToolbar';
import { ToolBanner } from '../map/ToolBanner';
import { Panel } from '../panel/Panel';
import { usePanel } from '../panel/panelStore';
import { PrimaryAction } from '../panel/PrimaryAction';
import { StartScreen } from '../search/StartScreen';
import { BottomSheet } from './BottomSheet';
import { LangSwitch } from './LangSwitch';
import { UndoNotice } from './UndoNotice';
import { ViewSwitch } from './ViewSwitch';

/** three.js and the scene are only downloaded when someone opens the 3D view. */
const SceneView = lazy(() => import('../scene/SceneView'));

function Scene() {
  const { t } = useI18n();
  const scope = useScope();
  if (!scope) return <Loading />;
  return (
    <ErrorBoundary
      fallback={(reset) => (
        <div className="scene-crash" role="alert">
          <p>{t('scene.crashed')}</p>
          <button type="button" className="button" onClick={reset}>
            {t('action.retry')}
          </button>
        </div>
      )}
    >
      <Suspense fallback={<Loading label={t('scene.loading')} />}>
        <SceneView scope={scope} />
      </Suspense>
    </ErrorBoundary>
  );
}

function Brand() {
  const { t } = useI18n();
  return (
    <button type="button" className="brand" onClick={goHome} aria-label={t('brand.home')}>
      Monte
    </button>
  );
}

export function Workspace() {
  const mobile = useMediaQuery(MOBILE);
  const started = useStore((s) => s.plots.length > 0);
  const view = useStore((s) => s.view);
  const scope = useScope();
  const covered = usePanel((s) => s.covered);
  const is3d = started && view === '3d';
  const isList = started && view === 'list';
  const footer = scope && <PrimaryAction scope={scope} />;

  return (
    <div
      className={`workspace ${started ? '' : 'is-start'} ${is3d ? 'is-3d' : ''} ${isList ? 'is-list' : ''}`}
      style={{ '--covered': `${covered}px` } as CSSProperties}
    >
      {isList && (
        <div className="list-page">
          <div className="list-top">
            <Brand />
            <ViewSwitch />
            <LangSwitch compact={mobile} />
          </div>
          <ListView />
        </div>
      )}
      <div className="stage" hidden={isList}>
        <MapCanvas hidden={is3d || isList} />
        {is3d && <Scene />}
        {!is3d && <MapToolbar />}
        {!is3d && <MapReadout />}
        <ToolBanner />
        {started && !isList && (
          <div className="stage-top">
            {mobile && <Brand />}
            <ViewSwitch />
            {mobile && <LangSwitch compact />}
          </div>
        )}
      </div>
      {!started && <StartScreen />}
      {started &&
        !isList &&
        (mobile ? (
          <BottomSheet footer={footer}>
            <Panel scope={scope} />
          </BottomSheet>
        ) : (
          <aside className="side-panel">
            <div className="side-head">
              <Brand />
              <LangSwitch />
            </div>
            <div className="panel-scroll">
              <Panel scope={scope} />
            </div>
            {footer}
          </aside>
        ))}
      <ImageDialog />
      <ListDialog />
      <InstallDialog />
      <DropTarget />
      <UndoNotice />
    </div>
  );
}
