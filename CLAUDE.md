# Konfigurator garaży blaszanych – specyfikacja projektu dla Claude

Ten plik to główna instrukcja projektu. Czytaj go na początku każdej sesji, potem `PROGRESS.md`.
Pracujesz samodzielnie przez wiele dni, bez właściciela przy komputerze. Nie zadawaj pytań i nie czekaj na odpowiedź – podejmuj rozsądne decyzje, zapisuj je w `DECISIONS.md` i pracuj dalej.

---

## 1. Kontekst biznesowy

- Właściciel: Dawid (Softberry Dawid Janus / MonitGPS). Doświadczony programista Node.js/React, ma VPS z innymi produkcyjnymi usługami (wyniki zawodów, RacePulse) – **nie wolno ich naruszyć**.
- Produkt: platforma SaaS (multi-tenant) z konfiguratorem 3D garaży blaszanych, wiat i hal, osadzanym na stronach producentów (region Limanowa / Małopolska, ~1000 producentów w Polsce, część sprzedaje też do Niemiec).
- Klient końcowy (osoba prywatna) konfiguruje garaż w 3D i wysyła zapytanie. Producent widzi zapytania w swoim panelu i sam ustala cenę.
- **Priorytet nr 1: strona klienta końcowego** – musi wyglądać i działać jak profesjonalny produkt (poziom konfiguratorów samochodowych), bo demo posłuży do prezentacji u pierwszego producenta.
- Demo działa na fikcyjnym tenancie `demo` (marka „Twoja Firma – demo”). **Nie używaj nazw, logo ani zdjęć prawdziwych firm.**

## 2. Zakres MVP (w kolejności ważności)

1. Konfigurator 3D dla klienta (web, mobile-first, działa też na desktopie).
2. Zobacz garaż u siebie: AR na telefonie + wstawianie w zdjęcie działki.
3. Formularz zapytania zapisujący pełną konfigurację + zrzut 3D.
4. Osadzanie na stronie producenta jednym skryptem.
5. Panel producenta: lista zapytań, szczegóły, statusy.
6. Silnik wyceny wewnętrznej (widoczny tylko dla producenta) + opcjonalne widełki dla klienta.
7. Panel admina (Dawid): tenanci, motyw, katalog.
8. Wersja językowa DE (i18n od początku, treści PL + DE).

Poza zakresem MVP: płatności, aplikacja natywna, planowanie montaży, integracje z księgowością.

## 3. Stack i struktura repo

Monorepo `pnpm` workspaces, TypeScript wszędzie (strict).

```
apps/
  configurator/   Vite + React 18 + @react-three/fiber + @react-three/drei + Zustand
  panel/          Vite + React (panel producenta + admin), React Router
  api/            Node 20 + Fastify + Drizzle ORM + PostgreSQL
packages/
  shared/         schematy zod (katalog, konfiguracja, zapytanie), typy, i18n
  garage-model/   parametryczna geometria garażu (czysty TS + three.js), używana przez configurator i eksport GLB/USDZ
  pricing/        silnik wyceny (czyste funkcje, pełne testy)
  embed/          embed.js (< 5 KB, bez zależności)
infra/
  docker-compose.yml, Dockerfile-e, przykładowy blok nginx, GitHub Actions
docs/
```

Zasady: bez zbędnych zależności, wersje przypięte, ESLint + Prettier, Vitest (unit), Playwright (e2e na mobilnym i desktopowym viewport).

## 4. Konfigurator – funkcje

### 4.1 Parametry garażu (katalog per tenant, wartości domyślne poniżej)
- Szerokość 2–12 m, długość 2–15 m (krok 0,25 m), wysokość ściany 2,0–3,0 m.
- Dach: dwuspadowy, jednospadowy (spad w tył / przód / bok), kąt wynikowy liczony automatycznie.
- Pokrycie ścian: blacha trapezowa T7 pozioma / pionowa, panel softline; dach: trapez lub blachodachówka.
- Kolory: ocynk, RAL 9010, 9006, 7016, 8017, 8019, 3011, 6005, 5010, drewnopodobne (złoty dąb, orzech) – tekstury proceduralne lub lekkie (< 200 KB łącznie).
- Osobny kolor obróbek i narożników.
- Bramy: uchylna, dwuskrzydłowa, segmentowa (wymiary z katalogu, liczba 1–4, pozycja na ścianie przesuwana).
- Drzwi i okna: dodawane na dowolną ścianę, przeciągane wzdłuż ściany z blokadą kolizji i minimalnym odstępem od narożników.
- Dodatki (checkboxy): rynny, filc antykondensacyjny, kotwiczenie, świetliki, wzmocniona konstrukcja, automat do bramy.
- Walidacja reguł katalogu (np. brama segmentowa wymaga wysokości ≥ 2,4 m) – komunikat po ludzku, nie blokada bez wyjaśnienia.

### 4.2 Widok 3D
- Geometria parametryczna (bez ciężkich modeli): ściany z przetłoczeniem (normal map lub geometria), konstrukcja, obróbki, rynny.
- Realistyczne, ale lekkie światło: HDRI z drei (lokalny plik), miękkie cienie na trawie/kostce, tło neutralne.
- Orbit: obrót, zoom (z limitami), presety kamer: przód, bok, 3/4, góra. Animowane przejścia.
- Linie wymiarów (m) przełączane jednym przyciskiem.
- Przełącznik „drzwi/brama otwarte” jako miły detal.
- Wydajność: 60 fps na średnim Androidzie, pierwszy render < 3 s na 4G, bundle konfiguratora < 600 KB gz (bez tekstur). Mierz i zapisuj w `PROGRESS.md`.

### 4.3 Zobacz u siebie
- **AR**: przycisk „Zobacz na swojej działce”. Eksport bieżącej konfiguracji do GLB (`GLTFExporter`) i USDZ (`USDZExporter`), otwarcie przez `<model-viewer>` (`ar-modes="webxr scene-viewer quick-look"`), skala 1:1. Jeśli urządzenie nie wspiera AR – pokaż kod QR do otwarcia na telefonie.
- **Zdjęcie działki**: upload zdjęcia, nałożenie garażu, dopasowanie perspektywy przez przeciągnięcie 4 narożników podstawy (homografia), suwak obrotu i skali, cień pod garażem. Wynik zapisywany jako PNG i dołączany do zapytania.

### 4.4 Podsumowanie i zapytanie
- Stały pasek podsumowania: wymiary, powierzchnia (m²), najważniejsze opcje; opcjonalnie widełki „od X zł” jeśli tenant je włączy.
- Info: do 35 m² zwykle bez pozwolenia na budowę – tekst konfigurowalny przez tenanta, bez porad prawnych.
- Formularz: imię, telefon, e-mail, kod pocztowy (do wyliczenia dojazdu), wiadomość, zgoda RODO (treść od tenanta), honeypot + rate limit.
- Po wysłaniu: ekran podziękowania z podsumowaniem i linkiem do konfiguracji.
- Konfiguracja zapisywana w URL (krótki kod), żeby klient mógł wrócić lub wysłać link.

## 5. Design – twarde zasady (to ma NIE wyglądać jak „AI slop”)

Wzorzec: konfiguratory samochodowe premium i dobre narzędzia SaaS. Spokojnie, technicznie, rzeczowo.

- Układ desktop: scena 3D zajmuje ~65% szerokości i pełną wysokość; po prawej panel kroków (Wymiary → Dach → Ściany i kolory → Bramy i drzwi → Dodatki → Podsumowanie). Mobile: scena na górze (~50% wysokości), panel jako dolny arkusz z krokami przewijanymi poziomo.
- Typografia: jedna rodzina – IBM Plex Sans (400/500/600), cyfry tabelaryczne przy wymiarach. Tytuły maks. 28 px w panelu. Bez wersalików z rozstrzelonymi literami.
- Kolory domyślnego motywu: tło #FFFFFF, tekst #1E2226, linie #E3E5E8, tło sceny #EEF0F2, akcent tenanta (domyślnie #D9480F) użyty tylko na główny przycisk i aktywny stan. Tryb ciemny niewymagany w konfiguratorze; panel producenta ma jasny i ciemny.
- Kolory blach pokazywane jako prawdziwe próbki z nazwą RAL, nie jako losowe kółka.
- Zakazane: gradienty, glassmorphism, emoji, ikony-zabawki, karty z kolorowym paskiem, „hero” z hasłem marketingowym, losowe animacje, cienie na wszystkim, fioletowo-niebieskie palety.
- Ikony: jeden zestaw liniowy (Lucide), 20 px, stała grubość.
- Mikrointerakcje tylko tam, gdzie pomagają: zmiana wymiaru płynnie animuje model, przełączenie kroku przesuwa kamerę na właściwy fragment.
- Dostępność: kontrast WCAG AA, obsługa klawiatury, focus visible, cele dotykowe ≥ 44 px, `prefers-reduced-motion`.
- Teksty w interfejsie konkretne i krótkie („Szerokość”, „Dodaj okno”), bez marketingowego tonu.

### Edytowalność (white-label)
- Cały wygląd przez **design tokens** w CSS variables, ładowane z konfiguracji tenanta (JSON): akcent, kolory, promień zaokrągleń, czcionka (z listy Google Fonts), logo (SVG/PNG), opcjonalny własny CSS.
- Katalog produktów (wymiary, bramy, kolory, dodatki, reguły, teksty, waluta, języki) też w JSON tenanta, walidowany zod.
- Zmiana motywu lub katalogu nie wymaga nowego builda.

## 6. Osadzanie

```html
<div id="garage-configurator"></div>
<script src="https://<domena>/embed.js" data-tenant="demo" async></script>
```
- embed.js tworzy iframe, auto-dopasowanie wysokości przez `postMessage`, tryb pełnoekranowy na mobile.
- Lista dozwolonych domen per tenant (CSP `frame-ancestors`).
- Zdarzenia do strony rodzica (np. `inquiry_sent`) dla ich analityki.

## 7. Panel producenta

- Logowanie e-mail + hasło (argon2), reset hasła mailem, sesje httpOnly. Każdy producent widzi tylko swoje dane (izolacja tenantów testowana).
- Lista zapytań: data, klient, wymiary, miejscowość/kod, status (nowe, w trakcie, odpowiedziano, zamówione, odrzucone), filtrowanie i wyszukiwarka.
- Szczegóły: dane kontaktowe, pełna specyfikacja, interaktywny podgląd 3D, zdjęcie z działki, notatki wewnętrzne, historia statusów.
- Wycena wewnętrzna: wynik silnika `pricing` z rozbiciem (konstrukcja, blacha, bramy, dodatki, transport wg km od siedziby), pole ręcznej korekty i rabatu.
- Powiadomienia o nowym zapytaniu: e-mail (SMTP z env); SMS jako interfejs z adapterem do dopisania później.
- Eksport CSV.

## 8. Silnik wyceny (`packages/pricing`)

- Czyste funkcje: `price(config, priceList) -> { lines[], total, min, max }`.
- Cennik tenanta: cena za m² ściany/dachu wg rodzaju blachy, bramy i drzwi za sztukę, dodatki, narzut, transport (zł/km powyżej X km), zaokrąglenia.
- Lista materiałów (BOM): metry profili, m² blachy, obróbki – szacunkowo, oznaczone jako szacunek.
- 100% pokrycia testami. Cena nigdy nie jest pokazywana klientowi, chyba że tenant włączy widełki.

## 9. Dane i RODO

- PostgreSQL. Tabele m.in.: tenants, users, catalogs, price_lists, inquiries, inquiry_events, files.
- Zdjęcia i zrzuty: lokalny katalog na VPS (wolumen Dockera), limit rozmiaru, usuwanie EXIF.
- Retencja zapytań konfigurowalna (domyślnie 24 mies.), eksport i usunięcie danych klienta z panelu.
- Szablon umowy powierzenia przetwarzania danych w `docs/` (szkic do weryfikacji prawnika, wyraźnie oznaczony).

## 10. Wdrożenie na VPS – bezpieczeństwo przede wszystkim

- Na VPS działają produkcyjne usługi Dawida. **Nie zmieniaj niczego poza własnym katalogiem i własnymi kontenerami.**
- Wdrożenie wyłącznie przez GitHub Actions po zielonych testach na `main`: build obrazów → push do GHCR → SSH na VPS → `docker compose -p garage pull && up -d` w katalogu `/opt/garage`.
- Własna sieć Dockera, porty tylko na `127.0.0.1` (np. 8710–8719), reverse proxy obsługuje istniejący nginx – w `infra/nginx/garage.conf` przygotuj gotowy blok, który Dawid doda ręcznie (nie modyfikuj nginx z CI).
- Sekrety tylko w GitHub Secrets / pliku `.env` na serwerze. Nigdy nie commituj sekretów, kluczy ani haseł. Brakujące sekrety: workflow ma się zatrzymać z czytelnym komunikatem, a nie wymyślać wartości.
- Migracje bazy uruchamiane jawnie w kroku wdrożenia, z backupem `pg_dump` przed migracją.
- Dopóki brak sekretów wdrożeniowych: zbuduj wszystko, wdroż wersję statyczną konfiguratora na GitHub Pages (tryb demo bez API, zapytanie zapisuje się lokalnie i pokazuje ekran podziękowania), żeby demo było dostępne od razu.

## 11. Sposób pracy (autonomicznie, wiele sesji)

- Na starcie każdej sesji: przeczytaj `CLAUDE.md`, `PROGRESS.md`, `DECISIONS.md`, `git log -20`. Kontynuuj od następnego niezrobionego kroku.
- Pracuj w małych krokach: gałąź `feat/...`, commity z jasnymi opisami, testy przechodzą → merge do `main`.
- Po każdym kamieniu milowym zaktualizuj `PROGRESS.md` (co zrobione, co dalej, znane problemy, wyniki pomiarów wydajności) i dodaj zrzuty ekranu z Playwright do `docs/screenshots/` (mobile 390×844 i desktop 1440×900).
- Decyzje projektowe i techniczne zapisuj krótko w `DECISIONS.md` (data, decyzja, powód).
- Gdy coś wymaga właściciela (sekrety, DNS, nginx, decyzja biznesowa) – dopisz do sekcji „Czeka na Dawida” w `PROGRESS.md` i pracuj nad czymś innym.
- Przed oznaczeniem kroku jako gotowy: lint, typecheck, testy unit i e2e, ręczny przegląd zrzutów ekranu pod kątem zasad z sekcji 5. Jeśli UI wygląda generycznie – popraw, zanim pójdziesz dalej.
- Nie rozszerzaj zakresu ponad MVP, dopóki MVP nie jest skończone i dopracowane.

## 12. Kamienie milowe i kryteria akceptacji

1. **M1 – Szkielet**: monorepo, CI (lint, typecheck, test), schematy zod, katalog i motyw tenanta `demo`.
2. **M2 – Model 3D**: parametryczny garaż ze wszystkimi wariantami z 4.1, testy geometrii (wymiary w metrach zgadzają się z konfiguracją).
3. **M3 – UI konfiguratora**: wszystkie kroki, mobile i desktop, zasady z sekcji 5, zapis konfiguracji w URL, zrzuty ekranu w repo.
4. **M4 – Zobacz u siebie**: AR (GLB + USDZ, skala 1:1) i wstawianie w zdjęcie z dopasowaniem perspektywy.
5. **M5 – Zapytania**: API, formularz, zapis konfiguracji i obrazów, e-mail do producenta, demo na GitHub Pages.
6. **M6 – Panel producenta**: logowanie, lista, szczegóły z 3D, statusy, notatki, CSV.
7. **M7 – Wycena i embed**: silnik `pricing` z testami, wycena w panelu, embed.js z auto-wysokością i allowlistą domen.
8. **M8 – Admin, i18n DE, wdrożenie**: panel admina tenantów, tłumaczenie DE, workflow wdrożenia na VPS, dokumentacja `docs/WDROZENIE.md` i `docs/NOWY-KLIENT.md` (jak dodać producenta w 15 minut).

Definicja „gotowe” dla całości: Dawid otwiera link do demo na telefonie, konfiguruje garaż, ogląda go w AR na swoim podwórku, wysyła zapytanie i widzi je w panelu – bez żadnego błędu i bez poczucia, że to prototyp.

---

## Notatki techniczne dla kolejnych sesji

- Komendy: `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm e2e`, `pnpm build`.
- Postgres lokalnie do testów API: zmienna `DATABASE_URL` (patrz `apps/api/README.md`).
- Playwright używa systemowego Chrome, jeśli `PLAYWRIGHT_CHROME_PATH` jest ustawione.
