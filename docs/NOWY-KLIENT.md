# Nowy producent w 15 minut

Wszystko w panelu admina: `https://<domena>/panel/` → **Producenci** (konto admina tworzy `cli.js create-admin`, patrz `WDROZENIE.md`).

## 1. Utwórz producenta (1 min)

Producenci → **Nowy producent**: nazwa firmy i adres (slug, np. `blachy-nowak`). Producent startuje z katalogiem, cennikiem i wyglądem demo.

## 2. Ustawienia i wygląd (5 min)

Zakładka **Ustawienia i wygląd**:

- **Prefiks numerów** – np. `BN` → zapytania `BN-2027-0001`.
- **E-maile do powiadomień** – gdzie trafiają nowe zapytania.
- **Domeny** – strony, na których producent osadzi konfigurator (`https://www.blachy-nowak.pl`). Inne domeny nie wyświetlą ramki.
- **Wygląd** – nazwa marki, kolor akcentu (przyciski, aktywne elementy), tła, krój pisma, logo (przycisk „Wgraj logo”: PNG, JPG, WebP lub SVG do 8 MB). Jeśli biały tekst na akcencie ma za mały kontrast, konfigurator sam przyciemni kolor przycisków (WCAG AA).
- **Przechowywanie zapytań** – domyślnie 24 miesiące, potem zapytania i zdjęcia są usuwane automatycznie.

## 3. Katalog (5 min)

Zakładka **Katalog** – JSON sprawdzany przed zapisem (błędy z dokładną ścieżką, np. `colors.3.hex`). Najczęstsze zmiany:

- `dimensions` – zakresy szerokości/długości/wysokości i krok.
- `colors` – kolory (`id`, `name.pl`, `name.de`, `code` RAL, `hex`, `finish`: `solid` / `galvanized` / `wood` + `grainHex` dla drewna).
- `openings` – modele bram/drzwi/okien z dostępnymi rozmiarami.
- `addons` – dodatki; `rules` – reguły (np. minimalna wysokość ściany dla bramy segmentowej).
- `presets` – gotowe modele w kroku „Model” (`id`, `product`: `garage` / `carport` / `kennel` / `shelter`, `name`, `description`, pełna `config`). Każdy model musi przechodzić walidację katalogu – inaczej zapis jest odrzucany z nazwą modelu.
- `roof.types` – `gable`, `mono`, `flat` (dach płaski z attyką, `flatPitchDeg`, `parapet`).
- `annex.width` – zakres szerokości wiaty bocznej przy garażu (bez tego pola opcja jest ukryta).
- `texts` – zgoda RODO, informacja o pozwoleniu, podziękowanie (PL/DE).
- `priceRange.enabled` – czy klient widzi orientacyjne widełki ceny.

Usunięcie opcji używanej w domyślnej konfiguracji zostanie zablokowane z wyjaśnieniem – najpierw zmień domyślną konfigurację w ustawieniach.

## 4. Cennik (2 min)

Zakładka **Cennik**: ceny za m² ścian i dachu wg blachy, dopłaty za wykończenie, konstrukcja za m², bramy/drzwi/okna za sztukę (`openings` wg `id` modelu), lamele za m² (`slatsPerM2`), słup wolnostojący (`postEach`), konstrukcja wiaty bocznej za m² (`annexFramePerM2`), attyka za mb (`parapetPerMetre`), dodatki, narzut, transport (`basePostalCode` siedziby, km gratis, zł/km, w dwie strony), zaokrąglenie. Cennik nigdy nie trafia do przeglądarki klienta.

## 5. Konto producenta (1 min)

Zakładka **Konta** → e-mail, imię, hasło startowe (dowolne). Przekaż hasło osobnym kanałem; producent może ustawić własne przez „Nie pamiętam hasła”.

### Konto demo do pokazywania

Ten sam formularz u producenta `demo`, z zaznaczonym **Konto demo**. Adres nie musi istnieć (np. `demo@zlozgaraz.pl`), ten sam login możesz dać wielu osobom:

- każde logowanie zaczyna od świeżego zestawu przykładowych klientów, zapytań, ofert i zamówień z prawie dwóch lat; zmiany widzi tylko ta osoba i znikają po wylogowaniu lub po 24 godzinach,
- zapytanie wysłane z konfiguratora w tej samej przeglądarce samo pojawia się na liście, a wysłane z innego urządzenia – po podaniu numeru i e-maila,
- prawdziwych zapytań konto demo nie widzi, a hasło zmienia tylko administrator (ponowne dodanie tego samego adresu z nowym hasłem).

Z serwera to samo robi `cli.js create-demo demo <e-mail>` (hasło w `NEW_PASSWORD`).

Po zalogowaniu producent uzupełnia zakładkę **Firma** (logo, NIP, konto, warunki), z której powstają oferty PDF: `OFERTY.md`.

## 6. Osadzenie na stronie producenta (1 min)

```html
<div id="garage-configurator"></div>
<script src="https://<domena>/embed.js" data-tenant="blachy-nowak" async></script>
```

Szczegóły i zdarzenia dla analityki: `OSADZANIE.md`.

## Sprawdzenie

1. Otwórz `https://<domena>/?tenant=blachy-nowak` – kolory, logo, opcje.
2. Wyślij testowe zapytanie – przyjdzie e-mail, zapytanie widać w panelu producenta.
3. Usuń testowe zapytanie w panelu (Dane klienta → Usuń zapytanie).
