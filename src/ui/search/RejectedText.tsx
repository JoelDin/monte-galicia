import type { RejectedRef } from '../../app/store';
import { useI18n } from '../../i18n';

/** The text as it was typed and why it is not a reference. */
export function RejectedText({ rejected }: { rejected: RejectedRef }) {
  const { t } = useI18n();
  const length = rejected.input.replace(/[^0-9A-ZÑ]/gi, '').length;
  return (
    <>
      <code>{rejected.input.trim()}</code> {t(`refcat.${rejected.code}`, { n: length })}
    </>
  );
}
