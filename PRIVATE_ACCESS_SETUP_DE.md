# SprachHero privat betreiben

Cloudflare Workers prüft den gemeinsamen Freischaltcode und stellt erst danach die App, Vokabeldateien, Bilder, Audio und den Service Worker bereit. Lernprofile, Fortschritte und Einstellungen bleiben im jeweiligen Browser. Für die Nutzung braucht niemand ein Konto oder eine E-Mail-Adresse. Für die Einrichtung brauchst du als Administrator ein Cloudflare-Konto und Zugriff auf das GitHub-Repository.

## 1. Vorbereitung

1. Prüfe den Entwicklungsbranch `feature/private-access` und veröffentliche ihn nach dem Review auf GitHub. Lass die laufende Pages-Veröffentlichung während der Tests aktiv.
2. Melde dich bei Cloudflare an oder erstelle ein kostenloses Konto. Öffne **Workers & Pages** und richte bei Aufforderung deine kostenlose `workers.dev`-Subdomain ein. Bleibe bei **Workers Free**.
3. Installiere für die einmalige Einrichtung Git und Node.js. In PowerShell wechselst du in den Projektordner. Die folgenden Befehle verwenden Wrangler 4.169.1. Unter Windows kannst du `npx.cmd` verwenden, falls PowerShell `npx` blockiert.
4. Prüfe, ob du auf dem Entwicklungsbranch bist. Der Build übernimmt ausschließlich von Git erfasste App-Dateien. Neue Bilder, Audio oder Module müssen deshalb mit dem jeweiligen Update in Git aufgenommen werden.

## 2. Worker anlegen und Secrets hinterlegen

1. Melde Wrangler bei Cloudflare an. Wähle bei mehreren Konten das gewünschte kostenlose Konto.

   ```powershell
   npx.cmd --yes wrangler@4.169.1 login
   npx.cmd --yes wrangler@4.169.1 deploy --dry-run
   npx.cmd --yes wrangler@4.169.1 deploy
   ```

   Der erste Deploy legt den Worker `sprachhero-private` an. Bis beide Secrets hinterlegt sind, antwortet er mit HTTP 503. Seine kostenlose Adresse findest du im Deploy-Ergebnis und unter **Workers & Pages → sprachhero-private → Settings → Domains & Routes**.
2. Erzeuge im Passwortmanager zwei unabhängige Zufallswerte. Verwende als **Freischaltcode** mindestens 24 zufällige Zeichen, die sich auf Mobilgeräten gut eingeben oder einfügen lassen. Der Worker akzeptiert 16 bis 128 Zeichen. Für **SESSION_SECRET** brauchst du exakt 64 Hexzeichen (32 Zufallsbytes). Der folgende lokale Befehl zeigt einen solchen Wert an. Führe ihn in einem privaten Terminal aus.

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

3. Öffne im Worker **Settings → Variables and Secrets → Add**. Hinterlege nacheinander `ACCESS_CODE` und `SESSION_SECRET` jeweils mit Typ **Secret**. Speichere und deploye die Änderung. Alternativ kannst du die Secrets per Wrangler eingeben. Die Werte werden abgefragt. Der Freischaltcode gehört ausschließlich in das Worker-Secret und in deine geschützte Verwaltung. Gib den Sitzungsschlüssel niemals an die Nutzer weiter.

   ```powershell
   npx.cmd --yes wrangler@4.169.1 secret put ACCESS_CODE
   npx.cmd --yes wrangler@4.169.1 secret put SESSION_SECRET
   ```

4. Prüfe unter **Domains & Routes**, dass nur die gewünschte `workers.dev`-Adresse aktiv ist. **Version URLs** müssen deaktiviert sein. Die Projektkonfiguration setzt dafür `preview_urls = false`. Entferne gegebenenfalls ältere zusätzliche Routen oder Domains des Workers und kontrolliere, ob aus früheren Experimenten ein separates Pages- oder Worker-Projekt öffentliche App-Dateien ausliefert. Die alte produktive GitHub-Pages-Seite bleibt bis zur Migration aktiv.

## 3. Automatische Updates aus GitHub

1. Öffne den vorhandenen Worker und verbinde unter **Settings → Build** das GitHub-Repository mit **Workers Builds**. Genehmige die GitHub-App für das SprachHero-Repository. Die Verbindung unterstützt ein privates Repository, solange die GitHub-App Zugriff darauf hat.
2. Verwende für den Pilotbetrieb als Produktionsbranch `feature/private-access`. Setze das Stammverzeichnis auf den Repository-Stamm. Lass das separate Feld **Build command** leer. Der Deploy-Befehl führt den Build aus `wrangler.toml` automatisch aus. Trage als **Deploy command** `npx --yes wrangler@4.169.1 deploy` ein.
3. Deaktiviere **Preview builds** bzw. Builds für Nicht-Produktionsbranches. Kontrolliere nach dem ersten automatischen Build unter **Deployments** den erfolgreichen Deploy und teste die Adresse erneut in einem frischen Browserprofil.
4. Nach Review und Freigabe für die Umstellung kannst du nach dem Merge `main` als Produktionsbranch auswählen. Künftige Pushes auf diesen Branch veröffentlichen automatisch. Hinterlegte Zugriffsdaten gehören in **Variables and Secrets** des Workers. Der Build braucht diese Werte nicht.
5. Verwende auf dieser Adresse künftig ausschließlich die Cloudflare-Bereitstellung mit der vorhandenen Assets-Konfiguration. `run_worker_first = true` muss für alle Routen gelten.

Quellen für die Einrichtung. [Git-Integration](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/) · [Build-Branches](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) · [Secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Static Assets](https://developers.cloudflare.com/workers/static-assets/binding/) · [Version URLs](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/)

## 4. Lernfortschritte übertragen

Die Adressen haben getrennte Browser-Speicher. Exportiere deshalb vor dem Abschalten von GitHub Pages aus jedem alten Browserprofil und jeder alten Home-Bildschirm-App, in denen eigenständige Lernstände liegen.

1. Die alte Pages-Version muss zuerst die Funktion **Gesamtsicherung und Gerätewechsel** erhalten. Dafür kann nach Freigabe der erste Commit dieses Entwicklungsbranches mit der Gesamtsicherung separat über einen Pull Request in den tatsächlichen Pages-Quellbranch übernommen werden. Prüfe den Branch und Ordner unter **GitHub → Settings → Pages**. Alternativ reicht ein späterer vollständiger Merge, sofern Pages daraufhin diese Version ausliefert. Für diesen Zwischenschritt bleibt Pages öffentlich.
2. Öffne die bisherige SprachHero-Adresse im selben Browser oder in der bisherigen Home-Bildschirm-App. Lade die Seite online neu. Falls der Bereich noch fehlt, schließe die App und öffne sie erneut, damit der neue Service Worker übernommen wird.
3. Öffne auf der Profilübersicht **Gesamtsicherung und Gerätewechsel → Gesamtsicherung herunterladen**. Diese JSON-Datei enthält alle lokalen Profile dieses Browser-Speichers samt Lernständen, Einstellungen, Story-Daten und lokal gespeicherten Vokabeldaten. Sie enthält keine Freischaltung. Bewahre sie wie persönliche Daten auf. Die JSON-Datei ist lesbar und wird beim Export und Import nur lokal verarbeitet.
4. Öffne die neue HTTPS-Adresse und gib den Freischaltcode ein. Importiere **vor dem Anlegen eines Profils oder Ändern von Einstellungen** über **Gesamtsicherung einspielen**. Verwende ausschließlich eigene, vertrauenswürdige Sicherungsdateien. Der Import stoppt bei abweichenden vorhandenen Zielwerten. Verwende in diesem Fall ein frisches Browserprofil oder übertrage gezielt ein einzelnes Profil mit der bisherigen Profilsicherung in den Einstellungen. Einzelsicherungen decken nur das jeweilige Profil ab.
5. Prüfe Profile, XP, Lernpfad, Story, Sprache und Einstellungen. Bewahre die alte Installation und die Sicherung auf, bis alles übernommen wurde. Cache Storage mit App-Dateien und Audio wird beim normalen Betrieb an der neuen Adresse neu aufgebaut. Im Projekt wird kein IndexedDB-Speicher für Lernstände verwendet.
6. Installiere die App bei Bedarf erneut. Je nach Plattform kann die Home-Bildschirm-App einen eigenen Speicher verwenden und den Code oder Import noch einmal benötigen. Öffne in diesem Fall die neue installierte App und spiele dieselbe Datei dort ein.

## 5. Geräte und Zugriff prüfen

1. Öffne die Worker-Adresse in einem frischen Browserprofil. Prüfe, dass die Startseite die Freischaltmaske zeigt und ein falscher Code abgewiesen wird.
2. Rufe ohne Cookie direkt `/index.html`, `/app.js`, `/manifest.json`, `/service-worker.js`, `/data/sprachhero_la.csv`, `/assets/hero.png` und `/assets/sfx/levelup.wav` auf. Erwartet ist HTTP 401. Bei direkter Navigation kann der Browser die Freischaltmaske anzeigen.
3. Gib den richtigen Code ein. Schließe den Browser und öffne ihn erneut. Prüfe, dass die App im selben Profil ohne neue Eingabe startet. Ein anderes Browserprofil braucht den Code erneut.
4. Teste auf iPhone und iPad mit Safari über **Teilen → Zum Home-Bildschirm**, auf Android über **App installieren** bzw. **Zum Startbildschirm hinzufügen** und auf Windows mit Edge oder Chrome über das Installationsmenü. Prüfe Profilwahl, Vokabeln, Trainer, Story, Lernpfad und Audio inklusive Latein.
5. Öffne die App nach der Installation zunächst online. Trenne danach das Netz und prüfe im Flugmodus die App und bereits verwendete Lerninhalte. Stelle das Netz wieder her und teste nach einem Widerruf, dass die nächste Online-Navigation den Code verlangt.
6. Prüfe in Cloudflare, dass keine Version URLs, Preview-Builds oder zusätzlichen öffentlichen Ursprünge aktiv sind.

## 6. Erst nach erfolgreicher Migration GitHub Pages deaktivieren

1. Warte, bis die betroffenen Nutzer die neue Adresse getestet und ihre Daten gesichert oder übertragen haben.
2. Öffne auf GitHub **Settings → Pages** und wähle **Unpublish site**. Entferne danach die Veröffentlichungsquelle, soweit GitHub diese Einstellung anbietet. Falls ein Pages-Workflow verwendet wird, deaktiviere ausschließlich dessen Veröffentlichungsworkflow. Prüfe von einem frischen Browser aus auch alte direkte Datei-URLs.
3. Ändere in **Settings → General → Danger Zone → Change repository visibility** die Sichtbarkeit auf **Private**. Bestätige die Änderung auf GitHub.
4. Prüfe, dass die Cloudflare-GitHub-App weiterhin Zugriff hat, GitHub die Dateien abgemeldeten Besuchern nicht liefert und der Worker nach einem regulären Update weiterhin korrekt schützt. Bereits öffentliche Kopien, Forks, Downloads und Caches können unabhängig davon weiterbestehen.

[GitHub Pages unveröffentlichen](https://docs.github.com/en/pages/getting-started-with-github-pages/unpublishing-a-github-pages-site) · [Repository-Sichtbarkeit ändern](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility)

## 7. Freischaltcode ändern und Berechtigungen widerrufen

- **Code ändern:** Lege unter **Variables and Secrets** einen neuen Wert für `ACCESS_CODE` fest und deploye ihn. Durch die Codeänderung verlieren alle bisherigen Cookies ihre Gültigkeit. Verteile den neuen Code nur an die weiterhin berechtigten Personen.
- **Alle Berechtigungen widerrufen:** Ersetze `SESSION_SECRET` durch einen neuen unabhängigen Zufallswert und deploye ihn. Wenn jemand den bisherigen Code weiterhin kennt und ausgeschlossen werden soll, ändere auch `ACCESS_CODE`.
- Verwende nach einer Rotation keine früheren Secret-Werte und prüfe bei einem Rollback, dass die aktuell gewünschten Secrets aktiv sind. Ein älterer Worker-Stand kann alte Secrets und damit frühere Freischaltungen reaktivieren.
- Das Cookie gilt höchstens 400 Tage ab Freischaltung. Browser können es früher löschen oder je nach Betriebsmodus anders speichern. Nach Ablauf, Bereinigung oder Wechsel des Browserprofils wird der Code online erneut abgefragt. Der Worker speichert keine Liste einzelner Geräte. Ein gezielter Widerruf für nur ein Gerät erfordert ein anderes Modell.

### Was nach einem Widerruf offline verfügbar bleibt

Ein Gerät ohne Netzwerk kann den Widerruf erst beim nächsten Serverkontakt feststellen. Bereits zwischengespeicherte App-Oberflächen, Vokabeldateien, Bilder, Story-Dateien und vollständig geladene Audiodateien können offline weiter verfügbar sein. Der private Service Worker geht für App-Dateien zuerst ans Netz und löscht seinen App-Cache nach einer HTTP-401-Antwort. Eine bereits geöffnete Oberfläche, geladene JavaScript-Module, Browser- oder Systemspeicher, LocalStorage samt Vokabelcache sowie manuell gespeicherte Dateien können weiterbestehen. Das Löschen der Website-Daten und der alten Installation wirkt nur auf dem jeweiligen Gerät. Berechtigte Personen können ausgelieferte Frontend-Dateien und Inhalte kopieren oder den gemeinsamen Code weitergeben.

## 8. Probleme, Wiederherstellung und Kosten

- **HTTP 503:** Kontrolliere beide Worker-Secrets, ihre Schreibweise und das aktive Deployment. Der Code muss 16 bis 128 Zeichen und der Sitzungsschlüssel 64 Hexzeichen haben.
- **HTTP 429 beim Freischalten:** Warte etwa eine Minute. Die IP-basierte Begrenzung liegt bei acht Versuchen pro 60 Sekunden je Cloudflare-Standort und arbeitet näherungsweise. Geräte hinter einer gemeinsamen IP teilen sich das Limit. Die Begrenzung ist kein globaler Zähler gegen verteilte Versuche. Nutze einen zufällig erzeugten Code.
- **Fehlende Dateien/Build-Fehler:** Öffne das Build-Log. Prüfe, ob das Repository als Git-Checkout vorliegt, neue App-Dateien eingecheckt sind und `wrangler.toml` im Projektstamm erkannt wird. Verwende den Deploy-Befehl aus Abschnitt 3.
- **Fehlerhaftes Update:** Bevorzuge einen Revert im Produktionsbranch, damit der nächste Build die vorherige App-Fassung mit der aktuellen Worker-Konfiguration veröffentlicht. Für einen Dashboard-Rollback gilt der Secret-Hinweis in Abschnitt 7. Lass GitHub Pages nach dem Umstieg deaktiviert, wenn die Lerninhalte privat bleiben sollen.
- **Sicherung fehlt:** Öffne die alte Adresse oder alte Installation nach Möglichkeit im ursprünglichen Browserprofil und lösche ihre Website-Daten nicht. Eine abgeschaltete Pages-URL lässt sich nur unter Abwägung der öffentlichen Erreichbarkeit wieder veröffentlichen. Halte Sicherungen vor dem Wechsel bereit.
- **Kosten:** Erwartet sind 0 € innerhalb von Workers Free. Derzeit stehen 100.000 Worker-Aufrufe pro Tag, 3.000 Build-Minuten pro Monat und 20.000 statische Dateien pro Version bereit. Da die Zugangskontrolle immer zuerst läuft, zählt auch jeder Online-Aufruf eines Assets zum Worker-Kontingent. Beim Erreichen des Limits liefert Cloudflare HTTP 429. Der Worker verwendet keine separate Datenbank und keine eigene Domain.

[Worker-Limits](https://developers.cloudflare.com/workers/platform/limits/) · [Static Assets und Abrechnung](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [Build-Limits](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/) · [Rate Limit](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)

## Für Entwickler

`worker/index.mjs` kapselt Prüfung, Cookie und Assets-Weiterleitung, `worker/unlock-page.mjs` enthält die Freischaltmaske. Für eine andere Web-App kannst du Worker-Name, Cookie-Name, HMAC-Kontext, Rate-Limit-Namespace und Oberfläche anpassen. Verwende für jede App eigene Secrets. Die App-Dateien kommen aus dem Verzeichnis, das in `wrangler.toml` unter `assets.directory` steht. API-Routen können hinter der bereits vorhandenen Sitzungsprüfung ergänzt werden.

```powershell
node --test scripts/private-access.test.mjs
npx.cmd --yes wrangler@4.169.1 deploy --dry-run
```

Für einen lokalen Browser-Test lege zwei ausschließlich temporäre Testwerte in der Git-ignorierten Datei `.dev.vars` ab und starte `npx.cmd --yes wrangler@4.169.1 dev --local-protocol https`. Verwende beim Testen durchgehend denselben Loopback-Host und HTTPS. `.dev.vars` darf keine Produktionswerte enthalten.
