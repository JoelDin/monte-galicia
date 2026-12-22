import { create } from 'zustand';
import { useList } from '../../app/list';
import { failureCode, type FailureCode } from '../../app/resources';
import { useStore } from '../../app/store';
import type { SourceId, Sourced } from '../../domain/types';
import type { FailedReport, PlotReport } from '../../export/collect';
import { translate, type Translate } from '../../i18n';
import { formatters } from '../../i18n/format';
import { isoDay, saveBlob } from './saveBlob';
import { xlsxLabels } from './xlsxLabels';

export interface FailedPlot {
  ref14: string;
  code: FailureCode;
}

export type ExcelJob =
  | { status: 'idle' | 'cancelled' | 'broken' }
  | { status: 'running'; done: number; total: number }
  | {
      status: 'done';
      /** Null when no plot could be read and there is no file. */
      file: string | null;
      count: number;
      failed: FailedPlot[];
      /** Data left blank because their service failed. */
      partial: { ref14: string; sources: SourceId[] }[];
      /** Columns of the user's own that go in the file. */
      own: string[];
    };

export const useExcelJob = create<{ job: ExcelJob }>()(() => ({ job: { status: 'idle' } }));

const setJob = (job: ExcelJob) => useExcelJob.setState({ job });

let controller: AbortController | null = null;

function failedSources(report: PlotReport): SourceId[] {
  const values = Object.values(report) as unknown[];
  const failed = values.filter(
    (v): v is Sourced<unknown> =>
      typeof v === 'object' && v !== null && 'status' in v && v.status === 'error',
  );
  return [...new Set(failed.map((s) => s.source))];
}

const failureText = (t: Translate, { code }: FailedPlot) =>
  code === 'not-found' ? t('plots.notFound') : t(`error.${code}`);

async function run(refs: string[], signal: AbortSignal): Promise<ExcelJob> {
  // Only needed here, and the writer is not small.
  const [{ collectReports }, { buildWorkbook }] = await Promise.all([
    import('../../export/collect'),
    import('../../export/xlsx'),
  ]);
  const { notes } = useList.getState();
  const { cloud, terrainFile, lang } = useStore.getState();
  const items = refs.map((ref14) => ({
    ref14,
    userName: notes[ref14]?.name ?? null,
    notes: notes[ref14]?.notes ?? null,
    extra: notes[ref14]?.extra,
    cloud: cloud?.scope === ref14 ? cloud.data : null,
    terrainFile: terrainFile?.scope === ref14 ? terrainFile.data : null,
  }));
  const { reports, failed } = await collectReports(items, {
    signal,
    onProgress: (done, total) => signal.aborted || setJob({ status: 'running', done, total }),
  });
  const failures = failed.map((f: FailedReport) => ({ ref14: f.ref14, code: failureCode(f.error) }));
  const partial = reports
    .map((r) => ({ ref14: r.ref14, sources: failedSources(r) }))
    .filter((p) => p.sources.length > 0);
  if (reports.length === 0)
    return { status: 'done', file: null, count: 0, failed: failures, partial, own: [] };

  const t: Translate = (key, params) => translate(lang, key, params);
  const now = new Date();
  const blob = await buildWorkbook(reports, xlsxLabels(t, formatters(lang)), {
    generatedAt: now,
    failed: failures.map((f) => ({ ref14: f.ref14, reason: failureText(t, f) })),
  });
  signal.throwIfAborted();
  const file = `montes-${isoDay(now)}.xlsx`;
  saveBlob(file, blob);
  const own = [...new Set(reports.flatMap((r) => Object.keys(r.extra)))];
  return { status: 'done', file, count: reports.length, failed: failures, partial, own };
}

export async function exportExcel(refs: string[]): Promise<void> {
  controller?.abort();
  const own = new AbortController();
  controller = own;
  setJob({ status: 'running', done: 0, total: refs.length });
  try {
    const result = await run(refs, own.signal);
    if (!own.signal.aborted) setJob(result);
  } catch (error) {
    if (own.signal.aborted) return;
    console.warn(error);
    setJob({ status: 'broken' });
  }
}

export function cancelExcel(): void {
  controller?.abort();
  setJob({ status: 'cancelled' });
}

export const closeExcelReport = () => setJob({ status: 'idle' });
