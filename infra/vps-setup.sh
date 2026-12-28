#!/usr/bin/env bash
# One-time server preparation, run BY HAND on the VPS:  sudo bash vps-setup.sh
# Safe to run again: existing .env, keys and the cloned repo are kept.
#
# Creates only: user garage-deploy, /opt/garage, a deploy key in /root/garage-deploy-key
# and the working copy in $PROJECT_DIR. Does not touch nginx, the firewall, sshd,
# other containers or other projects; it only reads their state for the report.
set -euo pipefail

DOMAIN=${DOMAIN:-zlozgaraz.pl}
SESSION_USER=${SESSION_USER:-claude}
PROJECT_DIR=${PROJECT_DIR:-/home/${SESSION_USER}/projects/blaszaki}
REPO=https://github.com/gogus1415/konfigurator-garazy.git
DEPLOY_USER=garage-deploy
APP_DIR=/opt/garage
KEY_DIR=/root/garage-deploy-key

ok() { printf '  OK     %s\n' "$*"; }
warn() { printf '  UWAGA  %s\n' "$*"; }
die() { printf '  STOP   %s\n' "$*" >&2; exit 1; }

echo "== 1/5 Sprawdzenie serwera (tylko odczyt)"
[ "$(id -u)" = 0 ] || die "Uruchom przez sudo: sudo bash $0"
id "$SESSION_USER" >/dev/null 2>&1 || die "Nie ma użytkownika $SESSION_USER. Podaj właściwego: sudo SESSION_USER=nazwa bash $0"
for cmd in git tmux curl openssl ssh-keygen adduser ss; do
  command -v "$cmd" >/dev/null || die "Brakuje programu: $cmd. Zainstaluj go (apt install) i uruchom skrypt ponownie."
done
command -v docker >/dev/null || die "Brakuje Dockera. Nie instaluję go sam, bo na serwerze działają inne usługi."
docker info >/dev/null 2>&1 || die "Docker jest zainstalowany, ale nie odpowiada."
docker compose version >/dev/null 2>&1 || die "Brakuje wtyczki docker compose."
ok "Docker i docker compose"

ram_mb=$(awk '/^MemAvailable:/ {print int($2/1024)}' /proc/meminfo)
disk_mb=$(df -Pm /opt | awk 'NR==2 {print $4}')
if [ "$ram_mb" -lt 700 ]; then warn "Wolny RAM: ${ram_mb} MB, to mało"; else ok "Wolny RAM: ${ram_mb} MB"; fi
[ "$disk_mb" -ge 3000 ] || die "Wolne miejsce: ${disk_mb} MB, potrzeba co najmniej 3000 MB."
ok "Wolne miejsce: ${disk_mb} MB"

ip=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -n1 || true)
case "$ip" in
  '' | 10.* | 192.168.* | 172.1[6-9].* | 172.2[0-9].* | 172.3[01].*)
    warn "Nie widzę publicznego IPv4 (${ip:-brak}). Weź adres z panelu VPSDime."
    ip='<PUBLICZNE_IP>'
    ;;
  *) ok "IPv4 serwera: $ip" ;;
esac

ssh_port=$( (sshd -T 2>/dev/null || /usr/sbin/sshd -T 2>/dev/null || true) | awk '$1 == "port" {print $2; exit}')
ssh_port=${ssh_port:-22}
[ "$ssh_port" = 22 ] || warn "SSH działa na porcie $ssh_port, a workflow wdrożenia zakłada 22. Zgłoś to w wątku."

echo "== 2/5 Użytkownik $DEPLOY_USER i katalog $APP_DIR"
id "$DEPLOY_USER" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$DEPLOY_USER" >/dev/null
usermod -aG docker "$DEPLOY_USER"
install -d -m 750 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR"
ok "gotowe"

echo "== 3/5 Plik $APP_DIR/.env"
if [ -e "$APP_DIR/.env" ]; then
  ok "już istnieje, bez zmian"
else
  port=''
  for p in $(seq 8710 8719); do
    if [ -z "$(ss -Hltn "sport = :$p")" ]; then port=$p; break; fi
  done
  [ -n "$port" ] || die "Porty 8710-8719 są zajęte."
  tmp=$(mktemp "$APP_DIR/.env.XXXXXX")
  # Hex password: it is placed in a postgres:// URL, where / + = would break.
  cat > "$tmp" <<ENV
POSTGRES_USER=garage
POSTGRES_PASSWORD=$(openssl rand -hex 24)
POSTGRES_DB=garage
APP_PORT=$port
PUBLIC_URL=https://$DOMAIN
COOKIE_SECURE=true
INQUIRY_RATE_LIMIT=10
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
ENV
  chown "$DEPLOY_USER:$DEPLOY_USER" "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$APP_DIR/.env"
  ok "utworzony, hasło bazy wylosowane"
fi
app_port=$(sed -n 's/^APP_PORT=//p' "$APP_DIR/.env")

echo "== 4/5 Klucz SSH dla GitHub Actions"
install -d -m 700 "$KEY_DIR"
if [ ! -e "$KEY_DIR/id_ed25519.pub" ]; then
  ssh-keygen -q -t ed25519 -N '' -C 'github-actions garage' -f "$KEY_DIR/id_ed25519"
fi
deploy_home=$(getent passwd "$DEPLOY_USER" | cut -d: -f6)
auth="$deploy_home/.ssh/authorized_keys"
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$deploy_home/.ssh"
touch "$auth"
grep -qF "$(cut -d' ' -f2 "$KEY_DIR/id_ed25519.pub")" "$auth" \
  || printf 'restrict %s\n' "$(cat "$KEY_DIR/id_ed25519.pub")" >> "$auth"
chown "$DEPLOY_USER:$DEPLOY_USER" "$auth"
chmod 600 "$auth"
ok "gotowe"

echo "== 5/5 Kod projektu w $PROJECT_DIR"
if [ -d "$PROJECT_DIR/.git" ]; then
  ok "już pobrany, bez zmian"
elif [ -e "$PROJECT_DIR" ] && [ -n "$(ls -A "$PROJECT_DIR")" ]; then
  die "$PROJECT_DIR istnieje i nie jest pusty. Nic w nim nie zmieniam."
else
  sudo -H -u "$SESSION_USER" mkdir -p "$PROJECT_DIR"
  sudo -H -u "$SESSION_USER" git clone -q "$REPO" "$PROJECT_DIR"
  ok "pobrany"
fi

if sudo -iu "$SESSION_USER" bash -lc 'command -v claude' >/dev/null 2>&1; then
  claude_state=tak
else
  claude_state=NIE
fi
case " $(id -nG "$SESSION_USER") " in *' docker '*) docker_state=tak ;; *) docker_state=nie ;; esac
if command -v nginx >/dev/null; then nginx_state=$(nginx -v 2>&1 | sed 's/.*: //'); else nginx_state='brak na hoście'; fi
if command -v certbot >/dev/null; then certbot_state=tak; else certbot_state=nie; fi
web_ports=$(ss -Hltnp '( sport = :80 or sport = :443 )' | sed -n 's/.*(("\([^"]*\)".*/\1/p' | sort -u | paste -sd, -)
dns_ip() { getent ahostsv4 "$1" | awk 'NR==1 {print $1}' || true; }
dns_root=$(dns_ip "$DOMAIN")
dns_www=$(dns_ip "www.$DOMAIN")

cat <<REPORT

===== RAPORT (bez haseł, można wkleić w wątku) =====
RAM wolny: ${ram_mb} MB | dysk wolny: ${disk_mb} MB | port aplikacji: ${app_port}
IP: ${ip} | port SSH: ${ssh_port}
DNS ${DOMAIN}: ${dns_root:-brak} | www.${DOMAIN}: ${dns_www:-brak}
nginx: ${nginx_state} | certbot: ${certbot_state} | porty 80/443: ${web_ports:-wolne}
Claude Code u ${SESSION_USER}: ${claude_state} | dostęp do Dockera: ${docker_state}
===== KONIEC RAPORTU =====

SEKRETY GITHUB (4 sztuki):
https://github.com/gogus1415/konfigurator-garazy/settings/secrets/actions

VPS_HOST         ${ip}
VPS_USER         ${DEPLOY_USER}
VPS_KNOWN_HOSTS  $(printf '%s %s' "$ip" "$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)")
VPS_SSH_KEY      cała zawartość pliku, który wyświetlisz poleceniem:
                 sudo cat ${KEY_DIR}/id_ed25519
                 (klucza nie wklejaj na czacie; po dodaniu sekretu usuń go: sudo rm ${KEY_DIR}/id_ed25519)

SESJA CLAUDE:
sudo -iu ${SESSION_USER} tmux new -A -s blaszaki -c ${PROJECT_DIR} "bash -lc 'claude remote-control --name Blaszaki; exec bash -l'"

Na pytanie o zaufanie do folderu odpowiedz y. Wyjście bez zamykania sesji: Ctrl+B, potem D.
REPORT
