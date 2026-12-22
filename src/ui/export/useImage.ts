import { useEffect, useState } from 'react';
import { failureCode, type FailureCode } from '../../app/resources';
import type { Sheet } from './useSheet';

/** Long side of the preview, in pixels. */
const PREVIEW_SIDE = 1000;
/** Every preview asks the map services again: wait until the choices settle. */
const SETTLE_MS = 450;

const render = async (...args: Parameters<(typeof import('../../export/image'))['renderImage']>) =>
  (await import('../../export/image')).renderImage(...args);

/** `canvas`: too large for this device. By name, because the class travels in the lazy chunk. */
type ImageFailure = FailureCode | 'canvas';

const imageFailure = (error: unknown): ImageFailure =>
  error instanceof Error && error.name === 'ImageError' ? 'canvas' : failureCode(error);

export interface Preview {
  url: string | null;
  busy: boolean;
  error: ImageFailure | null;
}

export function usePreview(sheet: Sheet, attempt: number): Preview {
  const [preview, setPreview] = useState<Preview>({ url: null, busy: true, error: null });

  useEffect(() => {
    if (!sheet.ready || sheet.plots.length === 0) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setPreview((p) => ({ ...p, busy: true, error: null }));
      render(sheet.plots, sheet.options(PREVIEW_SIDE), controller.signal).then(
        (blob) => {
          if (!controller.signal.aborted)
            setPreview({ url: URL.createObjectURL(blob), busy: false, error: null });
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          console.warn(error);
          setPreview({ url: null, busy: false, error: imageFailure(error) });
        },
      );
    }, SETTLE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [sheet, attempt]);

  const { url } = preview;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return preview;
}

export interface FullRender {
  progress: number | null;
  error: ImageFailure | null;
  run: (deliver: (blob: Blob) => void | Promise<void>) => Promise<void>;
}

export function useFullRender(sheet: Sheet): FullRender {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<ImageFailure | null>(null);
  const [controller] = useState(() => new AbortController());
  useEffect(() => () => controller.abort(), [controller]);

  return {
    progress,
    error,
    run: async (deliver) => {
      setProgress(0);
      setError(null);
      try {
        const blob = await render(sheet.plots, sheet.options(), controller.signal, setProgress);
        if (!controller.signal.aborted) await deliver(blob);
      } catch (e) {
        if (controller.signal.aborted) return;
        console.warn(e);
        setError(imageFailure(e));
      } finally {
        setProgress(null);
      }
    },
  };
}
