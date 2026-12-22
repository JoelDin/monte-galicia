import { SOURCES } from '../../domain/sources';
import type { SourceId } from '../../domain/types';
import type { MonteScene } from '../../scene';
import { saveBlob } from '../export/saveBlob';

const STRIP = 34;

interface SceneImage {
  sources: SourceId[];
  /** "Alturas × 2,0": without it an exaggerated relief would pass for the real one. */
  heights: string;
  caption: string;
  file: string;
}

/** The 3D view as it is on screen, with a strip below that says what it is and credits the data. */
export async function saveSceneImage(
  scene: MonteScene,
  { sources, heights, caption, file }: SceneImage,
): Promise<void> {
  const image = await createImageBitmap(await scene.screenshot());
  const ratio = window.devicePixelRatio || 1;
  const strip = Math.round(STRIP * ratio);
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height + strip;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0);
  image.close();

  const credits = [...new Set(sources.map((s) => SOURCES[s].attribution))].join(', ');
  const pad = 12 * ratio;
  const middle = canvas.height - strip / 2;
  const room = canvas.width - 2 * pad;
  ctx.fillStyle = '#17362b';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${13 * ratio}px 'Archivo Variable', sans-serif`;
  const heightsWidth = ctx.measureText(heights).width;
  const captionWidth = ctx.measureText(`${heights}   ${caption}`).width;
  ctx.font = `400 ${11.5 * ratio}px 'Archivo Variable', sans-serif`;
  const creditsWidth = ctx.measureText(credits).width;
  // The exaggeration and the credits are compulsory; the caption is not.
  const left = captionWidth + creditsWidth + pad < room ? `${heights}   ${caption}` : heights;
  ctx.font = `600 ${13 * ratio}px 'Archivo Variable', sans-serif`;
  ctx.fillText(left, pad, middle);
  ctx.font = `400 ${11.5 * ratio}px 'Archivo Variable', sans-serif`;
  ctx.textAlign = 'end';
  ctx.fillText(credits, canvas.width - pad, middle, room - heightsWidth - pad);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('empty image');
  saveBlob(file, blob);
}
