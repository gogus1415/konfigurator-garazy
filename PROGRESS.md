# Postęp prac

Ostatnia aktualizacja: 2026-12-20

## Stan kamieni milowych

| Kamień                  | Stan                                   | Uwagi                                                                                                                                                                                                                                             |
| ----------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1 Szkielet             | gotowe                                 | pnpm monorepo, CI (format, lint, typecheck, unit, build, e2e), schematy zod, i18n PL/DE, tenant `demo`                                                                                                                                            |
| M2 Model 3D             | gotowe                                 | dachy dwu-/jednospadowe (4 kierunki), 3 pokrycia ścian, 2 pokrycia dachu, 11 kolorów, 3 typy bram, drzwi, okna, wszystkie dodatki, konstrukcja stalowa; 31 testów geometrii                                                                       |
| M3 UI konfiguratora     | gotowe (do dalszego szlifu)            | 6 kroków, desktop + mobile, przeciąganie otworów na modelu, animacje wymiarów i kamery, wymiary, otwieranie bram, konfiguracja w URL, formularz, ekran podziękowania                                                                              |
| M4 Zobacz u siebie      | gotowe                                 | AR przez model-viewer (WebXR / Scene Viewer / Quick Look), eksport GLB i USDZ w przeglądarce, QR na desktopie; wstawianie garażu w zdjęcie działki (4 narożniki, homografia, cień kontaktowy), zdjęcie dołączane do zapytania. e2e: AR + zdjęcie. |
| M5 Zapytania + API      | –                                      |                                                                                                                                                                                                                                                   |
| M6 Panel producenta     | –                                      |                                                                                                                                                                                                                                                   |
| M7 Wycena + embed       | wycena gotowa (100% pokrycia), embed – |                                                                                                                                                                                                                                                   |
| M8 Admin, DE, wdrożenie | tłumaczenia DE interfejsu gotowe       |                                                                                                                                                                                                                                                   |

## Pomiary wydajności

| Data       | Pomiar                                                      | Wynik                 |
| ---------- | ----------------------------------------------------------- | --------------------- |
| 2026-12-20 | Bundle konfiguratora (JS, gzip)                             | 353 KB (cel < 600 KB) |
| 2026-12-20 | CSS gzip                                                    | 4,5 KB                |
| 2026-12-20 | Tekstury do pobrania                                        | 0 KB (proceduralne)   |
| 2026-12-20 | Fonty (IBM Plex Sans 400/500/600, latin + latin-ext, woff2) | ok. 120 KB            |

Pomiar FPS na średnim Androidzie i czasu pierwszego renderu na 4G – do wykonania na prawdziwym urządzeniu (patrz „Czeka na Dawida”). Scena używa `frameloop="demand"`: gdy nic się nie zmienia, GPU nie pracuje.

## Zrzuty ekranu

`docs/screenshots/` – generowane przez `SCREENSHOTS=1 pnpm e2e` (desktop 1440×900, mobile 390×844).

## Znane problemy / do dopracowania

- Animacja bramy segmentowej jest uproszczona (skalowanie kurtyny), wygląda poprawnie z zewnątrz.

## Czeka na Dawida

- (na razie nic)
