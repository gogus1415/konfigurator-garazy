# API (`@garage/api`)

Fastify 5 + Drizzle ORM + PostgreSQL 16.

## Lokalnie

```bash
cp .env.example .env              # uzupełnij DATABASE_URL
pnpm --filter @garage/api migrate # migracje SQL z ./drizzle
pnpm --filter @garage/api seed    # tenant demo (Twoja Firma – demo) + cennik
pnpm --filter @garage/api dev     # http://127.0.0.1:8710
```

Konfigurator w trybie dev (`pnpm --filter @garage/configurator dev`) przekierowuje `/api` na port 8710.

Testy wymagają bazy (`DATABASE_URL`, np. `postgres://garage:garage@localhost:5432/garage_test`) – każdy przebieg czyści schemat `public` tej bazy. Nie wskazuj bazy z danymi.

## Zmiana schematu

1. Edytuj `src/db/schema.ts`.
2. `DATABASE_URL=... pnpm --filter @garage/api db:generate` – nowy plik w `drizzle/`.
3. Commit pliku migracji. Na serwerze migracje uruchamia krok wdrożenia (po `pg_dump`).

## Użytkownicy

```bash
NEW_PASSWORD='…' node dist/cli.js create-admin admin@example.pl
NEW_PASSWORD='…' node dist/cli.js create-user demo biuro@example.pl
```

## Endpointy publiczne

| Metoda | Ścieżka                               | Opis                                                                |
| ------ | ------------------------------------- | ------------------------------------------------------------------- |
| GET    | `/api/health`                         | stan + połączenie z bazą                                            |
| GET    | `/api/public/tenants/:slug`           | motyw, katalog, domyślna konfiguracja (bez cennika)                 |
| POST   | `/api/public/tenants/:slug/estimate`  | widełki ceny (tylko gdy tenant je włączył, inaczej null)            |
| POST   | `/api/public/tenants/:slug/configs`   | zapis konfiguracji → krótki kod                                     |
| GET    | `/api/public/configs/:code`           | odczyt konfiguracji z krótkiego kodu                                |
| POST   | `/api/public/tenants/:slug/ar-models` | tymczasowy GLB dla Scene Viewer na Androidzie (maks. 8 MB, 60/h/IP) |
| GET    | `/api/public/ar-models/:name`         | plik GLB, dostępny 24 h                                             |
| POST   | `/api/public/inquiries`               | zapytanie (limit 10/h/IP, honeypot, zdjęcia bez EXIF)               |
