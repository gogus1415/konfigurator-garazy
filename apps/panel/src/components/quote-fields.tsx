import type { QuoteSection, QuoteSections } from '@garage/shared';

const SECTIONS: [QuoteSection, string, string][] = [
  ['cover', 'Zdjęcie 3D na pierwszej stronie', 'Małe zdjęcie obok danych klienta.'],
  ['visual', 'Strona z wizualizacją 3D', 'Duże zdjęcia od przodu i od tyłu.'],
  ['drawing', 'Strona z rysunkiem i wymiarami', 'Cztery widoki, rzut z góry i kolory.'],
  ['spec', 'Pełna specyfikacja', 'Blachy, kolory, bramy, drzwi, dodatki.'],
  ['sitePhoto', 'Zdjęcie z działki klienta', 'Garaż wstawiony w zdjęcie od klienta.'],
  ['signature', 'Potwierdzenie z podpisem', 'Miejsce na podpis klienta i sprzedawcy.'],
];

/** Optional parts of the document. `unavailable` explains why a part cannot be switched on. */
export function SectionToggles({
  value,
  onChange,
  unavailable = {},
}: {
  value: QuoteSections;
  onChange: (v: QuoteSections) => void;
  unavailable?: Partial<Record<QuoteSection, string>>;
}) {
  return (
    <div className="toggles">
      {SECTIONS.map(([id, label, hint]) => {
        const reason = unavailable[id];
        return (
          <label key={id} className="toggle">
            <input
              type="checkbox"
              checked={value[id] && !reason}
              disabled={!!reason}
              onChange={(e) => onChange({ ...value, [id]: e.target.checked })}
            />
            <span>
              {label}
              <span className="muted small">{reason ?? hint}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

const RATES = [23, 8, 5, 0, 19];

export function VatFields({
  rate,
  incl,
  onChange,
}: {
  rate: number | null;
  incl: boolean;
  onChange: (v: { vatRate: number | null; pricesInclVat: boolean }) => void;
}) {
  const rates = rate === null || RATES.includes(rate) ? RATES : [rate, ...RATES];
  return (
    <>
      <div className="field">
        <label htmlFor="q-vat">Stawka VAT</label>
        <select
          id="q-vat"
          value={rate ?? 'none'}
          onChange={(e) =>
            onChange({
              vatRate: e.target.value === 'none' ? null : Number(e.target.value),
              pricesInclVat: incl,
            })
          }
        >
          {rates.map((r) => (
            <option key={r} value={r}>
              {r}%{r === 19 ? ' (Niemcy)' : ''}
            </option>
          ))}
          <option value="none">Bez VAT (zwolniony)</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="q-incl">Ceny w pozycjach</label>
        <select
          id="q-incl"
          value={incl ? 'gross' : 'net'}
          disabled={rate === null}
          onChange={(e) => onChange({ vatRate: rate, pricesInclVat: e.target.value === 'gross' })}
        >
          <option value="gross">brutto</option>
          <option value="net">netto</option>
        </select>
      </div>
    </>
  );
}
