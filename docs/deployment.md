# Deployment

Die App läuft als Docker-Compose-Stack auf einem eigenen Server in Deutschland: PostgreSQL, ein einmaliger Migrationslauf, die Web-App und Caddy für HTTPS (Zertifikat von Let's Encrypt, automatisch).

## Einmalig: Server einrichten

1. Server mieten, z. B. Hetzner Cloud CX22 (2 vCPU, 4 GB RAM), Standort Nürnberg oder Falkenstein, Ubuntu 24.04.
2. Den AV-Vertrag (Auftragsverarbeitung) beim Hoster abschließen, das ist für die DSGVO nötig.
3. Bei deinem Domain-Anbieter einen A-Eintrag anlegen, z. B. `app.deinedomain.de` → IP des Servers.
4. Auf dem Server Docker installieren:
   ```bash
   curl -fsSL https://get.docker.com | sh
   ```
5. Firewall: nur Port 22, 80 und 443 öffnen.

## App starten

```bash
git clone https://github.com/Visarmurseli/kleingewerbe-os-showcase.git
cd kleingewerbe-os-showcase
cp deploy/.env.example deploy/.env
# deploy/.env ausfüllen: DOMAIN, POSTGRES_PASSWORD und BETTER_AUTH_SECRET
# (für die beiden Geheimnisse jeweils: openssl rand -base64 32)
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up -d --build
```

Danach ist die App unter `https://DOMAIN` erreichbar. Das erste Konto über **Registrieren** anlegen und direkt unter **Sicherheit** die Zwei-Faktor-Anmeldung einschalten. Danach ist die Registrierung zu; für ein weiteres Konto `KOS_REGISTRIERUNG=offen` in `deploy/.env` setzen und neu starten.

## Update einspielen

```bash
git pull
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env pull db caddy
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env build --pull
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up -d
```

`pull` und `build --pull` holen neue Versionen von PostgreSQL, Caddy und Node mit ihren Sicherheitsupdates; ohne sie baut Docker immer auf dem beim ersten Start geladenen Stand.

Neue Datenbank-Migrationen laufen dabei automatisch vor dem Start der Web-App.

## Datensicherung

Rechnungen und Buchungen müssen 8 bis 10 Jahre aufbewahrt werden. Mindestens täglich sichern und die Sicherung an einem zweiten Ort ablegen (z. B. Hetzner Storage Box):

```bash
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env exec -T db \
  pg_dump -U kos -d kos -Fc > backup-$(date +%F).dump
```

Als Cronjob, z. B. `0 3 * * *`. Wiederherstellen mit `pg_restore -U kos -d kos --clean backup-DATUM.dump`.
