import { useId, useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { api, ApiError } from '../lib/api';

const ICON = { size: 20, strokeWidth: 1.75 } as const;
const MAX_BYTES = 8 * 1024 * 1024;
const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};

async function toDataUrl(file: File, mime: string): Promise<string> {
  const raw = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('read'));
    r.readAsDataURL(file);
  });
  return `data:${mime};base64,${raw.slice(raw.indexOf(',') + 1)}`;
}

/** Picks a logo file; the server returns it trimmed and scaled down. Saved with the form. */
export function LogoField({
  url,
  onChange,
}: {
  url: string | null;
  onChange: (url: string | null) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    // Some phones report no type for files from a cloud drive, so the extension counts too.
    const mime = Object.values(TYPES).includes(file.type)
      ? file.type
      : TYPES[file.name.split('.').pop()?.toLowerCase() ?? ''];
    if (!mime) return setError('Wybierz plik PNG, JPG, WebP albo SVG.');
    if (file.size > MAX_BYTES) return setError('Plik jest za duży (maksymalnie 8 MB).');
    setBusy(true);
    try {
      const r = await api<{ url: string }>('/logo', {
        method: 'POST',
        json: { file: await toDataUrl(file, mime) },
      });
      onChange(r.url);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 400
          ? 'Nie udało się odczytać tego pliku. Spróbuj zapisać logo jako PNG.'
          : 'Nie udało się wysłać pliku. Spróbuj ponownie.',
      );
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="field logo-field">
      <label htmlFor={id}>Logo</label>
      <div className="logo-field__row">
        <div className="logo-field__preview" aria-busy={busy}>
          {url ? (
            <img src={url} alt="Podgląd logo" />
          ) : (
            <span className="muted small">Brak logo</span>
          )}
        </div>
        <input
          ref={input}
          id={id}
          className="visually-hidden"
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <Upload {...ICON} aria-hidden />
          {url ? 'Zmień' : 'Wgraj logo'}
        </button>
        {url && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Usuń logo"
            title="Usuń logo"
            onClick={() => onChange(null)}
          >
            <Trash2 {...ICON} aria-hidden />
          </button>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
