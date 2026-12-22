import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { receiveFiles } from './listJob';

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

/** Accepts files anywhere on the window. The LiDAR box inside the 3D panel keeps handling its own. */
export function DropTarget() {
  const { t } = useI18n();
  const [over, setOver] = useState(false);

  useEffect(() => {
    // Enter and leave also fire for every child, so only the balance says if the pointer is still inside.
    let depth = 0;
    const own = (event: DragEvent) => event.target instanceof Element && event.target.closest('.dropzone');
    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth++;
      setOver(true);
    };
    const onLeave = (event: DragEvent) => {
      if (hasFiles(event) && --depth <= 0) setOver(false);
    };
    // Without this the browser would open the file in place of the app.
    const onOver = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setOver(false);
      if (!own(event)) receiveFiles([...(event.dataTransfer?.files ?? [])]);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('dragover', onOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  if (!over) return null;
  return (
    <div className="drop-target" role="status">
      <Icon name="upload" size={36} />
      <strong>{t('file.drop')}</strong>
      <span>{t('file.dropHint')}</span>
    </div>
  );
}
