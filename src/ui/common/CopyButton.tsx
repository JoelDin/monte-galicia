import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import { Icon } from './Icon';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard API needs HTTPS and permission; this still works on plain HTTP in a local network.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const done = document.execCommand('copy');
    area.remove();
    return done;
  }
}

interface Props {
  text: string;
  /** What is copied, for screen readers ("Copiar a referencia"). */
  label: string;
  /** Shows the label next to the icon. */
  wide?: boolean;
}

export function CopyButton({ text, label, wide = false }: Props) {
  const { t } = useI18n();
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    setState((await copyText(text)) ? 'done' : 'failed');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), 2000);
  };
  const feedback = state === 'done' ? t('copy.done') : state === 'failed' ? t('copy.failed') : null;

  return (
    <button
      type="button"
      className={wide ? 'button' : 'icon-button'}
      onClick={copy}
      aria-label={wide ? undefined : label}
      title={wide ? undefined : label}
    >
      <Icon name={state === 'done' ? 'check' : 'copy'} size={18} />
      {wide && <span>{feedback ?? label}</span>}
      <span className="visually-hidden" role="status">
        {feedback}
      </span>
    </button>
  );
}
