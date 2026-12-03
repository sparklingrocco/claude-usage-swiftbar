#!/bin/bash
# SPDX-License-Identifier: MIT
#
# Tests the plugin's error handling and display with canned data.
# It never calls Anthropic and never reads the real token: every test copy gets
# replacement functions appended (in JavaScript the last function with a given
# name wins), and the token is a placeholder.
#
# Usage: bash tests/plugin-tests.sh
set -u
REPO="$(cd "$(dirname "$0")/.." && pwd)"
PLUGIN="$REPO/claude-usage.5m.js"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT

total=0; fails=0; current=""; case_fail=0

finish() {
  if [ -n "$current" ]; then
    if [ "$case_fail" = 0 ]; then echo "ok    $current"; else fails=$((fails + 1)); fi
  fi
}
# mk <name>: reads replacement functions from standard input, then builds and runs the test copy
mk() {
  finish
  current="$1"; case_fail=0; total=$((total + 1))
  cat > "$T/$1.extra.js"
  cat "$PLUGIN" "$T/$1.extra.js" > "$T/$1.js"
  osascript -l JavaScript "$T/$1.js" > "$T/$1.out" 2>&1
}
bad() {
  echo "FAIL  $current: $1"
  sed 's/^/        /' "$T/$current.out"
  case_fail=1
}
# has <text>: the output must contain this text
has() { grep -qF -- "$1" "$T/$current.out" || bad "missing text: $1"; }
# hasnot <pattern>: the output must not match this pattern
hasnot() { if grep -qE -- "$1" "$T/$current.out"; then bad "must not match: $1"; fi; }
# iserror <text>: an error menu with this message, six lines, standard menu items kept
iserror() {
  has "✳ ? | color=gray"
  has "$1"
  has "Open usage page | href=https://claude.ai/settings/usage"
  has "Refresh | refresh=true"
  local n
  n="$(wc -l < "$T/$current.out" | tr -d ' ')"
  [ "$n" = 6 ] || bad "$n lines instead of 6"
}

KC='function readKeychain(){ return {code:0, out: JSON.stringify({claudeAiOauth:{accessToken:"PLACEHOLDER-NOT-A-TOKEN-4711", expiresAt: Date.now()+3600000}}), err:""}; }'
# resp <status> <JavaScript expression for the body>: a canned server response
resp() { printf '%s\nfunction fetchUsage(){ return {code:0, out: %s + "\\n%s", err:""}; }\n' "$KC" "$2" "$1"; }

# ===== Keychain =====
mk 01-no-keychain-entry <<'EOF'
function readKeychain(){ return exec("/usr/bin/security", ["find-generic-password", "-s", "does-not-exist-4711", "-w"]); }
EOF
iserror "No Claude Code login found in the keychain"

mk 02-keychain-access-denied <<'EOF'
function readKeychain(){ return {code:128, out:"", err:""}; }
EOF
iserror 'Keychain access not possible: choose "Always Allow"'

mk 03-entry-not-json <<'EOF'
function readKeychain(){ return {code:0, out:"7b22636c61756465\n", err:""}; }
EOF
iserror "keychain entry is not readable"

mk 04-entry-without-token <<'EOF'
function readKeychain(){ return {code:0, out:"{}\n", err:""}; }
EOF
iserror "keychain entry has no token"

mk 05-token-with-line-break <<'EOF'
function readKeychain(){ return {code:0, out: JSON.stringify({claudeAiOauth:{accessToken:"abc\nX-Evil: 1", expiresAt: Date.now()+3600000}}), err:""}; }
EOF
iserror "keychain entry has no token"

mk 06-token-expired <<'EOF'
function readKeychain(){ return {code:0, out: JSON.stringify({claudeAiOauth:{accessToken:"x", expiresAt: 1}}), err:""}; }
EOF
iserror "Claude Code token expired"

# ===== Connection (curl) =====
mk 07-no-network-real-curl <<EOF
$KC
function fetchUsage(token){ return exec("/usr/bin/curl", ["-q", "-sS", "--max-time", "5", "-H", "@-", "-w", "\\\\n%{http_code}", "https://does-not-exist.invalid/"], "X-Test: 1\\n"); }
EOF
iserror "No connection to api.anthropic.com"

mk 08-timeout <<EOF
$KC
function fetchUsage(){ return {code:28, out:"", err:"curl: (28) Operation timed out"}; }
EOF
iserror "is not responding (timeout)"

mk 09-tls-error <<EOF
$KC
function fetchUsage(){ return {code:60, out:"", err:"curl: (60) SSL certificate problem"}; }
EOF
iserror "No secure connection to api.anthropic.com"

mk 10-other-curl-error <<EOF
$KC
function fetchUsage(){ return {code:99, out:"", err:"curl: (99) odd | bash=/usr/bin/true terminal=false\\nsecond line"}; }
EOF
iserror "Request failed: curl: (99) odd"
hasnot '\|.*bash='

mk 11-curl-cannot-start-real <<EOF
$KC
function fetchUsage(){ return exec("/does/not/exist/curl", ["-q"], "x"); }
EOF
iserror "curl could not be started"

# ===== Server responses =====
mk 12-http-401 < <(resp 401 '"{}"')
iserror "Claude Code token invalid"

mk 13-http-429 < <(resp 429 '"{}"')
iserror "too many requests (HTTP 429)"

mk 14-http-500 < <(resp 500 '"Internal Server Error"')
iserror "server error (HTTP 500)"

mk 15-http-403 < <(resp 403 '"{}"')
iserror "Unexpected response from Anthropic (HTTP 403)"

mk 16-no-status-code < <(printf '%s\nfunction fetchUsage(){ return {code:0, out:"no status", err:""}; }\n' "$KC")
iserror "Unexpected response from Anthropic (no status code)"

mk 17-response-is-html < <(resp 200 '"<html><body>Sign in</body></html>"')
iserror "no readable JSON"

mk 18-response-is-null < <(resp 200 '"null"')
iserror "no readable JSON"

mk 19-response-without-limits < <(resp 200 '"{}"')
iserror "No limits in the response from Anthropic"

mk 20-response-empty-list < <(resp 200 '"[]"')
iserror "No limits in the response from Anthropic"

# ===== Display =====
mk 21-spend-incomplete < <(resp 200 'JSON.stringify({limits:[{kind:"session",percent:5}], spend:{enabled:true, used:{}, limit:{}}})')
has "Session (5 h): 5%"
has "Source: Claude Code token"
hasnot 'Extra usage'

mk 22-spend-invalid-exponent < <(resp 200 'JSON.stringify({limits:[{kind:"session",percent:5}], spend:{enabled:true, used:{amount_minor:123,exponent:-1,currency:"EUR"}, limit:{amount_minor:500,exponent:2,currency:"EUR"}}})')
has "Session (5 h): 5%"
hasnot 'Extra usage'

mk 23-spend-normal < <(resp 200 'JSON.stringify({limits:[{kind:"session",percent:5}], spend:{enabled:true, used:{amount_minor:100,exponent:2,currency:"USD"}, limit:{amount_minor:0,exponent:2,currency:"EUR"}}})')
has "Extra usage: 1.00 USD of 0.00 € | size=12"

mk 24-extreme-values < <(resp 200 'JSON.stringify({limits:[{kind:"session",percent:150,resets_at:"not a date"},{kind:"weekly_all",percent:-5,resets_at:null},{kind:"weekly_scoped",percent:99.6,scope:null,severity:"warning"}]})')
has "150% · -5% · 100% | sfimage=gauge.with.dots.needle.33percent color=#e5484d"
has "Week, scoped: 100% | color=#e5484d"
hasnot 'Resets in'

mk 25-old-format < <(resp 200 'JSON.stringify({five_hour:{utilization:12.4,resets_at:"2026-12-03T12:00:00.123456+00:00"},seven_day:{utilization:80,resets_at:null},seven_day_opus:{utilization:95},unknown_new:{utilization:1}})')
has "12% · 80% · 95%"
has "Week, all models: 80% | color=#f5a524"
has "Week, Opus: 95% | color=#e5484d"
has "unknown_new: 1%"

mk 26-manipulated-texts < <(resp 200 'JSON.stringify({limits:[{kind:"session",percent:10},{kind:"weekly_scoped",percent:20,scope:{model:{display_name:"Fable | bash=/usr/bin/true terminal=false"}}},{kind:"x\nNew line | href=https://example.invalid",percent:30}], spend:{enabled:true, used:{amount_minor:100,exponent:2,currency:"USD | bash=/usr/bin/true"}, limit:{amount_minor:500,exponent:2,currency:"USD"}}})')
has "10% · 20% · 30%"
hasnot '\|.*(bash=|example\.invalid)'

mk 27-reset-time-rounding < <(resp 200 '(function(){ var b=new Date(); b.setHours(b.getHours()+5,0,0,0); return JSON.stringify({limits:[{kind:"session",percent:1,resets_at:b.toISOString()},{kind:"weekly_all",percent:2,resets_at:new Date(b.getTime()-200).toISOString()}]}); })()')
n="$(grep -oE '\([A-Z][a-z]{2} [0-9]{2}:[0-9]{2}\)' "$T/$current.out" | sort -u | wc -l | tr -d ' ')"
[ "$n" = 1 ] || bad "the two reset times differ"

mk 28-unexpected-program-error < <(printf '%s\nfunction fetchUsage(){ return {code:0, out:"{}\\n200", err:""}; }\nfunction buckets(){ return undefined.x; }\n' "$KC")
iserror "Unexpected error in the plugin"

finish
echo
if [ "$fails" = 0 ]; then
  echo "All $total plugin cases passed."
else
  echo "$fails of $total plugin cases FAILED."
  exit 1
fi
