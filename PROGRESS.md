# Postęp prac

Ostatnia aktualizacja: 2026-12-30

## Stan kamieni milowych

| Kamień                  | Stan                          | Uwagi                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1 Szkielet             | gotowe                        | pnpm monorepo, CI (format, lint, typecheck, unit, build, e2e), schematy zod, i18n PL/DE, tenant `demo`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| M2 Model 3D             | gotowe                        | dachy dwu-/jednospadowe (4 kierunki), 3 pokrycia ścian, 2 pokrycia dachu, 11 kolorów, 3 typy bram, drzwi, okna, wszystkie dodatki, konstrukcja stalowa; 31 testów geometrii                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| M3 UI konfiguratora     | gotowe (do dalszego szlifu)   | 6 kroków, desktop + mobile, przeciąganie otworów na modelu, animacje wymiarów i kamery, wymiary, otwieranie bram, konfiguracja w URL, formularz, ekran podziękowania                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| M4 Zobacz u siebie      | gotowe                        | AR przez model-viewer (WebXR / Scene Viewer / Quick Look), eksport GLB i USDZ w przeglądarce, QR na desktopie; wstawianie garażu w zdjęcie działki (przeciąganie, obrót, wielkość, korekta horyzontu, cień kontaktowy), zdjęcie dołączane do zapytania. e2e: AR + zdjęcie.                                                                                                                                                                                                                                                                                                                                            |
| M5 Zapytania + API      | gotowe (demo na Pages działa) | Fastify 5 + Drizzle + PostgreSQL 16: publiczny tenant, widełki, krótkie kody konfiguracji, zapytania z numeracją per tenant, zdjęcia bez EXIF, honeypot, limit 10/h/IP, e-mail SMTP (z załącznikami), interfejs SMS; migracje SQL + seed demo; workflow GitHub Pages dla wersji statycznej. 9 testów API na prawdziwej bazie.                                                                                                                                                                                                                                                                                         |
| M6 Panel producenta     | gotowe                        | Logowanie (argon2, sesje httpOnly SameSite=Strict, nagłówek anty-CSRF), reset hasła e-mailem, lista z filtrami statusu/dat i wyszukiwarką, szczegóły z interaktywnym 3D, zdjęciami, specyfikacją, wyceną, notatkami i historią; statusy, CSV (Excel, ochrona przed formułami), eksport/usunięcie danych klienta, retencja 24 mies.; tryb jasny/ciemny; 13 testów API panelu, w tym izolacja tenantów.                                                                                                                                                                                                                 |
| M7 Wycena + embed       | gotowe                        | Wycena w panelu (korekta, rabat, km). `embed.js` 3,1 KB (1,5 KB gzip): iframe z dopasowaną wysokością, tryb pełnoekranowy na telefonie, zdarzenia `garage:*` + dataLayer, przekazywanie linków `?k=`/`?c=`; serwer wysyła `frame-ancestors` z listy domen tenanta; AR z ramki na telefonie otwiera nową kartę. Instrukcja: `docs/OSADZANIE.md`.                                                                                                                                                                                                                                                                       |
| M8 Admin, DE, wdrożenie | gotowe, wdrożone na VPS       | Panel admina: producenci, ustawienia, wygląd, katalog i cennik jako JSON z walidacją zod, konta. Konfigurator PL/DE. Dockerfile (jeden obraz: API + front-endy), `infra/compose.yml` (porty tylko 127.0.0.1), `infra/deploy.sh` (pg_dump → migracje → start → health check), workflow „Deploy (VPS)” zatrzymujący się bez sekretów, blok nginx `infra/nginx/garage.conf`. Test e2e pełnego przepływu (konfigurator → API → panel) na buildzie produkcyjnym w CI. Dokumentacja: `docs/WDROZENIE.md`, `docs/NOWY-KLIENT.md`, `docs/OSADZANIE.md`, szkic umowy powierzenia.                                              |
| Typy i style (po MVP)   | gotowe                        | Krok „Model” z 11 gotowymi modelami (garaż klasyczny, Modern z dachem płaskim i dwuspadowym, garaż z wiatą boczną, garaż z kojcem, wiata wolnostojąca, dwustanowiskowa, przy domu, kojec, wiata na drewno, na rowery). Ściany: blacha / lamele / otwarte (słupy co ≤ 3 m tylko na bokach), wiata boczna pod przedłużonym spadem dachu, dach płaski z attyką i obróbką, wiata przy ścianie domu (wybór strony, fasada tylko jako kontekst – bez niej w AR i na zdjęciu), podłoga z desek. Wycena: słupy, lamele, wiata, attyka. Testy odwzorowujące 3 modele ze zdjęć referencyjnych producenta (zdjęć nie ma w repo). |
| Logo i oferty PDF       | gotowe                        | Panel → Firma: logo, kolor, dane firmy, domyślne ustawienia ofert, szybkie pozycje. Panel → Oferty: oferta z zapytania albo od zera, ręczne pozycje, rabat lub cena końcowa, VAT, zaliczka, strony włączane per oferta (zdjęcia 3D, rysunek z wymiarami, specyfikacja, zdjęcie działki, podpis), PDF PL/DE, kroki szkic → gotowa → wysłana → zamówienie z historią. Opis: `docs/OFERTY.md`.                                                                                                                                                                                                                           |
| Strona główna panelu    | gotowe                        | Panel → Start (pierwszy ekran po zalogowaniu): liczba zapytań, ofert i zamówień oraz wartość zamówień z porównaniem do poprzedniego okresu, wykres tygodniowy lub miesięczny (4 tygodnie, 12 tygodni, 12 miesięcy) z tabelą, zapytania i oferty według statusu z przejściem do listy. Lista zapytań jest pod `#/inquiries`. Konto demo ma przykładową historię z prawie dwóch lat (56 zapytań, 38 zamówień).                                                                                                                                                                                                          |
| Baza klientów           | gotowe                        | Panel → Klienci: klienci dodają się sami z zapytań i ofert (także wcześniejszych), wyszukiwarka, karta z zamówieniami, ofertami, zapytaniami i notatką, nowa oferta z danymi klienta, eksport i usunięcie danych (RODO). Opis: `docs/OFERTY.md`.                                                                                                                                                                                                                                                                                                                                                                      |
| Rozbudowa opcji         | gotowe                        | Po porównaniu z dwoma konfiguratorami z rynku: blacha na rąbek i płyta warstwowa (ściany i dach), 8 nowych kolorów, wnęki w narożnikach, wiaty na maks. 3 ścianach, wysunięcie dachu z przodu, wybór kąta dachu, ściany do 4 m z wyższymi bramami, przekrój profili. Wymiary i światło wjazdu widoczne od razu, nazwy wszystkich kroków, telefon z panelu i przycisk „Zadzwoń”. Dwa nowe modele. Migracja 0006 dopisuje opcje do katalogu i cennika `demo`, nic nie usuwając.                                                                                                                                         |

## Pomiary wydajności

| Data       | Pomiar                                                      | Wynik                 |
| ---------- | ----------------------------------------------------------- | --------------------- |
| 2026-12-20 | Bundle konfiguratora (JS, gzip)                             | 353 KB (cel < 600 KB) |
| 2026-12-21 | Bundle konfiguratora po dodaniu typów (JS, gzip)            | 351 KB (cel < 600 KB) |
| 2026-12-30 | Bundle konfiguratora po rozbudowie opcji (JS, gzip)         | 376 KB (cel < 600 KB) |
| 2026-12-28 | Model GLB domyślnego garażu (Scene Viewer)                  | 242 KB                |
| 2026-12-20 | CSS gzip                                                    | 4,5 KB                |
| 2026-12-20 | Tekstury do pobrania                                        | 0 KB (proceduralne)   |
| 2026-12-20 | Fonty (IBM Plex Sans 400/500/600, latin + latin-ext, woff2) | ok. 120 KB            |

Pomiar FPS na średnim Androidzie i czasu pierwszego renderu na 4G – do wykonania na prawdziwym urządzeniu (patrz „Czeka na Dawida”). Scena używa `frameloop="demand"`: gdy nic się nie zmienia, GPU nie pracuje.

## Demo

Pełna wersja (API, baza, panel) na VPS od 2026-12-28: https://zlozgaraz.pl – każdy zielony `main` wdraża się automatycznie.

Statyczne demo (bez API, zapytania zapisywane w przeglądarce): https://gogus1415.github.io/konfigurator-garazy/ – aktualizowane automatycznie po zielonym CI na `main`.

## Zrzuty ekranu

`docs/screenshots/` – generowane przez `SCREENSHOTS=1 pnpm e2e` (desktop 1440×900, mobile 390×844); `docs/screenshots/models/` – każdy gotowy model.

## Znane problemy / do dopracowania

- Animacja bramy segmentowej jest uproszczona (skalowanie kurtyny), wygląda poprawnie z zewnątrz.
- AR na Androidzie: WebXR, a bez WebXR – Scene Viewer z tymczasowym publicznym plikiem GLB z API. Scene Viewer nie działa w statycznym demo na GitHub Pages (brak API); tam telefon bez WebXR widzi komunikat o braku AR. Do sprawdzenia na prawdziwym telefonie po wdrożeniu.

## Do zrobienia w kolejnych krokach

- Po wdrożeniu poprawek układu mobilnego (2026-12-28: boczne przesuwanie strony na wąskich telefonach, układ w poziomie, pola 16 px, cele dotykowe 44 px): ponowne sprawdzenie https://zlozgaraz.pl na telefonie, także panelu po zalogowaniu.
- Sprawdzenie Scene Viewer na prawdziwym telefonie z Androidem (po wdrożeniu, gdy jest publiczny adres https).
- Pomiar FPS i czasu pierwszego renderu na prawdziwym telefonie po wdrożeniu.
- Panel jest po polsku; wersja DE panelu, jeśli pojawi się producent z Niemiec (konfigurator dla klienta jest PL/DE).

## Czeka na Dawida

- **Telefon do klientów**: panel → Firma → „Telefon w konfiguratorze”. Bez numeru przycisk „Zadzwoń” jest ukryty.
- **Ceny nowych opcji** (rąbek, płyta warstwowa, wnęka, profile) w cenniku `demo` są przykładowe.
- **Logo i dane firmy** dla Stalgar – demo: panel → Firma (na nowym wdrożeniu są puste; konto demo ma własne, przykładowe dane).
- **Konto demo dla klientów**: panel admina → Producenci → Stalgar – demo → Konta → Dodaj konto z zaznaczonym „Konto demo” (`docs/NOWY-KLIENT.md`).
- **DNS i certyfikat dla `www`**: rekord A `www` w panelu VPSDime, potem rozszerzenie certyfikatu (`docs/WDROZENIE.md`, krok 5).
- **SMTP** do powiadomień e-mail: wybór hostingu poczty dla `kontakt@zlozgaraz.pl`, potem dane w `/opt/garage/.env`, i adres, na który mają przychodzić zapytania demo.
- **Dane demo i konto admina**: potwierdzenie, że polecenia z `docs/WDROZENIE.md` (krok 6) zostały wykonane.
- **Szkic umowy powierzenia** (`docs/UMOWA-POWIERZENIA-SZKIC.md`) do przejrzenia przez prawnika.
