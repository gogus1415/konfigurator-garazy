# Osadzanie konfiguratora na stronie producenta

```html
<div id="garage-configurator"></div>
<script src="https://<domena-platformy>/embed.js" data-tenant="<slug>" async></script>
```

Opcjonalne atrybuty skryptu:

| Atrybut       | Opis                                                       |
| ------------- | ---------------------------------------------------------- |
| `data-tenant` | slug producenta (wymagany)                                 |
| `data-lang`   | `pl` lub `de` – wymusza język (domyślnie język z katalogu) |
| `data-target` | selektor kontenera (domyślnie `#garage-configurator`)      |
| `data-height` | stała wysokość w px (domyślnie dopasowana do szerokości)   |

## Zachowanie

- Desktop: ramka o wysokości ok. 60% szerokości (560–900 px, nie więcej niż wysokość okna).
- Telefon (< 720 px): podgląd w treści strony + pasek „Otwórz na pełnym ekranie”; w trybie pełnoekranowym pasek „Zamknij konfigurator” (lub klawisz Esc).
- AR na telefonie otwiera konfigurator w nowej karcie (Quick Look i Scene Viewer nie startują z ramki innej domeny).
- Linki udostępnione przez klienta (`?k=` / `?c=`) działają także na stronie producenta – skrypt przekazuje je do ramki.

## Domeny

Konfigurator można osadzić tylko na domenach z listy tenanta (`tenants.allowed_origins`, panel admina). Serwer wysyła nagłówek `Content-Security-Policy: frame-ancestors 'self' <domeny>`. Format domeny: `https://www.przyklad.pl` (bez ścieżki i ukośnika na końcu).

## Zdarzenia dla analityki

| Zdarzenie             | Kiedy                      | `detail`                                                   |
| --------------------- | -------------------------- | ---------------------------------------------------------- |
| `garage:ready`        | konfigurator się załadował | `{ tenant }`                                               |
| `garage:call_clicked` | klient kliknął „Zadzwoń”   | `{ tenant }`                                               |
| `garage:inquiry_sent` | klient wysłał zapytanie    | `{ tenant, number, width, length }` (bez danych osobowych) |

Zdarzenia są wysyłane jako `CustomEvent` na `window` i na kontenerze, a jeśli strona ma `window.dataLayer` (Google Tag Manager), także jako `{ event: 'garage_inquiry_sent', ... }`.

```js
window.addEventListener('garage:inquiry_sent', (e) => {
  console.log('Nowe zapytanie', e.detail.number);
});
```
