import { describe, expect, it } from 'vitest';
import { collectReports } from '../../src/export/collect';
import { RASTERS, type RasterId } from '../../src/export/imageRaster';
import { importList } from '../../src/import';
import { multiPolygonArea } from '../../src/lib/geometry';

describe('reports from the official services', () => {
  it('collects two plots and sets apart the one that does not exist', async () => {
    const items = ['27025A00400386', '27025A99900999', '27025A00100155'].map((ref14) => ({ ref14 }));
    const { reports, failed } = await collectReports(items);
    expect(failed.map((f) => f.ref14)).toEqual(['27025A99900999']);
    expect(reports.map((r) => r.ref14)).toEqual(['27025A00400386', '27025A00100155']);
    for (const report of reports) {
      const area = multiPolygonArea(report.parcel.geometry);
      expect(report.metrics.area).toBeCloseTo(area, 6);
      expect(Math.abs(area - report.parcel.officialArea!)).toBeLessThan(1);
      expect(report.attributes.value?.municipality).toBe('XOVE');
      expect(report.ferrado?.squareMetres).toBe(725);
    }
  });
});

describe('maps of the image', () => {
  it.each(Object.keys(RASTERS) as RasterId[])(
    '%s answers with an image of the size requested',
    async (id) => {
      const { url, type } = RASTERS[id];
      const headers = { Origin: 'https://example.org' };
      const response = await fetch(url('618400,4842500,618600,4842650', 400, 300, 0.5), { headers });
      expect(response.headers.get('content-type')).toContain(type);
      expect(response.headers.get('access-control-allow-origin')).toMatch(/^(?:\*|https:\/\/example\.org)$/);
      expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(2000);
    },
  );
});

describe('imported lists', () => {
  it('finds a plot by municipality, polygon and parcel', async () => {
    const csv = 'Concello;Polígono;Parcela\nXove;41;6\nXove;999;999\n';
    const { plots, rejected } = await importList(new File([csv], 'a.csv'));
    expect(plots.map((p) => p.ref14)).toEqual(['27025A04100006']);
    expect(rejected).toEqual([{ row: 3, text: 'Xove 999/999', code: 'not-found' }]);
  });
});
