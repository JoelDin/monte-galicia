import type { XY } from '../domain/types';
import { toLonLat } from '../lib/crs';

/** Google Maps expects latitude,longitude; `encodeURIComponent` turns the comma into %2C. */
function latLonParam(p: XY): string {
  const [lon, lat] = toLonLat(p);
  return encodeURIComponent(`${lat.toFixed(6)},${lon.toFixed(6)}`);
}

export function directionsUrl(p: XY): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${latLonParam(p)}&travelmode=driving`;
}

export function placeUrl(p: XY): string {
  return `https://www.google.com/maps/search/?api=1&query=${latLonParam(p)}`;
}

/** SVG markup, black on white in any colour theme so that every camera can read it. */
export async function qrSvg(text: string): Promise<string> {
  const { default: QRCode } = await import('qrcode');
  return QRCode.toString(text, {
    type: 'svg',
    margin: 2,
    width: 240,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });
}
