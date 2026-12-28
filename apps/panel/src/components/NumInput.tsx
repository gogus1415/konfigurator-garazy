import { useState, type InputHTMLAttributes } from 'react';
import { parseNum } from '../lib/format';

const show = (v: number | null) => (v === null ? '' : String(v).replace('.', ','));

/** Number field that accepts a comma or a dot; invalid text goes back to the last value on blur. */
export function NumInput({
  value,
  min = 0,
  max = 100_000_000,
  commitOnBlur = false,
  onValue,
  ...rest
}: {
  value: number;
  min?: number;
  max?: number;
  /** Report the value only after leaving the field or pressing Enter. */
  commitOnBlur?: boolean;
  onValue: (v: number) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'min' | 'max' | 'onChange'>) {
  /** Text being typed; null = show the value from outside. */
  const [text, setText] = useState<string | null>(null);
  const accept = (s: string) => {
    const n = s.trim() === '' ? min : parseNum(s);
    if (n !== null && n >= min && n <= max && n !== value) onValue(n);
  };
  return (
    <input
      {...rest}
      className={`num ${rest.className ?? ''}`}
      inputMode="decimal"
      autoComplete="off"
      value={text ?? show(value)}
      onFocus={(e) => {
        setText(show(value));
        e.target.select();
      }}
      onChange={(e) => {
        setText(e.target.value);
        if (!commitOnBlur) accept(e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      onBlur={() => {
        if (commitOnBlur && text !== null) accept(text);
        setText(null);
      }}
    />
  );
}
