# Konfigurator garaży blaszanych 3D

Wielodostępna platforma (SaaS) dla producentów garaży: konfigurator 3D dla klienta (AR, wstawianie na zdjęcie działki, zapytanie), panel producenta z wyceną, panel admina, osadzanie na stronie producenta.

| Katalog                 | Zawartość                                                  |
| ----------------------- | ---------------------------------------------------------- |
| `apps/configurator`     | konfigurator (React + three.js), także statyczne demo      |
| `apps/panel`            | panel producenta i admina (`/panel/`)                      |
| `apps/api`              | API (Fastify, Drizzle, PostgreSQL), serwuje też front-endy |
| `packages/shared`       | schematy zod, i18n PL/DE, walidacja, opis konfiguracji     |
| `packages/garage-model` | parametryczny model 3D garażu                              |
| `packages/pricing`      | silnik wyceny i listy materiałów                           |
| `packages/embed`        | `embed.js` do osadzania                                    |
| `infra`                 | Docker Compose, skrypt wdrożenia, blok nginx               |

```bash
pnpm install
pnpm dev:demo        # konfigurator bez API: http://localhost:5173
pnpm lint && pnpm typecheck && pnpm test && pnpm e2e
```

Demo: https://gogus1415.github.io/konfigurator-garazy/

Dokumentacja: [specyfikacja](CLAUDE.md) · [postęp](PROGRESS.md) · [decyzje](DECISIONS.md) · [wdrożenie](docs/WDROZENIE.md) · [nowy producent](docs/NOWY-KLIENT.md) · [osadzanie](docs/OSADZANIE.md) · [API](apps/api/README.md)
