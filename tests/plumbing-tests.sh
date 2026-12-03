#!/bin/bash
# SPDX-License-Identifier: MIT
#
# Two tests of the real program calls, without Anthropic and without the real token:
#
#  A) Is the token visible in the process list? curl runs against a local port
#     that never answers, so there is time to poll. The token is a placeholder.
#     Control: the code of v1.0.0, where the placeholder must be visible.
#     A test whose control does not fire proves nothing.
#
#  B) Is ~/.curlrc honoured? curl reads a local file (file://). A test .curlrc
#     would redirect the output into a marker file.
#     Control: the code of v1.0.1, which did honour it.
#
# Needs the git tags v1.0.0 and v1.0.1 and a free local port 18443.
#
# Usage: bash tests/plumbing-tests.sh
set -u
REPO="$(cd "$(dirname "$0")/.." && pwd)"
PLUGIN="$REPO/claude-usage.5m.js"
T="$(mktemp -d)"
PORT=18443
PAT='[P]LACEHOLDER-NOT-A-TOKEN'   # the brackets keep grep from finding itself
ncpid=""
cleanup() {
  if [ -n "$ncpid" ]; then kill "$ncpid" 2>/dev/null; fi
  rm -rf "$T"
}
trap cleanup EXIT
mkdir -p "$T/curlhome"
fails=0

CRED='JSON.stringify({claudeAiOauth:{accessToken:"PLACEHOLDER-NOT-A-TOKEN-4711", expiresAt: Date.now()+3600000}})'

# Test copies: swap the address, shorten the timeout to 4 seconds, use the placeholder token
make_new() { # <target file> <address>
  sed -e "s#https://api.anthropic.com/api/oauth/usage#$2#" -e 's/"--max-time", "15"/"--max-time", "4"/' "$PLUGIN" > "$1"
  printf '\nfunction readKeychain(){ return {code:0, out: %s, err:""}; }\n' "$CRED" >> "$1"
}
make_old() { # <tag> <target file> <address>
  git -C "$REPO" show "$1:claude-usage.5m.js" \
    | sed -e "s#https://api.anthropic.com/api/oauth/usage#$3#" -e 's/--max-time 15/--max-time 4/' -e 's/"--max-time", "15"/"--max-time", "4"/' > "$2"
  printf '\nfunction keychain(){ return %s; }\n' "$CRED" >> "$2"
}

# poll <script>: runs it against the silent local port and sets "seen" to the
# highest number of process-list lines that showed the placeholder at once
poll() {
  # nc reads its input from a named pipe that never ends, so the connection
  # stays open although the port never answers.
  [ -p "$T/hold" ] || mkfifo "$T/hold"
  nc -l 127.0.0.1 "$PORT" <> "$T/hold" > /dev/null 2>&1 &
  ncpid=$!
  osascript -l JavaScript "$1" > "$T/poll.out" 2>&1 &
  local pid=$! n
  seen=0; polls=0
  while kill -0 "$pid" 2>/dev/null; do
    # shellcheck disable=SC2009  # full command lines are needed, pgrep cannot count them
    n="$(ps -axww -o args | grep -c "$PAT")"; polls=$((polls + 1))
    [ "$n" -gt "$seen" ] && seen=$n
  done
  wait "$pid"
  kill "$ncpid" 2>/dev/null; wait "$ncpid" 2>/dev/null; ncpid=""
}

echo "===== A. Process list ====="
make_old v1.0.0 "$T/a-old.js" "https://127.0.0.1:$PORT/"
make_new "$T/a-new.js" "https://127.0.0.1:$PORT/"

# Baseline: unrelated processes may already carry the placeholder text in their
# command line, for example a shell whose command mentions it. Only what comes
# on top of that counts.
# shellcheck disable=SC2009
base="$(ps -axww -o args | grep -c "$PAT")"
[ "$base" = 0 ] || echo "note  $base unrelated process(es) already show the placeholder text, counting from there"

poll "$T/a-old.js"
if [ "$seen" -gt "$base" ] && [ "$polls" -ge 20 ]; then
  echo "ok    control v1.0.0: placeholder token seen in the process list ($polls polls)"
else
  echo "FAIL  control v1.0.0 saw nothing in $polls polls, so this test is not valid"; fails=$((fails + 1))
fi

poll "$T/a-new.js"
if [ "$seen" -le "$base" ] && [ "$polls" -ge 20 ]; then
  echo "ok    current plugin: placeholder token never seen ($polls polls)"
else
  echo "FAIL  current plugin: placeholder seen in $((seen - base)) process(es) during $polls polls"; fails=$((fails + 1))
fi

echo "===== B. ~/.curlrc ====="
printf '{"limits":[{"kind":"session","percent":7}]}' > "$T/usage.json"
printf 'output = "%s"\n' "$T/curlrc-used.txt" > "$T/curlhome/.curlrc"
make_old v1.0.1 "$T/b-old.js" "file://$T/usage.json"
make_new "$T/b-new.js" "file://$T/usage.json"

rm -f "$T/curlrc-used.txt"
CURL_HOME="$T/curlhome" osascript -l JavaScript "$T/b-old.js" > /dev/null 2>&1
if [ -e "$T/curlrc-used.txt" ]; then
  echo "ok    control v1.0.1: .curlrc was honoured"
else
  echo "FAIL  control v1.0.1 did not honour .curlrc, so this test is not valid"; fails=$((fails + 1))
fi

rm -f "$T/curlrc-used.txt"
CURL_HOME="$T/curlhome" osascript -l JavaScript "$T/b-new.js" > /dev/null 2>&1
if [ -e "$T/curlrc-used.txt" ]; then
  echo "FAIL  current plugin: .curlrc was honoured"; fails=$((fails + 1))
else
  echo "ok    current plugin: .curlrc was ignored"
fi

echo
if [ "$fails" = 0 ]; then
  echo "All plumbing tests passed."
else
  echo "$fails plumbing test(s) FAILED."
  exit 1
fi
