import { accessRequest } from '../../app/requests';
import { useResource } from '../../app/resources';
import { useStore, type LoadedPlot } from '../../app/store';
import type { AccessPoint } from '../../domain/types';

/** Access of one plot and the option (nearest or nearest paved) the user prefers. */
export function useAccess(plot: LoadedPlot | null) {
  const resource = useResource(plot ? accessRequest(plot.ref14, plot.parcel.geometry) : null);
  const paved = useStore((s) => s.accessPaved);
  const result = resource.value?.value ?? null;
  const chosen: AccessPoint | null = (paved ? result?.nearestPaved : null) ?? result?.nearest ?? null;
  return { resource, result, chosen, paved: paved && !!result?.nearestPaved };
}
