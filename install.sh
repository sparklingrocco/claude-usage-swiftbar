#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
#
# Installs the SwiftBar plugin "Claude Usage" in exactly the version $TAG.
# Downloads only the one plugin file and installs it only if the SHA-256
# checksum matches. No automatic update.
# Source: https://github.com/sparklingrocco/claude-usage-swiftbar

set -euo pipefail

TAG="v1.0.5"
PLUGIN_SHA256="281976e4240ac9242b4855644c9126b766930991e838efe88971de566f3609a5"

PLUGIN_NAME="claude-usage.5m.js"
PLUGIN_URL="https://raw.githubusercontent.com/sparklingrocco/claude-usage-swiftbar/${TAG}/${PLUGIN_NAME}"
KEYCHAIN_SERVICE="Claude Code-credentials"

fail() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

# 1. macOS?
if [[ "$(uname -s)" != "Darwin" ]]; then
  fail "This plugin only runs on macOS."
fi

# 2. SwiftBar installed?
if [[ ! -d "/Applications/SwiftBar.app" ]]; then
  fail "SwiftBar is not installed (/Applications/SwiftBar.app is missing). Install it with: brew install --cask swiftbar"
fi

# 3. Plugin folder chosen in SwiftBar?
plugin_dir="$(defaults read com.ameba.SwiftBar PluginDirectory 2>/dev/null || true)"
if [[ -z "$plugin_dir" ]]; then
  fail "No plugin folder is set in SwiftBar yet. Start SwiftBar once, choose a plugin folder and run this script again."
fi
# Replace a leading "~" with the user's home folder
if [[ "$plugin_dir" == \~ ]]; then
  plugin_dir="$HOME"
elif [[ "$plugin_dir" == \~/* ]]; then
  plugin_dir="$HOME/${plugin_dir#\~/}"
fi
if [[ ! -d "$plugin_dir" ]]; then
  fail "The SwiftBar plugin folder does not exist: $plugin_dir"
fi
# If a folder sits at the target name, install would copy the file into it.
target_file="$plugin_dir/$PLUGIN_NAME"
if [[ -d "$target_file" ]]; then
  fail "The plugin folder contains a folder named $PLUGIN_NAME. Rename or remove it and run this script again: $target_file"
fi

# 4. Claude Code signed in?
# Without -w, security prints only the attributes of the entry, never the token.
# The output is discarded, only the existence of the entry matters.
if ! security find-generic-password -s "$KEYCHAIN_SERVICE" >/dev/null 2>&1; then
  fail "No Claude Code login found in the keychain. Install Claude Code (brew install --cask claude-code), run 'claude' in the terminal and sign in with your own account."
fi

# 5. Download the plugin and verify the checksum
tmp_file="$(mktemp -t claude-usage)"
trap 'rm -f "$tmp_file"' EXIT

if ! curl -fsSL -o "$tmp_file" "$PLUGIN_URL"; then
  fail "Download failed: $PLUGIN_URL"
fi
actual_sha256="$(shasum -a 256 "$tmp_file" | awk '{print $1}')"
if [[ "$actual_sha256" != "$PLUGIN_SHA256" ]]; then
  fail "Checksum mismatch, nothing was installed. Expected: $PLUGIN_SHA256, got: $actual_sha256"
fi
echo "Checksum OK."

# 6. Move other files claude-usage*.js to the Trash (do not delete them)
stamp="$(date +%Y%m%d-%H%M%S)"
for old in "$plugin_dir"/claude-usage*.js; do
  [[ -e "$old" ]] || continue                # no match: the pattern stays as plain text
  name="$(basename "$old")"
  [[ "$name" != "$PLUGIN_NAME" ]] || continue  # the target file is replaced below
  target="$HOME/.Trash/${name%.js}_${stamp}.js"
  if ! mv "$old" "$target"; then
    fail "Could not move $old to the Trash."
  fi
  echo "Moved to the Trash: $old (there as ${target##*/})"
done

# 7. Install
install -m 755 "$tmp_file" "$target_file"
xattr -d com.apple.quarantine "$target_file" 2>/dev/null || true
echo "Installed: $target_file ($TAG)"

# 8. Reload SwiftBar
if ! open -g "swiftbar://refreshallplugins"; then
  echo "Note: SwiftBar could not be reloaded automatically. Please start SwiftBar."
fi

echo "Done. On the first run macOS asks for access to the keychain: click \"Always Allow\" (German: \"Immer erlauben\")."
