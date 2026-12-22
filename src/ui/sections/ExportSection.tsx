import { downloadText, toGeoJson, toGpx, toKml, type ExportData } from '../../access';
import { nameOf, useList } from '../../app/list';
import type { Scope } from '../../app/store';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { ExcelStatus } from '../export/ExcelStatus';
import { exportExcel, useExcelJob } from '../export/excelJob';
import { openImageDialog } from '../export/imageStore';
import { useAccess } from './useAccess';

const FILES = [
  { ext: 'gpx', mime: 'application/gpx+xml', write: toGpx },
  { ext: 'kml', mime: 'application/vnd.google-earth.kml+xml', write: toKml },
  { ext: 'geojson', mime: 'application/geo+json', write: toGeoJson },
] as const;

export function ExportSection({ scope }: { scope: Scope }) {
  const { t } = useI18n();
  const single = scope.plots.length === 1 ? scope.plots[0] : null;
  const { chosen } = useAccess(single);

  const notes = useList((s) => s.notes);
  const exporting = useExcelJob((s) => s.job.status === 'running');

  const save = (file: (typeof FILES)[number]) => {
    const data: ExportData = {
      plots: scope.plots.map((p) => ({
        ref14: p.ref14,
        geometry: p.parcel.geometry,
        name: nameOf(notes, p.ref14) ?? p.ref14,
      })),
      access: chosen,
      central: single?.metrics.centralPoint ?? null,
      generatedAt: new Date().toISOString(),
      notes: t('export.notes'),
      labels: { access: t('coords.access'), central: t('coords.central') },
    };
    const name = single ? single.ref14 : `monte-${scope.plots.length}-parcelas`;
    downloadText(`${name}.${file.ext}`, file.mime, file.write(data));
  };

  const refs = scope.plots.map((p) => p.ref14);
  return (
    <>
      <ul className="export-list">
        <li>
          <button
            type="button"
            className="button"
            disabled={exporting}
            onClick={() => void exportExcel(refs)}
          >
            <Icon name="table" size={18} />
            Excel
          </button>
          <span>{t('excel.short')}</span>
        </li>
        <li>
          <button type="button" className="button" onClick={() => openImageDialog(refs)}>
            <Icon name="image" size={18} />
            {t('export.image')}
          </button>
          <span>{t('image.short')}</span>
        </li>
        {FILES.map((file) => (
          <li key={file.ext}>
            <button type="button" className="button" onClick={() => save(file)}>
              <Icon name="download" size={18} />
              {file.ext === 'geojson' ? 'GeoJSON' : file.ext.toUpperCase()}
            </button>
            <span>{t(`export.${file.ext}`)}</span>
          </li>
        ))}
      </ul>
      <ExcelStatus />
    </>
  );
}
