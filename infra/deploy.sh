#!/usr/bin/env bash
# Installed by infra/vps-setup.sh as /opt/garage/deploy.sh (root:root, 0755).
# The ONLY command the GitHub Actions SSH key can run (forced command + sudoers rule).
# Input, on stdin only: line 1 = image tag (12 hex chars), line 2 = GHCR token.
# Touches only /opt/garage and the containers of compose project "garage".
set -euo pipefail
umask 077
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

APP_DIR=/opt/garage
export IMAGE=ghcr.io/gogus1415/konfigurator-garazy

fail() { echo "::error::$*"; exit 1; }

[ "$(id -u)" = 0 ] || fail "deploy.sh musi działać jako root (przez sudo)."
[ "$#" = 0 ] || fail "deploy.sh nie przyjmuje argumentów."

IMAGE_TAG='' TOKEN=''
IFS= read -r -t 30 -n 64 IMAGE_TAG || fail "Brak tagu obrazu na stdin."
IFS= read -r -t 30 -n 8192 TOKEN || fail "Brak tokenu GHCR na stdin."
exec </dev/null
LC_ALL=C
[[ $IMAGE_TAG =~ ^[0-9a-f]{12}$ ]] || fail "Nieprawidłowy tag obrazu (wymagane 12 znaków hex)."
[[ $TOKEN =~ ^[A-Za-z0-9._=-]{20,8000}$ ]] || fail "Nieprawidłowy format tokenu GHCR."
export IMAGE_TAG

cd "$APP_DIR"
exec 9>"$APP_DIR/.deploy.lock"
flock -n 9 || fail "Inne wdrożenie jest w toku."

[ -f .env ] || fail "Brak $APP_DIR/.env (docs/WDROZENIE.md)."
for key in POSTGRES_USER POSTGRES_PASSWORD PUBLIC_URL; do
  grep -Eq "^${key}=.+" .env || fail "W $APP_DIR/.env brakuje wartości ${key}."
done

compose() { docker compose -p garage -f compose.yml "$@"; }

echo "== pobieranie obrazu ${IMAGE_TAG}"
# Registry login lives in a throwaway directory, never in /root/.docker.
DOCKER_CONFIG=$(mktemp -d)
export DOCKER_CONFIG
trap 'rm -rf "$DOCKER_CONFIG"' EXIT
printf '%s' "$TOKEN" | docker login ghcr.io -u github-actions --password-stdin >/dev/null 2>&1 \
  || fail "Logowanie do GHCR nie powiodło się."
unset TOKEN
compose pull app
rm -f "$DOCKER_CONFIG/config.json"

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
find "$APP_DIR/backups" -maxdepth 1 -name 'garage-*.dump' -mtime +30 -delete

echo "== migracje"
compose run --rm --no-deps -T app node dist/migrate.js

echo "== start aplikacji"
compose up -d app

echo "== kontrola zdrowia"
port=$(grep -E '^APP_PORT=' .env | cut -d= -f2 || true)
port=${port:-8710}
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${port}/api/health" >/dev/null 2>&1; then
    echo "OK – wersja ${IMAGE_TAG} działa"
    docker image prune -f --filter "label=org.opencontainers.image.source=https://github.com/gogus1415/konfigurator-garazy" >/dev/null || true
    exit 0
  fi
  sleep 2
done
# App logs may hold customer data and the Actions log is public, so they stay on the server.
fail "Aplikacja nie odpowiada na /api/health. Logi na serwerze: cd $APP_DIR && sudo docker compose -p garage logs --tail 80 app"
