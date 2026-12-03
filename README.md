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
curl -fsSL -o "$TMPDIR/claude-usage-install.sh" https://codeberg.org/RoccoGmbH/claude-usage-swiftbar/raw/tag/v1.0.1/install.sh \
  && echo "10112fbb2179af90283a20e9023a44eb243441f27d9f504f3cf7ae56ac6943c4  $TMPDIR/claude-usage-install.sh" | shasum -a 256 -c \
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
| `…/raw/tag/v1.0.1/install.sh` | lädt `install.sh` aus der festen Version v1.0.1, nicht aus einem späteren Stand |
| `&&` | der nächste Befehl läuft nur, wenn der vorherige erfolgreich war |
| `echo "<Prüfsumme>  <Datei>"` | gibt die erwartete Prüfsumme und den Dateinamen aus, getrennt durch zwei Leerzeichen |
| `\|` | gibt diese Ausgabe an `shasum` weiter |
| `shasum -a 256` | rechnet mit dem Verfahren SHA-256 |
| `-c` | vergleicht die Datei mit der übergebenen Prüfsumme und meldet `OK` oder `FAILED`; bei `FAILED` bricht die Kette ab |
| `bash "$TMPDIR/claude-usage-install.sh"` | führt das Installationsskript aus |

`install.sh` macht Folgendes:

1. Es prüft, ob macOS läuft, SwiftBar installiert und ein Plugin-Ordner gewählt ist und ob Claude Code einen Eintrag im Schlüsselbund hat. Dabei liest es kein Token aus.
2. Es lädt `claude-usage.5m.js` aus der Version v1.0.1 und vergleicht die SHA-256-Prüfsumme mit dem Wert, der fest im Skript steht. Bei einer Abweichung bricht es ab und installiert nichts.
3. Andere Dateien `claude-usage*.js` im Plugin-Ordner verschiebt es in den Papierkorb (mit Zeitstempel im Namen) und gibt aus, welche das waren.
4. Es installiert das Plugin und lädt SwiftBar neu.

Es gibt kein automatisches Update. Das Skript lädt nichts außer dieser einen Datei.

## Hinweise

**Schlüsselbund:** Beim ersten Lauf fragt macOS nach Zugriff auf den Schlüsselbund. „Immer erlauben“ klicken. Damit darf das Programm `/usr/bin/security` den Eintrag „Claude Code-credentials“ künftig ohne Rückfrage lesen. Das gilt für jedes Programm, das unter deinem Benutzerkonto `security` aufruft, nicht nur für dieses Plugin. Ohne diese Freigabe würde macOS bei jeder Aktualisierung, also alle 5 Minuten, erneut fragen.

**Token abgelaufen:** Das Token von Claude Code läuft ab und wird nur erneuert, wenn Claude Code benutzt wird. Zeigt das Plugin „Token abgelaufen“, im Terminal kurz `claude` starten.

**Inoffiziell:** Das Plugin nutzt einen internen, nicht dokumentierten Endpunkt von Anthropic. Es kann jederzeit aufhören zu funktionieren. Inoffiziell, kein Produkt von Anthropic.

## Datenschutz

- Das Plugin liest nur dein eigenes Token von Claude Code aus dem macOS-Schlüsselbund.
- Es fragt nur `api.anthropic.com` ab und sendet nichts anderswohin.
- Das Plugin startet `curl` direkt, ohne Shell, und übergibt das Token nur über die Standardeingabe. Es steht daher in keiner Befehlszeile und ist in der Prozessliste nicht sichtbar.
- Texte aus der Antwort von Anthropic werden vor der Anzeige bereinigt, damit sie im Menü keine Befehle oder Links einschleusen können.
- Der Menüpunkt „Nutzungsseite öffnen“ öffnet claude.ai im Browser, aber nur, wenn du ihn anklickst.
- Der Quelltext enthält zusätzlich einen alternativen Weg über claude.ai mit einem Browser-Cookie (`SOURCE = "web"`). In dieser Version ist er abgeschaltet (`SOURCE = "oauth"`).

## Deinstallation

Die Datei `claude-usage.5m.js` aus dem Plugin-Ordner von SwiftBar löschen. Welcher Ordner das ist, zeigt:

```bash
defaults read com.ameba.SwiftBar PluginDirectory
```

## Lizenz

MIT, siehe [LICENSE](LICENSE).
