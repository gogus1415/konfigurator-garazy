import { useMemo, type ReactNode } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { woodMap } from '@garage/garage-model';
import { formatNumber, type CatalogColor, type Range } from '@garage/shared';
import { useT } from '../lib/i18n';

export const ICON = { size: 20, strokeWidth: 1.75 } as const;

export function DimensionControl({
  id,
  label,
  value,
  range,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  range: Range;
  onChange: (v: number) => void;
}) {
  const { t, lang } = useT();
  const fill = ((value - range.min) / (range.max - range.min)) * 100;
  return (
    <div className="dim">
      <div className="dim__head">
        <label className="dim__label" htmlFor={id}>
          {label}
        </label>
        <output className="dim__value num" htmlFor={id} data-testid={`${id}-value`}>
          {formatNumber(lang, value)}
          <small>m</small>
        </output>
      </div>
      <div className="dim__row">
        <button
          type="button"
          className="icon-btn"
          aria-label={t('dim.decrease', { label })}
          disabled={value <= range.min}
          onClick={() => onChange(value - range.step)}
        >
          <Minus {...ICON} aria-hidden />
        </button>
        <input
          id={id}
          className="range"
          type="range"
          min={range.min}
          max={range.max}
          step={range.step}
          value={value}
          style={{ ['--fill' as string]: `${fill}%` }}
          aria-valuetext={`${formatNumber(lang, value)} m`}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <button
          type="button"
          className="icon-btn"
          aria-label={t('dim.increase', { label })}
          disabled={value >= range.max}
          onClick={() => onChange(value + range.step)}
        >
          <Plus {...ICON} aria-hidden />
        </button>
      </div>
      <div className="dim__range num" aria-hidden>
        <span>{formatNumber(lang, range.min)} m</span>
        <span>{formatNumber(lang, range.max)} m</span>
      </div>
    </div>
  );
}

const woodCache = new Map<string, string>();

/** Real wood texture (same as on the 3D model) as a small image for the swatch. */
function woodSwatch(color: CatalogColor): string {
  const key = `${color.hex}:${color.grainHex}`;
  const hit = woodCache.get(key);
  if (hit) return hit;
  const tex = woodMap(color.hex, color.grainHex ?? color.hex);
  const img = tex.image as { data: Uint8Array; width: number; height: number };
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d');
  if (!ctx) return color.hex;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  const url = c.toDataURL('image/png');
  woodCache.set(key, url);
  return url;
}

export function Swatches({
  colors,
  value,
  onChange,
  label,
  name,
  extra,
}: {
  colors: CatalogColor[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  name: string;
  extra?: ReactNode;
}) {
  const { loc } = useT();
  return (
    <div className="swatches" role="radiogroup" aria-label={label} data-testid={`swatches-${name}`}>
      {colors.map((c) => (
        <SwatchButton
          key={c.id}
          color={c}
          selected={c.id === value}
          onSelect={() => onChange(c.id)}
          name={loc(c.name)}
        />
      ))}
      {extra}
    </div>
  );
}

function SwatchButton({
  color,
  selected,
  onSelect,
  name,
}: {
  color: CatalogColor;
  selected: boolean;
  onSelect: () => void;
  name: string;
}) {
  const bg = useMemo(
    () =>
      color.finish === 'wood'
        ? { backgroundImage: `url(${woodSwatch(color)})` }
        : { backgroundColor: color.hex },
    [color],
  );
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      className="swatch"
      onClick={onSelect}
      title={color.code ? `${color.code} ${name}` : name}
    >
      <span className="swatch__chip" style={bg}>
        {selected && <Check {...ICON} aria-hidden />}
      </span>
      <span className="swatch__code">{color.code ?? name}</span>
      <span className="swatch__name">{color.code ? name : '\u00a0'}</span>
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Row of wrapping buttons: one choice (radio) or several (toggle). */
export function Choices<T extends string | number>({
  selected,
  options,
  onSelect,
  label,
  multiple = false,
  testId,
}: {
  selected: T[];
  options: { value: T; label: string; disabled?: boolean }[];
  onSelect: (v: T) => void;
  label: string;
  multiple?: boolean;
  testId?: string;
}) {
  return (
    <div
      className="choices"
      role={multiple ? 'group' : 'radiogroup'}
      aria-label={label}
      data-testid={testId}
    >
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            className="num"
            {...(multiple ? { 'aria-pressed': on } : { role: 'radio', 'aria-checked': on })}
            disabled={o.disabled}
            onClick={() => onSelect(o.value)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function OptionCard({
  selected,
  onSelect,
  title,
  meta,
  children,
  testId,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  meta?: string;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      className="option"
      onClick={onSelect}
      data-testid={testId}
    >
      {children}
      <span className="option__title">{title}</span>
      {meta && <span className="option__meta">{meta}</span>}
    </button>
  );
}
