#!/bin/bash
# SPDX-License-Identifier: MIT
#
# Runs an install script in a simulated environment. Called by installer-tests.sh.
#
# Usage: installer-harness.sh <script> <value for PluginDirectory> <simulated home folder> [uname] [security exit code] [defaults exit code]
# Environment: LOCAL_PLUGIN (the plugin file to deliver), REAL_TAG (the tag for which the download succeeds)
#
# Shell functions take precedence over programs of the same name. So "defaults"
# returns the test folder, "security" and "uname" can be steered, "open" does
# not really reload SwiftBar, and "curl" delivers the local plugin file, because
# a new tag does not exist on the server before it is pushed.
script="$1"; FAKE_DIR="$2"; export HOME="$3"; FAKE_UNAME="${4:-Darwin}"; SEC_RC="${5:-0}"; DEF_RC="${6:-0}"

defaults() { if [ "$DEF_RC" = 0 ]; then printf '%s\n' "$FAKE_DIR"; fi; return "$DEF_RC"; }
uname() { echo "$FAKE_UNAME"; }
security() { return "$SEC_RC"; }
open() { echo "[open $*]"; }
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
    */raw/tag/"$REAL_TAG"/claude-usage.5m.js) cp "$LOCAL_PLUGIN" "$out" ;;
    *) echo "curl: (22) The requested URL returned error: 404 [simulated]" >&2; return 22 ;;
  esac
}

# shellcheck disable=SC1090
source "$script"
