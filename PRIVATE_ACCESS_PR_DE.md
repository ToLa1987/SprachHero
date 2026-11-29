# Pull-Request-Entwurf

- Titel ? Privaten Zugang und Umzug zu Cloudflare Workers vorbereiten
- Basisbranch `main`
- Entwicklungsbranch `feature/private-access`

## Änderungen

- Gemeinsamer Freischaltcode mit serverseitiger Prüfung, signiertem Cookie und IP-basierter Begrenzung der Versuche.
- Geschützte Auslieferung aller App-Dateien über Cloudflare Workers Static Assets. Version URLs sind in Wrangler deaktiviert.
- Gesamtsicherung und Wiederherstellung aller lokalen Profile und Lernstände. Der erste Commit kann als eigener Pull Request vor der eigentlichen Migration veröffentlicht werden.
- Same-Origin-Vokabeldateien, Cloudflare-PWA-Manifest und Netzwerkprüfung vor dem Offline-Rückfall.
- Einrichtungs-, Migrations- und Widerrufsanleitung in `PRIVATE_ACCESS_SETUP_DE.md`.

## Prüfungen

- Fünf automatisierte Tests für Zugriffskontrolle, Cookie-Ablauf, Widerruf, Rate Limit, Sicherung und Offline-Cache.
- Lokaler Wrangler-Dry-Run und HTTPS-Test. Acht direkte URLs liefern ohne Freischaltung HTTP 401.
- Edge-Test für Formular, persistentes Cookie beim Wiederaufruf, Manifest, Service Worker, Audio-Range, Wiederherstellung eines Profils, Latein-Lernansicht und Offline-Start. Der Browser-Test ?ffnete au?erdem den gefilterten Trainer aus dem Lernpfad und wertete eine Antwort.

## Freigabe und Betrieb

- Vor einem produktiven Merge den geschützten Worker mit den vorgesehenen Secrets aufsetzen und echte Geräte prüfen.
- Die öffentliche GitHub-Pages-App bleibt bis zur abgeschlossenen Datenübertragung in Betrieb. Anschließend Pages unveröffentlichen, das Repository auf Private stellen und die Cloudflare-Git-Verbindung kontrollieren.
- Zentraler Widerruf wirkt beim nächsten Serverkontakt. Bereits lokal vorhandene Kopien und Lernstände können auf Geräten erhalten bleiben.
