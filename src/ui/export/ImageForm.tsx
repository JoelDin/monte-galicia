import { useId, type ReactNode } from 'react';
import { nameOf, useList } from '../../app/list';
import { isLoaded, useStore } from '../../app/store';
import { useI18n } from '../../i18n';
import { Segmented } from '../common/Segmented';
import { areFarApart, isPaper, setChoice, SIZES, useImageDialog, type SizeId } from './imageStore';

const SIZE_IDS = Object.keys(SIZES) as SizeId[];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="image-field">
      <h3>{label}</h3>
      {children}
    </div>
  );
}

function PlotChoice() {
  const { t, f } = useI18n();
  const refs = useImageDialog((s) => s.refs);
  const plots = useStore((s) => s.plots);
  const notes = useList((s) => s.notes);
  const toggle = (ref14: string) =>
    useImageDialog.setState({
      refs: refs.includes(ref14) ? refs.filter((r) => r !== ref14) : [...refs, ref14],
    });
  return (
    <fieldset className="image-field">
      <legend>{t('image.plots')}</legend>
      <div className="image-plots">
        {plots.filter(isLoaded).map((p) => (
          <label key={p.ref14} className="check-row">
            <input type="checkbox" checked={refs.includes(p.ref14)} onChange={() => toggle(p.ref14)} />
            <span className="image-plot-name">{nameOf(notes, p.ref14) ?? <code>{p.ref14}</code>}</span>
            <span>{f.ha(p.metrics.area)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ImageForm({ suggested }: { suggested: string }) {
  const { t } = useI18n();
  const id = useId();
  const { choice, refs } = useImageDialog();
  const severalOnList = useStore((s) => s.plots.filter(isLoaded).length > 1);
  const spread = choice.layout === 'together' && areFarApart(refs);

  return (
    <div className="image-form">
      {severalOnList && <PlotChoice />}
      {refs.length > 1 && (
        <Field label={t('image.layout')}>
          <Segmented
            legend={t('image.layout')}
            value={choice.layout}
            onChange={(layout) => setChoice({ layout })}
            options={[
              { value: 'together', label: t('image.layout.together') },
              { value: 'grid', label: t('image.layout.grid') },
            ]}
          />
          {spread && <p className="hint">{t('image.farApart')}</p>}
        </Field>
      )}
      <Field label={t('image.background')}>
        <Segmented
          legend={t('image.background')}
          className="is-wrapping"
          value={choice.background}
          onChange={(background) => setChoice({ background })}
          options={(['ortho', 'topo', 'hillshade', 'plain'] as const).map((value) => ({
            value,
            label: t(`image.background.${value}`),
          }))}
        />
        <label className="check-row">
          <input
            type="checkbox"
            checked={choice.cadastre}
            onChange={(e) => setChoice({ cadastre: e.target.checked })}
          />
          {t('image.cadastre')}
        </label>
      </Field>
      <Field label={t('image.labels')}>
        <Segmented
          legend={t('image.labels')}
          value={choice.labels}
          onChange={(labels) => setChoice({ labels })}
          options={(['name', 'ref', 'none'] as const).map((value) => ({
            value,
            label: t(`image.labels.${value}`),
          }))}
        />
        <label className="check-row">
          <input
            type="checkbox"
            checked={choice.table}
            onChange={(e) => setChoice({ table: e.target.checked })}
          />
          {t('image.table')}
        </label>
      </Field>
      <div className="image-field">
        <label htmlFor={`${id}-title`}>{t('image.heading')}</label>
        <input
          id={`${id}-title`}
          type="text"
          value={choice.title ?? suggested}
          maxLength={80}
          onChange={(e) => setChoice({ title: e.target.value })}
        />
      </div>
      <div className="image-field">
        <label htmlFor={`${id}-size`}>{t('image.size')}</label>
        <select
          id={`${id}-size`}
          value={choice.size}
          onChange={(e) => setChoice({ size: SIZE_IDS.find((s) => s === e.target.value) ?? 'square' })}
        >
          {SIZE_IDS.map((size) => (
            <option key={size} value={size}>
              {t(`image.size.${size}`)}
            </option>
          ))}
        </select>
        {isPaper(choice.size) && (
          <Segmented
            legend={t('image.orientation')}
            value={choice.sideways ? 'landscape' : 'portrait'}
            onChange={(v) => setChoice({ sideways: v === 'landscape' })}
            options={(['portrait', 'landscape'] as const).map((value) => ({
              value,
              label: t(`image.orientation.${value}`),
            }))}
          />
        )}
      </div>
      <Field label={t('image.format')}>
        <Segmented
          legend={t('image.format')}
          value={choice.format}
          onChange={(format) => setChoice({ format })}
          options={[
            { value: 'png', label: 'PNG' },
            { value: 'jpeg', label: 'JPEG' },
          ]}
        />
      </Field>
    </div>
  );
}
