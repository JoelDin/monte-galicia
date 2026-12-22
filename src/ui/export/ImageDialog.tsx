import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { Loading } from '../common/Status';
import { ImageForm } from './ImageForm';
import { outputSize, useImageDialog } from './imageStore';
import { isoDay, saveBlob } from './saveBlob';
import { useFullRender, usePreview } from './useImage';
import { useSheet } from './useSheet';

const close = () => useImageDialog.setState({ open: false });

/** Only phones and some desktops can hand a file to another app. */
function canShareFiles(): boolean {
  const probe = new File([''], 'monte.png', { type: 'image/png' });
  return typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] });
}

function DialogContent() {
  const { t } = useI18n();
  const { choice } = useImageDialog();
  const sheet = useSheet();
  const [attempt, setAttempt] = useState(0);
  const preview = usePreview(sheet, attempt);
  const full = useFullRender(sheet);
  const [shareable] = useState(canShareFiles);
  const none = sheet.plots.length === 0;
  const working = full.progress !== null;
  const { width, height } = outputSize(choice).size;
  const error = full.error ?? preview.error;

  const fileName = () => {
    const base = sheet.plots.length === 1 ? sheet.plots[0].ref14 : 'montes';
    return `${base}-${isoDay(new Date())}.${choice.format === 'jpeg' ? 'jpg' : 'png'}`;
  };
  const share = (blob: Blob) =>
    navigator.share({ files: [new File([blob], fileName(), { type: blob.type })] }).catch((e: unknown) => {
      // The user closed the menu, or the browser forgot the tap while the image was being made.
      if (e instanceof DOMException && e.name === 'NotAllowedError') saveBlob(fileName(), blob);
    });

  return (
    <>
      <header className="image-head">
        <h2 id="image-title">{t('image.title')}</h2>
        <button type="button" className="icon-button" aria-label={t('action.close')} onClick={close}>
          <Icon name="close" />
        </button>
      </header>
      <div className="image-body">
        <div className="image-preview" aria-busy={preview.busy}>
          {none ? (
            <p>{t('image.pickOne')}</p>
          ) : (
            <>
              {preview.url && (
                <img
                  src={preview.url}
                  alt={t('image.preview')}
                  style={{ aspectRatio: `${width} / ${height}` }}
                  className={preview.busy ? 'is-old' : undefined}
                />
              )}
              {preview.busy && <Loading label={t('image.previewing')} />}
            </>
          )}
        </div>
        <ImageForm suggested={sheet.suggested} />
      </div>
      <footer className="image-foot">
        {error && !working && (
          <div className="failure" role="alert">
            <Icon name="warning" />
            <p>
              {t('image.failed')} {t(`error.${error}`)}
            </p>
            <button type="button" className="button small" onClick={() => setAttempt(attempt + 1)}>
              {t('action.retry')}
            </button>
          </div>
        )}
        {full.progress !== null && (
          <label className="excel-progress">
            <span role="status">{t('image.rendering')}</span>
            <progress value={full.progress} max={1} />
          </label>
        )}
        <div className="button-row">
          {shareable && (
            <button
              type="button"
              className="button"
              disabled={none || working}
              onClick={() => void full.run(share)}
            >
              <Icon name="share" size={18} />
              {t('image.share')}
            </button>
          )}
          <button
            type="button"
            className="button primary"
            disabled={none || working}
            onClick={() => void full.run((blob) => saveBlob(fileName(), blob))}
          >
            <Icon name="download" size={18} />
            {t('image.download')}
          </button>
        </div>
      </footer>
    </>
  );
}

export function ImageDialog() {
  const open = useImageDialog((s) => s.open);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    if (!open) ref.current?.close();
  }, [open]);
  return (
    <dialog ref={ref} className="image-dialog" aria-labelledby="image-title" onClose={close}>
      {open && <DialogContent />}
    </dialog>
  );
}
