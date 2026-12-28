#!/usr/bin/env bash
# Server preparation, run BY HAND on the VPS from a root-owned copy of the repo:
#   sudo git clone https://github.com/gogus1415/konfigurator-garazy.git /root/garage-setup
#   sudo bash /root/garage-setup/infra/vps-setup.sh
# Safe to run again: .env, keys and the working copy are kept; compose.yml and
# deploy.sh are updated from this copy (the old versions are backed up).
#
# Changes only: users garage-deploy and $SESSION_USER, /opt/garage,
# /etc/sudoers.d/garage-deploy, one word in the existing sshd AllowUsers line.
# Never installs packages and never touches nginx, other accounts or services.
set -euo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

DOMAIN=${DOMAIN:-zlozgaraz.pl}
SESSION_USER=${SESSION_USER:-blaszaki}
PROJECT_DIR=${PROJECT_DIR:-/home/${SESSION_USER}/konfigurator-garazy}
GH_REPO=gogus1415/konfigurator-garazy
DEPLOY_USER=garage-deploy
APP_DIR=/opt/garage
KEY_DIR=/root/garage-deploy-key
BACKUP_DIR=/root/garage-setup-backup
SUDOERS=/etc/sudoers.d/garage-deploy
SRC=$(cd "$(dirname "$(readlink -f "$0")")" && pwd)
STAMP=$(date +%Y%m%d-%H%M%S)

ok() { printf '  OK     %s\n' "$*"; }
warn() { printf '  UWAGA  %s\n' "$*"; }
die() { printf '  STOP   %s\n' "$*" >&2; exit 1; }

echo "== 1/6 Sprawdzenie serwera (tylko odczyt)"
[ "$(id -u)" = 0 ] || die "Uruchom przez sudo: sudo bash $0"
case "$SESSION_USER" in claude | dawid | root | "$DEPLOY_USER") die "SESSION_USER=$SESSION_USER: sesja blaszaków ma mieć własne konto." ;; esac
missing=''
for cmd in git openssl ssh-keygen adduser ss sudo visudo sshd ssh-keyscan flock curl; do
  command -v "$cmd" >/dev/null || missing="$missing $cmd"
done
[ -z "$missing" ] || die "Brakuje programów:$missing. Zainstaluj: sudo apt install git curl openssl openssh-client adduser iproute2 sudo util-linux"
# Files installed for root must not come from a place another user can write to.
for f in "$SRC" "$SRC/vps-setup.sh" "$SRC/deploy.sh" "$SRC/compose.yml"; do
  [ -e "$f" ] || die "Brakuje $f. Uruchom skrypt z pełnej kopii repo."
  if [ "$(stat -c %u "$f")" != 0 ] || [ -n "$(find "$f" -maxdepth 0 -perm /022)" ]; then
    die "$f musi należeć do roota i nie być zapisywalny dla innych. Sklonuj repo przez sudo do /root/garage-setup."
  fi
done

ram_mb=$(awk '/^MemAvailable:/ {print int($2/1024)}' /proc/meminfo)
disk_mb=$(df -Pm /opt | awk 'NR==2 {print $4}')
if [ "$ram_mb" -lt 700 ]; then warn "Wolny RAM: ${ram_mb} MB, to mało"; else ok "Wolny RAM: ${ram_mb} MB"; fi
if [ "$disk_mb" -lt 3000 ]; then warn "Wolne miejsce: ${disk_mb} MB, potrzeba ok. 3000 MB"; else ok "Wolne miejsce: ${disk_mb} MB"; fi

ip=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -n1 || true)
case "$ip" in
  '' | 10.* | 192.168.* | 172.1[6-9].* | 172.2[0-9].* | 172.3[01].*)
    warn "Nie widzę publicznego IPv4 (${ip:-brak}). Weź adres z panelu VPSDime."
    ip='<PUBLICZNE_IP>'
    ;;
  *) ok "IPv4 serwera: $ip" ;;
esac

sshd -t || die "Obecna konfiguracja sshd ma błąd. Nic nie zmieniam."
sshd_users() { sshd -T | awk '$1 == "allowusers" {for (i = 2; i <= NF; i++) print $i}' | sort -u; }
ssh_port=$(sshd -T | awk '$1 == "port" && !p {p = $2} END {print p}')
[ "$ssh_port" = 22 ] || warn "SSH działa na porcie $ssh_port, a workflow wdrożenia zakłada 22. Zgłoś to w wątku."
[ -z "$(sshd -T | awk '$1 == "allowgroups"')" ] || warn "sshd ma też AllowGroups, które może blokować $DEPLOY_USER."

echo "== 2/6 Konta $DEPLOY_USER i $SESSION_USER"
for u in "$DEPLOY_USER" "$SESSION_USER"; do
  if id "$u" >/dev/null 2>&1; then
    ok "$u już istnieje"
  else
    adduser --disabled-password --gecos "" "$u" >/dev/null
    ok "$u utworzony (bez hasła)"
  fi
done
# "!" means a locked account, which sshd refuses without PAM; "*" = no password, keys allowed.
case "$(getent shadow "$DEPLOY_USER" | cut -d: -f2)" in '!'*) usermod -p '*' "$DEPLOY_USER" ;; esac
case " $(id -nG "$DEPLOY_USER") " in
  *' docker '*)
    gpasswd -d "$DEPLOY_USER" docker >/dev/null
    ok "$DEPLOY_USER usunięty z grupy docker"
    ;;
esac

echo "== 3/6 $APP_DIR (wszystko należy do roota)"
install -d -m 755 -o root -g root "$APP_DIR"
install -d -m 700 -o root -g root "$APP_DIR/backups" "$BACKUP_DIR"
install_file() { # name, mode
  local dst="$APP_DIR/$1"
  if [ -e "$dst" ] && ! cmp -s "$SRC/$1" "$dst"; then
    cp -p "$dst" "$BACKUP_DIR/$1.$STAMP"
    ok "$1 zaktualizowany, poprzedni w $BACKUP_DIR/$1.$STAMP"
  fi
  install -m "$2" -o root -g root "$SRC/$1" "$dst"
}
install_file compose.yml 644
install_file deploy.sh 755
if [ -e "$APP_DIR/.env" ]; then
  ok ".env już istnieje, treść bez zmian"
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
  mv "$tmp" "$APP_DIR/.env"
  ok ".env utworzony, hasło bazy wylosowane"
fi
chown root:root "$APP_DIR/.env"
chmod 600 "$APP_DIR/.env"
app_port=$(sed -n 's/^APP_PORT=//p' "$APP_DIR/.env")

echo "== 4/6 Klucz GitHub Actions: tylko jedno polecenie"
tmp=$(mktemp)
# The trailing "" means: this command, with no arguments at all.
cat > "$tmp" <<RULE
$DEPLOY_USER ALL=(root) NOPASSWD: $APP_DIR/deploy.sh ""
RULE
visudo -cqf "$tmp" || die "Reguła sudoers nie przechodzi visudo. Nic nie instaluję."
install -m 440 -o root -g root "$tmp" "$SUDOERS"
rm -f "$tmp"

install -d -m 700 "$KEY_DIR"
if [ ! -e "$KEY_DIR/id_ed25519.pub" ]; then
  ssh-keygen -q -t ed25519 -N '' -C 'github-actions garage' -f "$KEY_DIR/id_ed25519"
fi
# Home with everything in it belongs to root, so the account cannot lift its own limits.
deploy_home=$(getent passwd "$DEPLOY_USER" | cut -d: -f6)
[ "$deploy_home" = "/home/$DEPLOY_USER" ] || die "Nieoczekiwany katalog domowy $DEPLOY_USER: $deploy_home"
chown -hR root:root "$deploy_home"
chmod 755 "$deploy_home"
install -d -m 755 -o root -g root "$deploy_home/.ssh"
tmp=$(mktemp)
printf 'restrict,command="sudo -n %s/deploy.sh" %s\n' "$APP_DIR" "$(cat "$KEY_DIR/id_ed25519.pub")" > "$tmp"
install -m 644 -o root -g root "$tmp" "$deploy_home/.ssh/authorized_keys"
rm -f "$tmp"
ok "restrict + command=, sudo tylko dla $APP_DIR/deploy.sh"

echo "== 5/6 Kod projektu w $PROJECT_DIR"
if [ -d "$PROJECT_DIR/.git" ]; then
  ok "już pobrany, bez zmian"
elif [ -e "$PROJECT_DIR" ] && [ -n "$(ls -A "$PROJECT_DIR")" ]; then
  die "$PROJECT_DIR istnieje i nie jest pusty. Nic w nim nie zmieniam."
else
  sudo -H -u "$SESSION_USER" git clone -q "https://github.com/$GH_REPO.git" "$PROJECT_DIR"
  ok "pobrany"
fi

echo "== 6/6 AllowUsers w sshd"
# Never aborts the script, so a problem here does not hide the report and the secrets.
# A plain reload is not safe everywhere: on this VPS sshd once died on SIGHUP with
# "Cannot bind any address". So: check first, verify after, and start sshd again on failure.
sshd_failed=0
sshd_answers() { # does a real sshd greet us on its port?
  local host
  for host in 127.0.0.1 ::1 "$ip"; do
    if ssh-keyscan -T 3 -p "$ssh_port" "$host" 2>/dev/null | grep . >/dev/null; then return 0; fi
  done
  return 1
}
sshd_answers_soon() {
  for _ in 1 2 3 4 5; do
    if sshd_answers; then return 0; fi
    sleep 1
  done
  return 1
}
# Prints why a reload would be risky, or nothing when sshd alone owns its port.
sshd_reload_risk() {
  local pid owners
  if systemctl is-active --quiet ssh.socket; then echo "port trzyma ssh.socket"; return; fi
  if ! systemctl is-active --quiet ssh.service; then echo "ssh.service nie działa"; return; fi
  pid=$(systemctl show ssh.service -p MainPID --value)
  owners=$(ss -Hltnp "sport = :$ssh_port" | grep -o 'pid=[0-9]*' | sort -u || true)
  if [ "$owners" != "pid=$pid" ]; then echo "port $ssh_port trzyma też inny proces niż ssh.service"; fi
}
add_allow_user() {
  local before files f matches file backup tmp risk
  before=$(sshd_users)
  if [ -z "$before" ]; then
    warn "sshd nie ma AllowUsers. Nie dodaję go, bo odciąłby pozostałe konta."
    return 0
  elif grep -qx "$DEPLOY_USER" <<<"$before"; then
    ok "$DEPLOY_USER już jest w konfiguracji: $(paste -sd' ' <<<"$before")"
    return 0
  elif ! sshd_answers; then
    warn "sshd nie odpowiada na porcie $ssh_port już teraz. Najpierw napraw SSH, niczego nie zmieniam."
    return 1
  fi
  files=(/etc/ssh/sshd_config)
  for f in /etc/ssh/sshd_config.d/*.conf; do
    if [ -f "$f" ]; then files+=("$f"); fi
  done
  matches=$(grep -liE '^[[:space:]]*AllowUsers[[:space:]=]' "${files[@]}" || true)
  file=${matches%%$'\n'*}
  if [ -z "$file" ]; then
    warn "Nie znalazłem pliku z AllowUsers. sshd bez zmian."
    return 1
  fi
  backup="$BACKUP_DIR/$(basename "$file").$STAMP"
  cp -p "$file" "$backup"
  # Adds one word to the first AllowUsers line; nothing else in the file changes.
  tmp=$(mktemp)
  sed -E "0,/^[[:space:]]*AllowUsers[[:space:]=]/I s/^([[:space:]]*AllowUsers[[:space:]=]+)/\1$DEPLOY_USER /I" "$file" > "$tmp"
  cat "$tmp" > "$file"
  rm -f "$tmp"
  if ! sshd -t || [ "$(sshd_users)" != "$(printf '%s\n%s\n' "$before" "$DEPLOY_USER" | sort -u)" ]; then
    cat "$backup" > "$file"
    warn "Nowa konfiguracja nie przeszła kontroli. Przywróciłem $file, sshd nie był ruszany."
    return 1
  fi
  ok "sshd -t bez błędów, AllowUsers: $(sshd_users | paste -sd' ') (kopia: $backup)"

  risk=$(sshd_reload_risk)
  if [ -n "$risk" ]; then
    warn "Nie przeładowuję sshd: $risk. Zmiana jest zapisana, ale jeszcze nie działa."
    warn "Mając otwarte drugie okno SSH, wykonaj: sudo systemctl restart ssh.service"
    warn "Potem sprawdź logowanie w nowym oknie. Powrót: sudo cp -p $backup $file"
    return 1
  fi
  if systemctl reload ssh.service && sshd_answers_soon; then
    ok "sshd przeładowany i odpowiada na porcie $ssh_port"
    return 0
  fi
  warn "Przeładowanie sshd nie powiodło się. Przywracam $file i uruchamiam sshd ponownie."
  journalctl -u ssh.service -n 15 --no-pager 2>/dev/null || true
  cat "$backup" > "$file"
  systemctl reset-failed ssh.service || true
  systemctl restart ssh.service || true
  if sshd_answers_soon; then
    warn "sshd znów działa ze starą konfiguracją. $DEPLOY_USER nie może się jeszcze logować."
  else
    warn "SSHD NIE ODPOWIADA. NIE ZAMYKAJ OTWARTYCH OKIEN SSH i nie restartuj VPS."
    warn "Sprawdź: sudo sshd -t; sudo systemctl status ssh.service ssh.socket; sudo ss -ltnp"
  fi
  return 1
}
add_allow_user || sshd_failed=1

have() { if command -v "$1" >/dev/null; then echo tak; else echo nie; fi; }
if docker compose version >/dev/null 2>&1 && docker info >/dev/null 2>&1; then docker_state=działa; else docker_state='brak lub nie działa'; fi
dns_ip() { getent ahostsv4 "$1" | awk 'NR==1 {print $1}' || true; }
dns_root=$(dns_ip "$DOMAIN")
dns_www=$(dns_ip "www.$DOMAIN")

cat <<REPORT

===== RAPORT (bez haseł, można wkleić w wątku) =====
RAM wolny: ${ram_mb} MB | dysk wolny: ${disk_mb} MB | port aplikacji: 127.0.0.1:${app_port}
IP: ${ip} | port SSH: ${ssh_port} | AllowUsers: $(sshd_users | paste -sd' ')
DNS ${DOMAIN}: ${dns_root:-brak} | www.${DOMAIN}: ${dns_www:-brak}
Docker: ${docker_state} | nginx: $(have nginx) | certbot: $(have certbot)
Grupy ${DEPLOY_USER}: $(id -nG "$DEPLOY_USER")
===== KONIEC RAPORTU =====

SEKRETY WDROŻENIA (4 sztuki):
https://github.com/${GH_REPO}/settings/secrets/actions

VPS_HOST         ${ip}
VPS_USER         ${DEPLOY_USER}
VPS_KNOWN_HOSTS  $(printf '%s %s' "$ip" "$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)")
VPS_SSH_KEY      cała zawartość pliku: sudo cat ${KEY_DIR}/id_ed25519
                 (nie wklejaj na czacie; po dodaniu sekretu: sudo rm ${KEY_DIR}/id_ed25519)

Nie zamykaj tego połączenia SSH, dopóki nie zalogujesz się w drugim oknie.
Dalej: docs/WDROZENIE.md.
REPORT
if [ "$sshd_failed" = 1 ]; then
  warn "Krok 6 (AllowUsers) nie jest dokończony, szczegóły wyżej. Pozostałe kroki są gotowe."
  exit 1
fi
