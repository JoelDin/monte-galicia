import { attributesRequest } from '../../app/requests';
import { useResourceList } from '../../app/resources';
import type { LoadedPlot } from '../../app/store';
import type { FerradoValue } from '../../domain/types';
import { ferradoFor } from '../../services/ferrado';

export interface Ferrados {
  /** Total in ferrados; null if the value of some municipality is unknown. */
  total: number | null;
  values: FerradoValue[];
  loading: boolean;
}

/** The ferrado changes from one municipality to the next, so each plot is converted with its own. */
export function useFerrados(plots: LoadedPlot[]): Ferrados {
  const attributes = useResourceList(plots.map((p) => attributesRequest(p.ref14)));
  let total: number | null = 0;
  const values = new Map<string, FerradoValue>();
  attributes.forEach((resource, i) => {
    const ferrado = ferradoFor(resource.value?.value?.municipality ?? null);
    if (ferrado) values.set(ferrado.municipality, ferrado);
    total = ferrado && total !== null ? total + plots[i].metrics.area / ferrado.squareMetres : null;
  });
  return {
    total,
    values: [...values.values()],
    loading: attributes.some((r) => r.status === 'loading' || r.status === 'idle'),
  };
}
