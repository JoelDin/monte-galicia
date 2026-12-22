import type { Page } from '@playwright/test';

export interface PixelStats {
  width: number;
  height: number;
  /** Different colours, with 16 levels per channel. */
  colours: number;
  /** Fraction of the image taken by the most frequent of them: 1 is a blank image. */
  dominant: number;
}

/** Decodes an image with the browser of the test. */
export function pixelStats(page: Page, image: Buffer, type = 'image/png'): Promise<PixelStats> {
  return page.evaluate(
    async ([base64, mime]) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }));
      const { width, height } = bitmap;
      const context = new OffscreenCanvas(width, height).getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, width, height);
      const counts = new Map<number, number>();
      for (let i = 0; i < data.length; i += 4) {
        const colour = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
        counts.set(colour, (counts.get(colour) ?? 0) + 1);
      }
      return {
        width,
        height,
        colours: counts.size,
        dominant: Math.max(...counts.values()) / (width * height),
      };
    },
    [image.toString('base64'), type],
  );
}
