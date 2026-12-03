#!/bin/bash
# SPDX-License-Identifier: MIT
#
# Runs every branch of install.sh in a simulated home folder inside a temporary
# directory. The real plugin folder, the real Trash, the real keychain and
# SwiftBar are not touched, and nothing is downloaded (see installer-harness.sh).
#
# Usage: bash tests/installer-tests.sh
#
# The literal "~/..." values are intended: install.sh has to resolve them itself.
# shellcheck disable=SC2088
set -u
export LC_ALL=C
REPO="$(cd "$(dirname "$0")/.." && pwd)"
H="$REPO/tests/installer-harness.sh"
INSTALL="$REPO/install.sh"
export LOCAL_PLUGIN="$REPO/claude-usage.5m.js"
REAL_TAG="$(sed -n 's/^TAG="\(.*\)"$/\1/p' "$INSTALL")"
export REAL_TAG
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT

total=0; fails=0; current=""; case_fail=0; rc=0

finish() {
  if [ -n "$current" ]; then
    if [ "$case_fail" = 0 ]; then echo "ok    $current"; else fails=$((fails + 1)); fi
  fi
}
bad() {
  echo "FAIL  $current: $1"
  sed 's/^/        /' "$T/out.txt"
  case_fail=1
}
# newhome <name>: a fresh simulated home folder with Trash and plugin folder
newhome() { rm -rf "${T:?}/$1"; mkdir -p "$T/$1/.Trash" "$T/$1/plugins"; h="$T/$1"; }
# run_case <title> <script> <PluginDirectory value> [uname] [security exit code] [defaults exit code]
run_case() {
  finish
  current="$1"; case_fail=0; total=$((total + 1))
  /bin/bash "$H" "$2" "$3" "$h" "${4:-Darwin}" "${5:-0}" "${6:-0}" > "$T/out.txt" 2>&1
  rc=$?
}
exit_is() { [ "$rc" = "$1" ] || bad "exit code $rc instead of $1"; }
says() { grep -qF -- "$1" "$T/out.txt" || bad "missing text: $1"; }
# dir_is <folder> <expected names, each followed by a space>
dir_is() {
  local got
  got="$(find "$1" -mindepth 1 -maxdepth 1 -exec basename {} \; | sort | tr '\n' ' ')"
  [ "$got" = "$2" ] || bad "content of ${1#"$T"/} is [$got] instead of [$2]"
}
# count_is <folder> <number of entries>
count_is() {
  local got
  got="$(find "$1" -mindepth 1 -maxdepth 1 | wc -l | tr -d ' ')"
  [ "$got" = "$2" ] || bad "${1#"$T"/} holds $got entries instead of $2"
}
tmp_count() { find "${TMPDIR%/}" -maxdepth 1 -name 'claude-usage.*' 2>/dev/null | wc -l | tr -d ' '; }

tmp_before="$(tmp_count)"

newhome A; run_case "A not macOS" "$INSTALL" "~/plugins" Linux
exit_is 1; says "This plugin only runs on macOS."

sed 's#/Applications/SwiftBar.app#/Applications/DoesNotExist.app#g' "$INSTALL" > "$T/B.sh"
newhome B; run_case "B SwiftBar missing" "$T/B.sh" "~/plugins"
exit_is 1; says "SwiftBar is not installed"

newhome C; run_case "C no plugin folder set" "$INSTALL" "" Darwin 0 1
exit_is 1; says "No plugin folder is set in SwiftBar yet."

newhome D; run_case "D plugin folder does not exist" "$INSTALL" "~/not-there"
exit_is 1; says "The SwiftBar plugin folder does not exist: $h/not-there"

newhome E; run_case "E no keychain entry" "$INSTALL" "~/plugins" Darwin 1
exit_is 1; says "No Claude Code login found in the keychain."

sed 's/^TAG=.*/TAG="v9.9.9"/' "$INSTALL" > "$T/F.sh"
newhome F; touch "$h/plugins/claude-usage_old.js"
run_case "F download fails" "$T/F.sh" "~/plugins"
exit_is 1; says "Download failed:"; dir_is "$h/plugins" "claude-usage_old.js "; count_is "$h/.Trash" 0

sed 's/^PLUGIN_SHA256=.*/PLUGIN_SHA256="0000000000000000000000000000000000000000000000000000000000000000"/' "$INSTALL" > "$T/G.sh"
newhome G; touch "$h/plugins/claude-usage_old.js"
run_case "G checksum mismatch" "$T/G.sh" "~/plugins"
exit_is 1; says "Checksum mismatch, nothing was installed."; dir_is "$h/plugins" "claude-usage_old.js "; count_is "$h/.Trash" 0

newhome H; touch "$h/plugins/claude-usage_V2.5m.js" "$h/plugins/claude-usage-test.1h.js" "$h/plugins/ping.1s.sh"
run_case "H success with two old files" "$INSTALL" "~/plugins"
exit_is 0; says "Checksum OK."; says "Installed: $h/plugins/claude-usage.5m.js ($REAL_TAG)"; says "[open -g swiftbar://refreshallplugins]"
dir_is "$h/plugins" "claude-usage.5m.js ping.1s.sh "; count_is "$h/.Trash" 2
[ "$(stat -f '%Sp' "$h/plugins/claude-usage.5m.js" 2>/dev/null)" = "-rwxr-xr-x" ] || bad "wrong permissions on the installed file"
cmp -s "$h/plugins/claude-usage.5m.js" "$LOCAL_PLUGIN" || bad "installed file differs from the plugin"

run_case "I second run in the same folder" "$INSTALL" "~/plugins"
exit_is 0; dir_is "$h/plugins" "claude-usage.5m.js ping.1s.sh "; count_is "$h/.Trash" 2

newhome J; rmdir "$h/.Trash"; touch "$h/plugins/claude-usage_old.js"
run_case "J Trash not reachable" "$INSTALL" "~/plugins"
exit_is 1; says "Could not move"; dir_is "$h/plugins" "claude-usage_old.js "

newhome K; mkdir "$h/My Plugins"; touch "$h/My Plugins/claude-usage old.js"
run_case "K spaces in path and file name" "$INSTALL" "~/My Plugins"
exit_is 0; dir_is "$h/My Plugins" "claude-usage.5m.js "; count_is "$h/.Trash" 1

newhome L; mkdir "$h/plugins/claude-usage.5m.js"; touch "$h/plugins/claude-usage_old.js"
run_case "L target name is a folder" "$INSTALL" "~/plugins"
exit_is 1; says "The plugin folder contains a folder named claude-usage.5m.js."
dir_is "$h/plugins" "claude-usage.5m.js claude-usage_old.js "; count_is "$h/plugins/claude-usage.5m.js" 0; count_is "$h/.Trash" 0

newhome N; mkdir "$h/elsewhere"; ln -s "$h/elsewhere" "$h/plugins/claude-usage.5m.js"
run_case "N target name is a link to a folder" "$INSTALL" "~/plugins"
exit_is 1; says "The plugin folder contains a folder named claude-usage.5m.js."; count_is "$h/elsewhere" 0

newhome M; run_case "M absolute path without tilde" "$INSTALL" "$h/plugins"
exit_is 0; dir_is "$h/plugins" "claude-usage.5m.js "

finish
current="temporary files cleaned up"; case_fail=0; total=$((total + 1))
: > "$T/out.txt"
[ "$(tmp_count)" = "$tmp_before" ] || bad "temporary files claude-usage.* were left behind in TMPDIR"
finish

echo
if [ "$fails" = 0 ]; then
  echo "All $total installer cases passed."
else
  echo "$fails of $total installer cases FAILED."
  exit 1
fi
