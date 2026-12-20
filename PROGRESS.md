# Postęp prac

Ostatnia aktualizacja: 2026-12-20

## Stan kamieni milowych

| Kamień                  | Stan                                                 | Uwagi                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1 Szkielet             | gotowe                                               | pnpm monorepo, CI (format, lint, typecheck, unit, build, e2e), schematy zod, i18n PL/DE, tenant `demo`                                                                                                                                                                                                                                                                                                |
| M2 Model 3D             | gotowe                                               | dachy dwu-/jednospadowe (4 kierunki), 3 pokrycia ścian, 2 pokrycia dachu, 11 kolorów, 3 typy bram, drzwi, okna, wszystkie dodatki, konstrukcja stalowa; 31 testów geometrii                                                                                                                                                                                                                           |
| M3 UI konfiguratora     | gotowe (do dalszego szlifu)                          | 6 kroków, desktop + mobile, przeciąganie otworów na modelu, animacje wymiarów i kamery, wymiary, otwieranie bram, konfiguracja w URL, formularz, ekran podziękowania                                                                                                                                                                                                                                  |
| M4 Zobacz u siebie      | gotowe                                               | AR przez model-viewer (WebXR / Scene Viewer / Quick Look), eksport GLB i USDZ w przeglądarce, QR na desktopie; wstawianie garażu w zdjęcie działki (4 narożniki, homografia, cień kontaktowy), zdjęcie dołączane do zapytania. e2e: AR + zdjęcie.                                                                                                                                                     |
| M5 Zapytania + API      | gotowe (wdrożenie Pages czeka na włączenie)          | Fastify 5 + Drizzle + PostgreSQL 16: publiczny tenant, widełki, krótkie kody konfiguracji, zapytania z numeracją per tenant, zdjęcia bez EXIF, honeypot, limit 10/h/IP, e-mail SMTP (z załącznikami), interfejs SMS; migracje SQL + seed demo; workflow GitHub Pages dla wersji statycznej. 9 testów API na prawdziwej bazie.                                                                         |
| M6 Panel producenta     | gotowe                                               | Logowanie (argon2, sesje httpOnly SameSite=Strict, nagłówek anty-CSRF), reset hasła e-mailem, lista z filtrami statusu/dat i wyszukiwarką, szczegóły z interaktywnym 3D, zdjęciami, specyfikacją, wyceną, notatkami i historią; statusy, CSV (Excel, ochrona przed formułami), eksport/usunięcie danych klienta, retencja 24 mies.; tryb jasny/ciemny; 13 testów API panelu, w tym izolacja tenantów. |
| M7 Wycena + embed       | wycena w panelu gotowa (korekta, rabat, km), embed – |                                                                                                                                                                                                                                                                                                                                                                                                       |
| M8 Admin, DE, wdrożenie | tłumaczenia DE interfejsu gotowe                     |                                                                                                                                                                                                                                                                                                                                                                                                       |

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
- AR na Androidzie: działa przez WebXR w Chrome (urządzenia z ARCore). Tryb Scene Viewer wymaga publicznego adresu pliku GLB – do dodania endpoint tymczasowego GLB po wdrożeniu na VPS.

## Do zrobienia w kolejnych krokach

- Test e2e całego przepływu (konfigurator → API → panel) na CI z bazą.
- Panel tylko po polsku (producenci z PL); wersja DE panelu w M8, jeśli potrzebna.

## Czeka na Dawida

- **GitHub Pages dla demo**: repozytorium jest prywatne, a Pages dla prywatnych repo wymaga planu GitHub Pro/Team (albo upublicznienia repo). Gdy będzie dostępne: Settings → Pages → Source: „GitHub Actions”, potem Actions → „Demo (GitHub Pages)” → Run workflow. Adres: `https://gogus1415.github.io/konfigurator-garazy/`. Workflow jest gotowy i zatrzymuje się z czytelnym komunikatem, dopóki Pages nie jest włączone.
- Adres e-mail do powiadomień o zapytaniach demo i dane SMTP (w `.env` na serwerze, patrz `apps/api/.env.example`).
