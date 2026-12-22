import { chosenRefs, useStore } from '../../app/store';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { ListFileButton } from '../import/ListFileButton';
import { exportExcel, useExcelJob } from '../export/excelJob';
import { openImageDialog } from '../export/imageStore';

interface Props {
  adding: boolean;
  onAdd: () => void;
}

export function ListActions({ adding, onAdd }: Props) {
  const { t } = useI18n();
  const ticked = useStore((s) => s.chosen.length);
  const plots = useStore((s) => s.plots);
  const exporting = useExcelJob((s) => s.job.status === 'running');
  const refs = () => chosenRefs(useStore.getState());
  const nothing = !plots.some((p) => p.status === 'ok');

  return (
    <div className="list-actions">
      <button type="button" className="button" aria-expanded={adding} onClick={onAdd}>
        <Icon name={adding ? 'close' : 'plus'} size={18} />
        {adding ? t('action.close') : t('list.add')}
      </button>
      <ListFileButton />
      <button
        type="button"
        className="button primary"
        disabled={nothing || exporting}
        onClick={() => void exportExcel(refs())}
      >
        <Icon name="table" size={18} />
        {ticked > 0 ? t('list.excelChosen', { n: ticked }) : t('list.excel')}
      </button>
      <button
        type="button"
        className="button primary"
        disabled={nothing}
        onClick={() => openImageDialog(refs())}
      >
        <Icon name="image" size={18} />
        {ticked > 0 ? t('list.imageChosen', { n: ticked }) : t('list.image')}
      </button>
    </div>
  );
}
