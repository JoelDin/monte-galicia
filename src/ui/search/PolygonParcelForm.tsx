import { useId, useState, type FormEvent } from 'react';
import { addPlots } from '../../app/actions';
import { failureCode, useResource, type FailureCode } from '../../app/resources';
import type { Municipality } from '../../domain/types';
import { useI18n } from '../../i18n';
import { findByPolygonParcel, listMunicipalities } from '../../services/catastro';
import { Icon } from '../common/Icon';
import { Failure } from '../common/Status';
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
  const [chosen, setChosen] = useState<Municipality | null>(null);
  const [polygon, setPolygon] = useState('');
  const [parcel, setParcel] = useState('');
  const [state, setState] = useState<'idle' | 'incomplete' | 'searching' | FailureCode>('idle');

  const municipalities = useResource({
    key: `municipalities:${province}`,
    load: (signal) => listMunicipalities(province, signal),
  });
  const options = municipalities.value ?? [];
  const municipality =
    chosen ?? options.find((m) => m.provinceCode === XOVE.province && m.code === XOVE.code) ?? null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!municipality || !polygon || !parcel) return setState('incomplete');
    setState('searching');
    try {
      addPlots([await findByPolygonParcel(municipality, polygon, parcel)]);
      setState('idle');
      onDone?.();
    } catch (error) {
      setState(failureCode(error));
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
            setChosen(null);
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
        onChange={setChosen}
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
          onChange={(e) => setPolygon(digits(e.target.value))}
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
          onChange={(e) => setParcel(digits(e.target.value))}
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
        {state === 'incomplete' && <p className="field-error">{t('search.incomplete')}</p>}
        {state === 'not-found' && <p className="field-error">{t('search.polygonNotFound')}</p>}
        {!['idle', 'incomplete', 'searching', 'not-found'].includes(state) && (
          <Failure code={state as FailureCode} source="catastro-datos" />
        )}
      </div>
    </form>
  );
}
