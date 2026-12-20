# Decyzje projektowe i techniczne

Format: data – decyzja – powód.

- 2026-12-20 – Repozytorium `gogus1415/konfigurator-garazy` (prywatne) założone przez Claude. – Spec wymaga monorepo, CI i GitHub Pages; nie było istniejącego repo.
- 2026-12-20 – Node 22 LTS zamiast Node 20 (CI, Dockerfile, `engines`). – Node 20 kończy wsparcie w kwietniu 2026, a Vitest 5 i Vite 8 wymagają Node ≥ 22.12.
- 2026-12-20 – TypeScript 5.9 (nie 7.x). – typescript-eslint obsługuje TS < 6.1; stabilny, przypięty.
- 2026-12-20 – three 0.172 + @react-three/fiber 8 + drei 9. – React 18 (wymóg spec) wymusza fiber 8 / drei 9; three 0.172 to wersja zgodna z drei 9.122 i zawiera GLTFExporter/USDZExporter.
- 2026-12-20 – Wszystkie tekstury (profile blach jako normal map, drewno, kostka) generowane proceduralnie w kodzie. – 0 KB pobierania tekstur, ostre na każdym ekranie, łatwe nowe kolory z katalogu (limit < 200 KB spełniony z zapasem).
- 2026-12-20 – Oświetlenie: drei `<Environment>` z `Lightformer` renderowane raz do env mapy zamiast pliku HDRI. – Spec mówi „HDRI z drei (lokalny plik)”; Lightformery dają ten sam efekt studyjny bez pliku ~1–2 MB i bez zależności od CDN. Plik HDR można dodać później jednym propsem, jeśli Dawid będzie chciał.
- 2026-12-20 – Konwencja geometrii: x = szerokość, z = długość, front (ściana bramy) na z = +L/2; pozycja otworu `x` liczona od środka ściany, dodatnia w prawo patrząc z zewnątrz. – Jedna konwencja dla modelu 3D, walidacji, wyceny i panelu.
- 2026-12-20 – Dach dwuspadowy ma kalenicę wzdłuż długości (szczyty na przodzie i tyle); kąt wynika z zadanego kąta katalogowego (15°/6°) z ograniczeniem wzniosu min/max. – Typowa budowa garaży blaszanych; „kąt wynikowy liczony automatycznie”.
- 2026-12-20 – Silnik wyceny powstał przed UI (w ramach M2), bo widełki „od X zł” są w pasku podsumowania. – Kolejność M7 nie blokuje pracy; czysta funkcja, 100% pokrycia.
- 2026-12-20 – Widełki cenowe dla klienta: liczone na serwerze (`/estimate`), bez transportu. W statycznym demo (GitHub Pages) liczone lokalnie z cennikiem demo. – Cennik producenta nie może trafić do przeglądarki klienta w trybie produkcyjnym.
- 2026-12-20 – Odległość do transportu: wbudowana tabela przybliżonych współrzędnych prefiksów kodów pocztowych PL (dokładniej dla Małopolski) i DE × współczynnik drogowy 1,25; wartość edytowalna w panelu. – Brak zewnętrznych API i kluczy; dokładność wystarczy do wstępnej wyceny.
- 2026-12-20 – Akcent tenanta na przyciskach głównych przyciemniany automatycznie (`--c-accent-strong`), jeśli biały tekst nie ma kontrastu 4.5:1. Dla #D9480F daje #C4410D. – WCAG AA przy zachowaniu koloru marki.
- 2026-12-20 – Zakładki kroków: aktywny krok pokazuje nazwę, pozostałe tylko numer (nazwa w `title`/aria). – 6 nazw nie mieści się w panelu 400–520 px bez ucinania.
- 2026-12-20 – Konfiguracja w URL: kod `?c=1…` (base64url, długości w cm), a przy dostępnym API krótki kod `?k=XXXXXXXX` zapisany w bazie. – Działa też offline/statycznie; krótki link do wysyłania.
- 2026-12-20 – Testy e2e używają programowego WebGL (SwiftShader) – na CI bez GPU scena renderuje się poprawnie.
- 2026-12-20 – AR: `@google/model-viewer` (gotowy bundle `dist/model-viewer.min.js`, ładowany leniwie tylko po otwarciu AR); GLB i USDZ eksportowane w przeglądarce z bieżącej konfiguracji, tekstury proceduralne konwertowane na CanvasTexture dla USDZ. – Brak serwera do renderowania modeli, AR zawsze odpowiada konfiguracji.
- 2026-12-20 – Android Scene Viewer wymaga publicznego adresu https pliku GLB (blob: nie działa); w M5 API zapisuje GLB tymczasowo i zwraca URL. Do tego czasu na Androidzie działa WebXR (Chrome), na iOS Quick Look z blob USDZ. – Ograniczenie platformy, nie da się obejść po stronie klienta.
- 2026-12-20 – Zdjęcie działki: użytkownik ustawia 4 narożniki obrysu, pozycja kamery liczona z homografii (ogniskowa z warunku ortogonalności, fallback lustrzany przy odwróconej kolejności narożników); zdjęcie skalowane do 1600 px, wynik PNG, JPEG gdy > 6 MB. – Działa offline, bez ML; limit 8 MB w schemacie zapytania.
- 2026-12-20 – API: Fastify 5 + Drizzle ORM 0.45 (node-postgres), migracje jako pliki SQL generowane przez drizzle-kit i commitowane (`apps/api/drizzle`), uruchamiane jawnie skryptem `migrate`. – Migracje przeglądalne w PR, kontrola nad momentem uruchomienia (backup przed migracją).
- 2026-12-20 – Katalog tenanta w tabeli `catalogs` (JSONB walidowany zod przy odczycie), cennik w `price_lists`; motyw i domyślna konfiguracja w `tenants`. – Jedno źródło prawdy: te same schematy zod co w konfiguratorze.
- 2026-12-20 – Numer zapytania `PREFIKS-ROK-NNNN`, kolejny per tenant, nadawany w transakcji z `pg_advisory_xact_lock`. – Czytelny dla klienta i producenta, bez wyścigów przy równoległych zgłoszeniach.
- 2026-12-20 – Zdjęcia: sharp (obrót wg EXIF, max 2400 px, zapis bez żadnych metadanych), katalog `UPLOAD_DIR/<tenant>/<rrrr-mm>/<uuid>`. – Usuwanie EXIF/GPS wymagane przez RODO; izolacja plików per tenant.
- 2026-12-20 – Honeypot zwraca normalną odpowiedź bez zapisu; limit 10 zapytań/h/IP (`INQUIRY_RATE_LIMIT`). Powiadomienie e-mail wysyłane po zapisie, jego błąd nie psuje zgłoszenia klienta. Bez SMTP e-maile są logowane. – Boty nie dostają sygnału; klient zawsze widzi potwierdzenie.
- 2026-12-20 – API budowane esbuildem do `dist/` (pakiety workspace w bundlu, zależności natywne zewnętrzne). Hasła użytkowników tylko przez zmienną `NEW_PASSWORD` w CLI, nigdy jako argument. – Mały obraz Dockera; hasła nie trafiają do historii powłoki.
- 2026-12-20 – Panel: osobna aplikacja Vite (`apps/panel`, ścieżka `/panel/`), routing w hashu, podgląd 3D w czystym three.js (OrbitControls) z tym samym `@garage/garage-model`. – Panel nie potrzebuje R3F; ten sam model co klient widział.
- 2026-12-20 – Ochrona CSRF panelu: cookie SameSite=Strict + wymagany nagłówek `x-garage: 1` przy każdym żądaniu zmieniającym dane. – Obca strona nie wyśle własnego nagłówka bez preflightu CORS, którego API nie zezwala.
- 2026-12-20 – Admin platformy (użytkownik bez tenanta) wybiera producenta parametrem `?tenant=`; producent zawsze widzi tylko swojego tenanta – zapytania innego tenanta zwracają 404 (nie 403). – Nie ujawniamy istnienia cudzych danych.
- 2026-12-20 – CSV: separator `;`, UTF-8 z BOM, komórki zaczynające się od `= + - @` poprzedzone apostrofem. – Poprawne otwarcie w polskim Excelu i ochrona przed wstrzyknięciem formuł.
