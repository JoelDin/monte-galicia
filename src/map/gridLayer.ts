import Layer from 'ol/layer/Layer';
import { LINE_SPACING, gridInterval, gridLines } from './frame';

/** Small crosses where the grid lines of the sheet border meet, as on the printed topographic map. */
export function createGridLayer(): Layer {
  const canvas = document.createElement('canvas');
  // Wrapped: OpenLayers would draw the next layers into a bare canvas.
  const container = document.createElement('div');
  container.className = 'grid-crosses';
  container.append(canvas);
  return new Layer({
    zIndex: 35,
    render: ({ size, extent, pixelRatio }) => {
      if (!extent) return container;
      const [width, height] = size;
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      const ctx = canvas.getContext('2d');
      if (!ctx) return container;
      ctx.scale(pixelRatio, pixelRatio);
      const [minX, minY, maxX, maxY] = extent;
      const resolution = (maxX - minX) / width;
      const step = gridInterval(resolution, LINE_SPACING);
      const xs = gridLines(minX, maxX, step).map((x) => (x - minX) / resolution);
      const ys = gridLines(minY, maxY, step).map((y) => (maxY - y) / resolution);
      drawCrosses(ctx, xs, ys, 'rgba(23, 54, 43, 0.55)', 3, 6);
      drawCrosses(ctx, xs, ys, 'rgba(255, 255, 255, 0.95)', 1, 5);
      return container;
    },
  });
}

function drawCrosses(
  ctx: CanvasRenderingContext2D,
  xs: number[],
  ys: number[],
  color: string,
  width: number,
  arm: number,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const x of xs) {
    for (const y of ys) {
      ctx.moveTo(x - arm, y);
      ctx.lineTo(x + arm, y);
      ctx.moveTo(x, y - arm);
      ctx.lineTo(x, y + arm);
    }
  }
  ctx.stroke();
}
