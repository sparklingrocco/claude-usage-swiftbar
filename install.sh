#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
#
# Installiert das SwiftBar-Plugin "Claude Usage" in genau der Version $TAG.
# Lädt nur die eine Plugin-Datei und installiert sie nur, wenn die
# SHA-256-Prüfsumme stimmt. Kein automatisches Update.
# Quelle: https://codeberg.org/RoccoGmbH/claude-usage-swiftbar

set -euo pipefail

TAG="v1.0.3"
PLUGIN_SHA256="985181d8ac7cafc65888236e0bd4175a6bab46e2118a58d42756ab1768e07f22"

PLUGIN_NAME="claude-usage.5m.js"
PLUGIN_URL="https://codeberg.org/RoccoGmbH/claude-usage-swiftbar/raw/tag/${TAG}/${PLUGIN_NAME}"
KEYCHAIN_SERVICE="Claude Code-credentials"

fail() {
  printf 'Fehler: %s\n' "$*" >&2
  exit 1
}

# 1. macOS?
if [[ "$(uname -s)" != "Darwin" ]]; then
  fail "Dieses Plugin läuft nur auf macOS."
fi

# 2. SwiftBar installiert?
if [[ ! -d "/Applications/SwiftBar.app" ]]; then
  fail "SwiftBar ist nicht installiert (/Applications/SwiftBar.app fehlt). Installieren mit: brew install --cask swiftbar"
fi

# 3. Plugin-Ordner in SwiftBar gewählt?
plugin_dir="$(defaults read com.ameba.SwiftBar PluginDirectory 2>/dev/null || true)"
if [[ -z "$plugin_dir" ]]; then
  fail "In SwiftBar ist noch kein Plugin-Ordner gewählt. SwiftBar einmal starten, einen Plugin-Ordner wählen und dieses Skript erneut ausführen."
fi
# Ein "~" am Anfang durch den eigenen Benutzerordner ersetzen
if [[ "$plugin_dir" == \~ ]]; then
  plugin_dir="$HOME"
elif [[ "$plugin_dir" == \~/* ]]; then
  plugin_dir="$HOME/${plugin_dir#\~/}"
fi
if [[ ! -d "$plugin_dir" ]]; then
  fail "Der Plugin-Ordner von SwiftBar existiert nicht: $plugin_dir"
fi
# Liegt am Zielnamen ein Ordner, würde install die Datei dort hineinkopieren.
target_file="$plugin_dir/$PLUGIN_NAME"
if [[ -d "$target_file" ]]; then
  fail "Im Plugin-Ordner liegt ein Ordner mit dem Namen $PLUGIN_NAME. Bitte umbenennen oder entfernen und dieses Skript erneut ausführen: $target_file"
fi

# 4. Claude Code angemeldet?
# Ohne -w gibt security nur die Eigenschaften des Eintrags aus, nie das Token.
# Die Ausgabe wird verworfen, es zählt nur, ob der Eintrag existiert.
if ! security find-generic-password -s "$KEYCHAIN_SERVICE" >/dev/null 2>&1; then
  fail "Kein Claude-Code-Login im Schlüsselbund gefunden. Claude Code installieren (brew install --cask claude-code), im Terminal 'claude' starten und mit dem eigenen Konto anmelden."
fi

# 5. Plugin laden und Prüfsumme kontrollieren
tmp_file="$(mktemp -t claude-usage)"
trap 'rm -f "$tmp_file"' EXIT

if ! curl -fsSL -o "$tmp_file" "$PLUGIN_URL"; then
  fail "Download fehlgeschlagen: $PLUGIN_URL"
fi
actual_sha256="$(shasum -a 256 "$tmp_file" | awk '{print $1}')"
if [[ "$actual_sha256" != "$PLUGIN_SHA256" ]]; then
  fail "Prüfsumme stimmt nicht, es wurde nichts installiert. Erwartet: $PLUGIN_SHA256, erhalten: $actual_sha256"
fi
echo "Prüfsumme in Ordnung."

# 6. Andere Dateien claude-usage*.js in den Papierkorb verschieben (nicht löschen)
stamp="$(date +%Y%m%d-%H%M%S)"
for old in "$plugin_dir"/claude-usage*.js; do
  [[ -e "$old" ]] || continue                # kein Treffer: Muster bleibt als Text stehen
  name="$(basename "$old")"
  [[ "$name" != "$PLUGIN_NAME" ]] || continue  # die Zieldatei wird gleich ersetzt
  target="$HOME/.Trash/${name%.js}_${stamp}.js"
  if ! mv "$old" "$target"; then
    fail "Konnte $old nicht in den Papierkorb verschieben."
  fi
  echo "In den Papierkorb verschoben: $old (dort als ${target##*/})"
done

# 7. Installieren
install -m 755 "$tmp_file" "$target_file"
xattr -d com.apple.quarantine "$target_file" 2>/dev/null || true
echo "Installiert: $target_file ($TAG)"

# 8. SwiftBar neu laden
if ! open -g "swiftbar://refreshallplugins"; then
  echo "Hinweis: SwiftBar ließ sich nicht automatisch neu laden. Bitte SwiftBar starten."
fi

echo "Fertig. Beim ersten Lauf fragt macOS nach Zugriff auf den Schlüsselbund: \"Immer erlauben\" (englisch \"Always Allow\") klicken."
