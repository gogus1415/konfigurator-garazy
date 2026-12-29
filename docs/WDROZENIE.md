# Wdrożenie na VPS

Serwer: VPS z Debianem 13 (LXC), logowanie SSH ograniczone przez `AllowUsers`.

Wdrożenie robi wyłącznie GitHub Actions (`.github/workflows/deploy.yml`), po zielonym CI na `main`:
budowa obrazu → GHCR → SSH na VPS → backup bazy (`pg_dump`) → migracje → `docker compose -p garage up -d`.

## Co może GitHub Actions na serwerze

- Klucz SSH ma w `authorized_keys` opcje `restrict` i `command=`. Uruchamia tylko `/opt/garage/deploy.sh`: bez powłoki, scp i przekierowań portów.
- `garage-deploy` **nie jest w grupie `docker`**. Reguła `/etc/sudoers.d/garage-deploy` pozwala mu uruchomić jako root ten jeden skrypt, bez argumentów.
- Skrypt czyta ze stdin dwie linie: tag obrazu (dokładnie 12 znaków hex) i token GHCR. Adres obrazu jest wpisany na stałe.
- `compose.yml`, `deploy.sh` i `.env` należą do roota. Workflow ich nie wysyła ani nie zmienia. Nowe wersje instalujesz ręcznie (patrz „Aktualizacja plików na serwerze”).
- Aplikacja jest wystawiona tylko na `127.0.0.1:8710` (`APP_PORT`, zakres 8710–8719). Baza nie ma portu na hoście.

## Przygotowanie serwera (ręcznie)

Wszystkie kroki wykonujesz sam, z konta z sudo. Skrypt z kroku 2 niczego nie instaluje z apt.

### 1. Docker

Według [instrukcji Dockera dla Debiana](https://docs.docker.com/engine/install/debian/):

```bash
sudo apt update
sudo apt install ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: $(. /etc/os-release && echo "$VERSION_CODENAME")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt update
sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo docker run --rm hello-world
```

Ostatnie polecenie sprawdza, czy Docker działa w tym kontenerze LXC. VPSDime [podaje](https://vpsdime.com/knowledgebase/48_can-i-run-docker-on-my-vps), że po ich stronie nie trzeba niczego włączać. Jeśli `hello-world` zgłosi błąd uprawnień, zatrzymaj się i napisz do ich wsparcia.

Nikogo nie dodawaj do grupy `docker`, bo daje ona w praktyce uprawnienia roota. Porty publikuj tylko jako `127.0.0.1:port:port`, bo Docker omija większość lokalnych zapór.

### 2. Skrypt przygotowujący

```bash
sudo git clone https://github.com/gogus1415/konfigurator-garazy.git /root/garage-setup
sudo bash /root/garage-setup/infra/vps-setup.sh
```

Skrypt:

- tworzy konto `garage-deploy` (i `blaszaki`, jeśli go nie ma), pliki w `/opt/garage`, regułę sudoers i klucz dla GitHub Actions,
- dopisuje `garage-deploy` do istniejącej linii `AllowUsers`, zachowując pozostałe konta. Sprawdza `sshd -t` i całą listę kont, a po przeładowaniu także to, czy sshd odpowiada. Przy błędzie przywraca plik i uruchamia sshd ponownie. Jeśli portu SSH nie trzyma wyłącznie `ssh.service` (np. działa `ssh.socket`), nie przeładowuje sshd, tylko wypisuje polecenie do ręcznego wykonania,
- nie rusza konta `claude`, usługi `claude-rc` ani nginx.

Kopie zmienionych plików są w `/root/garage-setup-backup`. **Nie zamykaj bieżącego połączenia SSH, dopóki nie zalogujesz się w drugim oknie.**

### 3. Sekrety wdrożenia

[Settings → Secrets and variables → Actions](https://github.com/gogus1415/konfigurator-garazy/settings/secrets/actions):

| Sekret            | Wartość                                        |
| ----------------- | ---------------------------------------------- |
| `VPS_HOST`        | adres serwera                                  |
| `VPS_USER`        | `garage-deploy`                                |
| `VPS_SSH_KEY`     | zawartość `/root/garage-deploy-key/id_ed25519` |
| `VPS_KNOWN_HOSTS` | linia wypisana przez skrypt                    |

Po dodaniu usuń klucz prywatny z serwera: `sudo rm /root/garage-deploy-key/id_ed25519`. Bez sekretów workflow zatrzymuje się z komunikatem i nic nie wdraża.

### 4. nginx i zapora

```bash
sudo apt install nginx
sudo ufw allow 80,443/tcp
sudo ufw status
```

Na VPS działa `ufw`, które domyślnie blokuje ruch przychodzący. Bez otwartego portu 80 certbot nie wyda ani nie odnowi certyfikatu, a bez 443 strona nie działa z zewnątrz. Reguły dla SSH zostają bez zmian. Portów aplikacji (8710–8719) nie otwieraj.

Domyślna strona nginx na porcie 80 jest potrzebna do wydania certyfikatu w kroku 5.

### 5. certbot i blok nginx

Dopiero gdy `zlozgaraz.pl` wskazuje na IP serwera (`getent ahostsv4 zlozgaraz.pl`):

```bash
sudo apt install certbot
sudo certbot certonly --webroot -w /var/www/html -d zlozgaraz.pl --deploy-hook "systemctl reload nginx"
sudo cp /root/garage-setup/infra/nginx/garage.conf /etc/nginx/sites-available/garage.conf
sudo ln -s /etc/nginx/sites-available/garage.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot renew --dry-run
```

Jeśli skrypt wybrał port inny niż 8710, popraw go w `proxy_pass`.

Adres `www` dodajesz osobno, gdy w DNS jest już rekord A dla `www` (`getent ahostsv4 www.zlozgaraz.pl`). Polecenie rozszerza istniejący certyfikat:

```bash
sudo certbot certonly --webroot -w /var/www/html --cert-name zlozgaraz.pl -d zlozgaraz.pl -d www.zlozgaraz.pl --deploy-hook "systemctl reload nginx"
```

### 6. Pierwsze wdrożenie

Actions → „Deploy (VPS)” → Run workflow. Potem na serwerze:

```bash
sudo docker exec garage-app-1 node dist/seed.js        # tenant demo
```

Konto admina (polecenie zapyta o e-mail i hasło; hasło może być dowolne):

```bash
read -rp 'E-mail: ' MAIL && read -rsp 'Haslo: ' NEW_PASSWORD && export NEW_PASSWORD && echo && sudo --preserve-env=NEW_PASSWORD docker exec -e NEW_PASSWORD garage-app-1 node dist/cli.js create-admin "$MAIL"; unset NEW_PASSWORD
```

## Aktualizacja plików na serwerze

Gdy zmieni się `infra/compose.yml` albo `infra/deploy.sh`, obejrzyj różnice i zainstaluj je ręcznie:

```bash
sudo git -C /root/garage-setup fetch
sudo git -C /root/garage-setup diff HEAD origin/main -- infra/
sudo git -C /root/garage-setup merge --ff-only origin/main
sudo bash /root/garage-setup/infra/vps-setup.sh
```

## Adresy po wdrożeniu

- Konfigurator: `https://<domena>/?tenant=demo`
- Panel: `https://<domena>/panel/`
- Skrypt do osadzania: `https://<domena>/embed.js` (instrukcja: `OSADZANIE.md`)

## Kopie zapasowe i przywracanie

Każde wdrożenie zapisuje `/opt/garage/backups/garage-<data>.dump` (format custom, 30 dni). Przywrócenie:

```bash
cd /opt/garage
sudo docker compose -p garage stop app
sudo cat backups/garage-<data>.dump | sudo docker compose -p garage exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists'
sudo docker compose -p garage start app
```

Zdjęcia z zapytań są w wolumenie `garage_uploads` – dołącz go do kopii serwera.

## Wycofanie wersji

Obrazy mają tag skróconego SHA commita. Na serwerze:

```bash
cd /opt/garage && sudo IMAGE_TAG=<poprzedni-sha> docker compose -p garage up -d app
```

Jeśli nowa wersja miała migrację, najpierw przywróć backup sprzed wdrożenia.

## Diagnostyka

```bash
sudo docker compose -p garage ps
sudo docker compose -p garage logs --tail 100 app
curl -s http://127.0.0.1:8710/api/health
```

E-maile: bez `SMTP_HOST` i `SMTP_FROM` aplikacja nie wysyła poczty, tylko zapisuje w logu linię `[mail nie skonfigurowany]`.
