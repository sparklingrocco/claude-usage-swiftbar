# Claude Usage für SwiftBar

Plugin für [SwiftBar](https://github.com/swiftbar/SwiftBar) auf macOS. Es zeigt die Nutzungslimits deines Claude-Kontos in der Menüleiste an und verwendet dafür das Login von Claude Code.

Inoffizielles Projekt der Rocco GmbH. Kein Produkt von Anthropic.

## Was das Plugin anzeigt

In der Menüleiste stehen drei Prozentwerte, zum Beispiel `42% · 63% · 18%`:

1. Session (5-Stunden-Fenster)
2. Woche, alle Modelle
3. Woche, Fable

Ab 75 % wird die Anzeige orange, ab 90 % rot.

Ein Klick öffnet das Menü mit allen Limits, jeweils mit Balken und Zeit bis zum Reset, dazu einen Link zur Nutzungsseite auf claude.ai und „Aktualisieren“. Ohne Klick aktualisiert sich das Plugin alle 5 Minuten.

## Voraussetzungen

1. SwiftBar installieren:

   ```bash
   brew install --cask swiftbar
   ```

   SwiftBar einmal starten und einen Plugin-Ordner wählen.

2. Claude Code installieren:

   ```bash
   brew install --cask claude-code
   ```

   Claude Code starten (im Terminal `claude`) und mit dem eigenen Konto anmelden.

## Installation

```bash
curl -fsSL -o "$TMPDIR/claude-usage-install.sh" https://codeberg.org/RoccoGmbH/claude-usage-swiftbar/raw/tag/v1.0.3/install.sh \
  && echo "bd1c44d3c64dfbf230618dd6f259b9af08c2f9d85cc7845fb84a373b74371b02  $TMPDIR/claude-usage-install.sh" | shasum -a 256 -c \
  && bash "$TMPDIR/claude-usage-install.sh"
```

Was die einzelnen Teile bewirken:

| Teil | Bedeutung |
|---|---|
| `curl` | lädt eine Datei aus dem Internet |
| `-f` | bricht bei einem HTTP-Fehler ab, statt eine Fehlerseite zu speichern |
| `-s` | keine Fortschrittsanzeige |
| `-S` | zeigt Fehlermeldungen trotz `-s` an |
| `-L` | folgt Weiterleitungen |
| `-o "$TMPDIR/claude-usage-install.sh"` | speichert die Datei unter diesem Namen; `$TMPDIR` ist der temporäre Ordner, den macOS jedem Benutzer einzeln anlegt und auf den nur dieser Benutzer zugreifen kann |
| `…/raw/tag/v1.0.3/install.sh` | lädt `install.sh` aus der festen Version v1.0.3, nicht aus einem späteren Stand |
| `&&` | der nächste Befehl läuft nur, wenn der vorherige erfolgreich war |
| `echo "<Prüfsumme>  <Datei>"` | gibt die erwartete Prüfsumme und den Dateinamen aus, getrennt durch zwei Leerzeichen |
| `\|` | gibt diese Ausgabe an `shasum` weiter |
| `shasum -a 256` | rechnet mit dem Verfahren SHA-256 |
| `-c` | vergleicht die Datei mit der übergebenen Prüfsumme und meldet `OK` oder `FAILED`; bei `FAILED` bricht die Kette ab |
| `bash "$TMPDIR/claude-usage-install.sh"` | führt das Installationsskript aus |

`install.sh` macht Folgendes:

1. Es prüft, ob macOS läuft, SwiftBar installiert und ein Plugin-Ordner gewählt ist und ob Claude Code einen Eintrag im Schlüsselbund hat. Dabei liest es kein Token aus.
2. Es lädt `claude-usage.5m.js` aus der Version v1.0.3 und vergleicht die SHA-256-Prüfsumme mit dem Wert, der fest im Skript steht. Bei einer Abweichung bricht es ab und installiert nichts.
3. Andere Dateien `claude-usage*.js` im Plugin-Ordner verschiebt es in den Papierkorb (mit Zeitstempel im Namen) und gibt aus, welche das waren.
4. Es installiert das Plugin und lädt SwiftBar neu.

Es gibt kein automatisches Update. Das Skript lädt nichts außer dieser einen Datei.

## Hinweise

**Schlüsselbund:** Beim ersten Lauf fragt macOS nach Zugriff auf den Schlüsselbund. „Immer erlauben“ klicken, auf einem englisch eingestellten macOS heißt die Schaltfläche „Always Allow“. Damit darf das Programm `/usr/bin/security` den Eintrag „Claude Code-credentials“ künftig ohne Rückfrage lesen. Das gilt für jedes Programm, das unter deinem Benutzerkonto `security` aufruft, nicht nur für dieses Plugin. Ohne diese Freigabe würde macOS bei jeder Aktualisierung, also alle 5 Minuten, erneut fragen.

**Token abgelaufen:** Das Token von Claude Code läuft ab und wird nur erneuert, wenn Claude Code benutzt wird. Zeigt das Plugin „Token abgelaufen“, im Terminal kurz `claude` starten.

**Zu viele Anfragen:** Anthropic begrenzt, wie oft die Limits abgefragt werden dürfen. Wer mehrmals kurz hintereinander auf „Aktualisieren“ klickt, sieht „zu viele Anfragen“. Nach einigen Minuten funktioniert der Abruf wieder von selbst.

**Inoffiziell:** Das Plugin nutzt einen internen, nicht dokumentierten Endpunkt von Anthropic. Es kann jederzeit aufhören zu funktionieren. Inoffiziell, kein Produkt von Anthropic.

**Nutzungsbedingungen:** Das Plugin verwendet das Anmelde-Token von Claude Code außerhalb von Claude Code. Ob Anthropic das erlaubt, ist nicht geklärt. Die Nutzung geschieht auf eigene Verantwortung.

## Datenschutz

- Das Plugin liest nur dein eigenes Token von Claude Code aus dem macOS-Schlüsselbund.
- Es fragt nur `api.anthropic.com` ab und sendet nichts anderswohin.
- Das Plugin startet `security` und `curl` direkt, ohne Shell, und übergibt das Token nur über die Standardeingabe. Es steht daher in keiner Befehlszeile und ist in der Prozessliste nicht sichtbar.
- `curl` läuft mit dem Schalter `-q` und ignoriert damit eine persönliche `~/.curlrc`.
- Texte aus der Antwort von Anthropic werden vor der Anzeige bereinigt, damit sie im Menü keine Befehle oder Links einschleusen können.
- Der Menüpunkt „Nutzungsseite öffnen“ öffnet claude.ai im Browser, aber nur, wenn du ihn anklickst.

## Versionen

Zum Aktualisieren den Befehl aus dem Abschnitt „Installation“ erneut ausführen. Welche Version installiert ist, steht oben in der Datei `claude-usage.5m.js` im Plugin-Ordner (Zeile `xbar.version`).

- **v1.0.3:** Die Hinweise zum Schlüsselbund-Dialog nennen zusätzlich die englische Beschriftung „Always Allow“. Sonst unverändert gegenüber v1.0.2.
- **v1.0.2:** Verständliche Fehlermeldungen auf Deutsch. `curl` ignoriert eine persönliche `~/.curlrc`. Der Abrufweg über einen Browser-Cookie ist aus dem Quelltext entfernt, er war schon vorher abgeschaltet. Die Reset-Uhrzeit springt nicht mehr zwischen zwei Minuten. Der Installer bricht ab, wenn am Zielnamen ein Ordner liegt.
- **v1.0.1:** Sicherheitskorrektur. Das Token steht beim Abruf nicht mehr in der Prozessliste. Texte aus der Antwort von Anthropic werden bereinigt.
- **v1.0.0:** Erste Version. Bitte nicht mehr verwenden: Das Token war während jedes Abrufs kurz in der Prozessliste des Macs sichtbar.

## Deinstallation

Die Datei `claude-usage.5m.js` aus dem Plugin-Ordner von SwiftBar löschen. Welcher Ordner das ist, zeigt:

```bash
defaults read com.ameba.SwiftBar PluginDirectory
```

## Lizenz

MIT, siehe [LICENSE](LICENSE).
