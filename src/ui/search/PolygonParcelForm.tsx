import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { addPlots } from '../../app/actions';
import { failureCode, useResource, type FailureCode } from '../../app/resources';
import type { Municipality } from '../../domain/types';
import { useI18n } from '../../i18n';
import { findByPolygonParcel, listMunicipalities, type FoundPlot } from '../../services/catastro';
import { Icon } from '../common/Icon';
import { Failure } from '../common/Status';
import { titleCase } from '../panel/titleCase';
import { MunicipalityCombobox } from './MunicipalityCombobox';

const PROVINCES = [
  ['15', 'A Coruña'],
  ['27', 'Lugo'],
  ['32', 'Ourense'],
  ['36', 'Pontevedra'],
] as const;
type ProvinceCode = (typeof PROVINCES)[number][0];

const XOVE = { province: '27', code: '025' };
const digits = (text: string) => text.replace(/\D/g, '');

export function PolygonParcelForm({ onDone }: { onDone?: () => void }) {
  const { t } = useI18n();
  const id = useId();
  const [province, setProvince] = useState<ProvinceCode>('27');
  /** Undefined until the user touches it; null when what they typed is not one municipality. */
  const [chosen, setChosen] = useState<Municipality | null | undefined>(undefined);
  const [polygon, setPolygon] = useState('');
  const [parcel, setParcel] = useState('');
  const [several, setSeveral] = useState<FoundPlot[]>([]);
  const [state, setState] = useState<'idle' | 'incomplete' | 'no-municipality' | 'searching' | FailureCode>(
    'idle',
  );

  const municipalities = useResource({
    key: `municipalities:${province}`,
    load: (signal) => listMunicipalities(province, signal),
  });
  const options = municipalities.value ?? [];
  const municipality =
    chosen === undefined
      ? (options.find((m) => m.provinceCode === XOVE.province && m.code === XOVE.code) ?? null)
      : chosen;

  // An answer for what the fields no longer say is of no use.
  const search = useRef<AbortController | null>(null);
  useEffect(() => () => search.current?.abort(), []);
  const reset = (next: 'idle' | 'no-municipality' = 'idle') => {
    search.current?.abort();
    setSeveral([]);
    setState(next);
  };

  const open = (ref14: string) => {
    addPlots([ref14]);
    setSeveral([]);
    onDone?.();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!municipality && options.length > 0) return setState('no-municipality');
    if (!municipality || !polygon || !parcel) return setState('incomplete');
    reset();
    setState('searching');
    const current = new AbortController();
    search.current = current;
    try {
      const found = await findByPolygonParcel(municipality, polygon, parcel, current.signal);
      if (current.signal.aborted) return;
      setState('idle');
      if (found.length === 1) open(found[0].ref14);
      else setSeveral(found);
    } catch (error) {
      if (!current.signal.aborted) setState(failureCode(error));
    }
  };

  return (
    <form className="polygon-form" onSubmit={submit} noValidate>
      <div>
        <label htmlFor={`${id}-province`}>{t('search.province')}</label>
        <select
          id={`${id}-province`}
          value={province}
          onChange={(e) => {
            setProvince(e.target.value as ProvinceCode);
            setChosen(undefined);
            reset();
          }}
        >
          {PROVINCES.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <MunicipalityCombobox
        key={province}
        options={options}
        value={municipality}
        onChange={(m) => {
          setChosen(m);
          reset(m ? 'idle' : 'no-municipality');
        }}
        disabled={municipalities.status !== 'ok'}
      />
      <div>
        <label htmlFor={`${id}-polygon`}>{t('search.polygon')}</label>
        <input
          id={`${id}-polygon`}
          inputMode="numeric"
          maxLength={3}
          autoComplete="off"
          value={polygon}
          onChange={(e) => {
            setPolygon(digits(e.target.value));
            reset();
          }}
        />
      </div>
      <div>
        <label htmlFor={`${id}-parcel`}>{t('search.parcel')}</label>
        <input
          id={`${id}-parcel`}
          inputMode="numeric"
          maxLength={5}
          autoComplete="off"
          value={parcel}
          onChange={(e) => {
            setParcel(digits(e.target.value));
            reset();
          }}
        />
      </div>
      <button type="submit" className="button primary" disabled={state === 'searching'}>
        <Icon name="search" size={20} />
        {state === 'searching' ? t('search.searching') : t('search.submit')}
      </button>
      <div className="form-feedback" aria-live="polite">
        {municipalities.status === 'error' && (
          <Failure code={municipalities.code} source="catastro-datos" onRetry={municipalities.retry} />
        )}
        {several.length > 0 && (
          <div className="several-plots">
            <p>{t('search.several', { n: several.length })}</p>
            <ul>
              {several.map(({ ref14, placeName }) => (
                <li key={ref14}>
                  <button type="button" className="link-button" onClick={() => open(ref14)}>
                    <code>{ref14}</code>
                    {placeName && <span>{titleCase(placeName)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {state === 'no-municipality' && <p className="field-error">{t('search.chooseMunicipality')}</p>}
        {state === 'incomplete' && <p className="field-error">{t('search.incomplete')}</p>}
        {state === 'not-found' && <p className="field-error">{t('search.polygonNotFound')}</p>}
        {!['idle', 'incomplete', 'no-municipality', 'searching', 'not-found'].includes(state) && (
          <Failure code={state as FailureCode} source="catastro-datos" />
        )}
      </div>
    </form>
  );
}
