#!/usr/bin/env bash
# Runs ON THE VPS, inside /opt/garage, called by .github/workflows/deploy.yml.
# Touches only /opt/garage and the containers of compose project "garage".
set -euo pipefail

cd /opt/garage
: "${IMAGE_TAG:?IMAGE_TAG not set}"
export IMAGE_TAG

if [ ! -f .env ]; then
  echo "::error::Brak /opt/garage/.env – skopiuj infra/env.example i uzupełnij (docs/WDROZENIE.md)."
  exit 1
fi
for key in POSTGRES_USER POSTGRES_PASSWORD PUBLIC_URL; do
  if ! grep -Eq "^${key}=.+" .env; then
    echo "::error::W /opt/garage/.env brakuje wartości ${key}."
    exit 1
  fi
done

compose() { docker compose -p garage -f compose.yml "$@"; }

echo "== pobieranie obrazu ${IMAGE_TAG}"
compose pull app

echo "== baza danych"
compose up -d db
for _ in $(seq 1 60); do
  if compose exec -T db sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1; then break; fi
  sleep 2
done

echo "== backup przed migracją"
mkdir -p backups
stamp=$(date +%Y%m%d-%H%M%S)
compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' > "backups/garage-${stamp}.dump"
test -s "backups/garage-${stamp}.dump"
echo "backup: backups/garage-${stamp}.dump ($(du -h "backups/garage-${stamp}.dump" | cut -f1))"
# Keep 30 days of backups (only files of this project, only in this directory).
find /opt/garage/backups -maxdepth 1 -name 'garage-*.dump' -mtime +30 -delete

echo "== migracje"
compose run --rm --no-deps app node dist/migrate.js

echo "== start aplikacji"
compose up -d app

echo "== kontrola zdrowia"
port=$(grep -E '^APP_PORT=' .env | cut -d= -f2 || true)
port=${port:-8710}
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${port}/api/health" >/dev/null; then
    echo "OK – wersja ${IMAGE_TAG} działa"
    docker image prune -f --filter "label=org.opencontainers.image.source=https://github.com/gogus1415/konfigurator-garazy" >/dev/null || true
    exit 0
  fi
  sleep 2
done
echo "::error::Aplikacja nie odpowiada na /api/health. Logi: docker compose -p garage logs app"
compose logs --tail 80 app
exit 1
