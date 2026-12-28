# Wdrożenie na VPS

Wdrożenie robi wyłącznie GitHub Actions (`.github/workflows/deploy.yml`), po zielonym CI na `main`:
budowa obrazu → GHCR → SSH na VPS → backup bazy (`pg_dump`) → migracje → `docker compose -p garage up -d`.

Workflow **nie dotyka** nginx ani innych usług na serwerze. Zmienia tylko katalog `/opt/garage` i kontenery projektu `garage` (`garage-db-1`, `garage-app-1`, sieć `garage_net`, wolumeny `garage_db`, `garage_uploads`).

## Jednorazowe przygotowanie serwera (ręcznie, ok. 15 minut)

**Szybciej:** `sudo bash infra/vps-setup.sh` na serwerze wykonuje kroki 1–3, wypisuje wartości sekretów do kroku 4 i polecenie uruchamiające osobną sesję Claude. Nie zmienia nginx ani innych usług. Poniżej to samo ręcznie.

1. **Katalog i użytkownik wdrożeniowy** (zalecany osobny użytkownik w grupie `docker`):

   ```bash
   sudo adduser --disabled-password --gecos "" garage-deploy
   sudo usermod -aG docker garage-deploy
   sudo mkdir -p /opt/garage && sudo chown garage-deploy: /opt/garage
   ```

2. **Klucz SSH tylko dla GitHub Actions** (na swoim komputerze):

   ```bash
   ssh-keygen -t ed25519 -f garage_deploy -C "github-actions garage" -N ""
   ssh-copy-id -i garage_deploy.pub garage-deploy@<serwer>
   ssh-keyscan -t ed25519 <serwer>          # wynik → sekret VPS_KNOWN_HOSTS
   ```

3. **Plik `/opt/garage/.env`** – skopiuj `infra/env.example` i uzupełnij. Hasło bazy z `openssl rand -hex 24` (trafia do adresu `postgres://`, więc bez znaków `/`, `+`, `=`). Plik zostaje tylko na serwerze (`chmod 600`).

4. **Sekrety w GitHub** – Settings → Secrets and variables → Actions:

   | Sekret            | Wartość                                    |
   | ----------------- | ------------------------------------------ |
   | `VPS_HOST`        | adres serwera                              |
   | `VPS_USER`        | `garage-deploy`                            |
   | `VPS_SSH_KEY`     | zawartość pliku `garage_deploy` (prywatny) |
   | `VPS_KNOWN_HOSTS` | wynik `ssh-keyscan`                        |

   Bez nich workflow zatrzymuje się z komunikatem, nic nie wdraża.

5. **Środowisko `production`** – Settings → Environments → `production` (opcjonalnie z wymaganym zatwierdzeniem przed wdrożeniem).

6. **Pierwsze wdrożenie** – Actions → „Deploy (VPS)” → Run workflow. Potem na serwerze:

   ```bash
   cd /opt/garage
   docker compose -p garage exec app node dist/seed.js        # tenant demo
   docker compose -p garage exec -e NEW_PASSWORD='…' app node dist/cli.js create-admin twoj@email.pl
   ```

7. **nginx** – gotowy blok w `infra/nginx/garage.conf`. Podmień domenę i ścieżki certyfikatu, potem:

   ```bash
   sudo cp garage.conf /etc/nginx/sites-available/garage.conf
   sudo ln -s /etc/nginx/sites-available/garage.conf /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   ```

   Aplikacja słucha tylko na `127.0.0.1:8710` (zmienna `APP_PORT`, zakres 8710–8719).

## Adresy po wdrożeniu

- Konfigurator: `https://<domena>/?tenant=demo`
- Panel: `https://<domena>/panel/`
- Skrypt do osadzania: `https://<domena>/embed.js` (instrukcja: `OSADZANIE.md`)

## Kopie zapasowe i przywracanie

Każde wdrożenie zapisuje `/opt/garage/backups/garage-<data>.dump` (format custom, 30 dni). Przywrócenie:

```bash
cd /opt/garage
docker compose -p garage stop app
docker compose -p garage exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < backups/garage-<data>.dump
docker compose -p garage start app
```

Zdjęcia z zapytań są w wolumenie `garage_uploads` – dołącz go do kopii serwera.

## Wycofanie wersji

Obrazy mają tag skróconego SHA commita. Na serwerze:

```bash
cd /opt/garage && IMAGE_TAG=<poprzedni-sha> docker compose -p garage up -d app
```

Jeśli nowa wersja miała migrację, najpierw przywróć backup sprzed wdrożenia.

## Diagnostyka

```bash
docker compose -p garage ps
docker compose -p garage logs --tail 100 app
curl -s http://127.0.0.1:8710/api/health
```

E-maile: bez `SMTP_HOST` i `SMTP_FROM` aplikacja nie wysyła poczty, tylko zapisuje w logu linię `[mail nie skonfigurowany]`.
