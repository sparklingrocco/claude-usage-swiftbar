#!/bin/bash
# SPDX-License-Identifier: MIT
#
# Dress rehearsal before a push: install.sh runs unchanged and for real.
# The only difference: the shell function "curl" delivers the local plugin file,
# because the new tag does not exist on the server yet. The plugin folder, the
# keychain check, the checksum, the Trash and SwiftBar are all real.
#
# This CHANGES the real SwiftBar plugin folder. It therefore only runs with
# the argument --install.
#
# Usage: bash tests/rehearsal.sh --install
REPO="$(cd "$(dirname "$0")/.." && pwd)"
LOCAL_PLUGIN="$REPO/claude-usage.5m.js"
REAL_TAG="$(sed -n 's/^TAG="\(.*\)"$/\1/p' "$REPO/install.sh")"

if [ "${1:-}" != "--install" ]; then
  echo "This installs the local plugin ($REAL_TAG) into the real SwiftBar plugin folder."
  echo "Run it again with --install to do so."
  exit 2
fi

curl() {
  local out="" url=""
  while [ $# -gt 0 ]; do
    case "$1" in
      -o) out="$2"; shift 2 ;;
      -*) shift ;;
      *) url="$1"; shift ;;
    esac
  done
  case "$url" in
    https://raw.githubusercontent.com/sparklingrocco/claude-usage-swiftbar/"$REAL_TAG"/claude-usage.5m.js)
      echo "[rehearsal: local file instead of download]"
      cp "$LOCAL_PLUGIN" "$out"
      ;;
    *)
      echo "curl: unexpected address $url" >&2
      return 22
      ;;
  esac
}

# shellcheck disable=SC1090,SC1091
source "$REPO/install.sh"
