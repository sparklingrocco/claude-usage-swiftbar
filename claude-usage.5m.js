#!/usr/bin/osascript -l JavaScript
// SPDX-License-Identifier: MIT

// <xbar.title>Claude Usage</xbar.title>
// <xbar.version>v1.0.4</xbar.version>
// <xbar.author>Rocco GmbH</xbar.author>
// <xbar.desc>Shows the Claude usage limits (session and weekly limits) in the menu bar.</xbar.desc>
// <xbar.dependencies>Claude Code (signed in)</xbar.dependencies>
// <swiftbar.hideRunInTerminal>true</swiftbar.hideRunInTerminal>
// <swiftbar.hideDisablePlugin>true</swiftbar.hideDisablePlugin>

// ===== Settings =====
const KEYCHAIN_SERVICE = "Claude Code-credentials";   // created by Claude Code itself
const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const WARN_AT = 75;       // orange from here
const CRIT_AT = 90;       // red from here
// ====================

const LABELS = {
  five_hour: "Session (5 h)",
  seven_day: "Week, all models",
  seven_day_sonnet: "Week, Sonnet",
  seven_day_opus: "Week, Opus",
  seven_day_omelette: "Week, Claude Design",
  seven_day_routines: "Week, routines",
  seven_day_oauth_apps: "Week, OAuth apps",
};
const ORDER = Object.keys(LABELS);
const FOOTER = ["---", "Open usage page | href=https://claude.ai/settings/usage", "Refresh | refresh=true"];

ObjC.import("Foundation");

// An error whose message is meant to be shown in the menu as it is.
class UserError extends Error {}

// Starts a program directly, without a shell. "input" reaches the program only
// through a pipe (standard input), so it never appears in a command line that
// would be visible in the process list.
function exec(path, args, input) {
  const task = $.NSTask.alloc.init;
  task.setExecutableURL($.NSURL.fileURLWithPath(path));
  task.setArguments($(args));
  const stdin = $.NSPipe.pipe, stdout = $.NSPipe.pipe, stderr = $.NSPipe.pipe;
  task.setStandardInput(stdin);
  task.setStandardOutput(stdout);
  task.setStandardError(stderr);
  if (!task.launchAndReturnError(null)) return { code: -1, out: "", err: "" };

  const w = stdin.fileHandleForWriting;
  if (input) w.writeData($(input).dataUsingEncoding($.NSUTF8StringEncoding));
  w.closeFile;
  const out = utf8(stdout.fileHandleForReading.readDataToEndOfFile);
  const err = utf8(stderr.fileHandleForReading.readDataToEndOfFile);
  task.waitUntilExit;
  return { code: task.terminationStatus, out: out, err: err };
}

function utf8(data) {
  return $.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding).js || "";
}

// Print text without "|" and line breaks. Otherwise it could inject SwiftBar
// parameters such as bash= or additional menu lines.
function clean(s) {
  return String(s).replace(/[|\r\n]+/g, " ").trim();
}

// Reads the Claude Code entry from the keychain. The command line holds only
// the name of the entry, the content comes back on standard output.
function readKeychain() {
  return exec("/usr/bin/security", ["find-generic-password", "-s", KEYCHAIN_SERVICE, "-w"]);
}

// Fetches the limits. The token goes to curl on standard input ("-H @-").
// "-q" as the first switch: curl ignores a personal ~/.curlrc.
function fetchUsage(token) {
  return exec(
    "/usr/bin/curl",
    ["-q", "-sS", "--max-time", "15", "-H", "@-", "-H", "anthropic-beta: oauth-2025-04-20", "-H", "Accept: application/json", "-w", "\\n%{http_code}", USAGE_URL],
    "Authorization: Bearer " + token + "\n"
  );
}

function loadToken() {
  const r = readKeychain();
  // Exit code 44 from security: entry not found
  if (r.code === 44) throw new UserError("No Claude Code login found in the keychain: run 'claude' in the terminal and sign in");
  if (r.code !== 0) throw new UserError("Keychain access not possible: choose \"Always Allow\" in the macOS dialog (German: \"Immer erlauben\")");
  let o;
  try {
    o = (JSON.parse(r.out) || {}).claudeAiOauth;
  } catch (e) {
    throw new UserError("The Claude Code keychain entry is not readable: run 'claude' in the terminal and sign in again");
  }
  if (!o || typeof o.accessToken !== "string" || !o.accessToken || /[\r\n]/.test(o.accessToken)) {
    throw new UserError("The Claude Code keychain entry has no token: run 'claude' in the terminal and sign in");
  }
  if (o.expiresAt && o.expiresAt < Date.now()) {
    throw new UserError("Claude Code token expired: start 'claude' in the terminal once");
  }
  return o.accessToken;
}

function loadUsage() {
  const r = fetchUsage(loadToken());
  // Exit codes from curl: 6 and 7 no connection, 28 timeout, 35 and 60 TLS
  if (r.code === -1) throw new UserError("curl could not be started");
  if (r.code === 6 || r.code === 7) throw new UserError("No connection to api.anthropic.com: check your internet connection");
  if (r.code === 28) throw new UserError("api.anthropic.com is not responding (timeout): try again later");
  if (r.code === 35 || r.code === 60) throw new UserError("No secure connection to api.anthropic.com: check the network, for example a Wi-Fi sign-in page");
  if (r.code !== 0) throw new UserError("Request failed: " + (r.err.trim() || "curl error " + r.code));

  const i = r.out.lastIndexOf("\n");
  const status = parseInt(r.out.slice(i + 1), 10);
  if (status === 401) throw new UserError("Claude Code token invalid: start 'claude' in the terminal once");
  if (status === 429) throw new UserError("Anthropic reports too many requests (HTTP 429): try again later");
  if (status >= 500) throw new UserError("Anthropic reports a server error (HTTP " + status + "): try again later");
  if (status !== 200) throw new UserError("Unexpected response from Anthropic (" + (isNaN(status) ? "no status code" : "HTTP " + status) + ")");

  let data = null;
  try {
    data = JSON.parse(r.out.slice(0, i));
  } catch (e) {
    // not JSON: reported right below
  }
  if (!data || typeof data !== "object") throw new UserError("Unexpected response from api.anthropic.com: no readable JSON");
  return data;
}

function parseDate(iso) {
  if (!iso) return null;
  const t = new Date(String(iso).replace(/(\.\d{3})\d+/, "$1"));
  return isNaN(t) ? null : t;
}

function fmtReset(iso) {
  const exact = parseDate(iso);
  if (!exact) return "";
  // Round to the full minute: the API sometimes returns 12:59:59.9 instead of 13:00:00.
  const t = new Date(Math.round(exact.getTime() / 60000) * 60000);
  const m = Math.max(0, Math.round((t - new Date()) / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  const rel = d > 0 ? d + " d " + h + " h" : h > 0 ? h + " h " + mm + " min" : mm + " min";
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][t.getDay()];
  const hhmm = String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0");
  return "Resets in " + rel + " (" + wd + " " + hhmm + ")";
}

function bar(p) {
  const n = Math.max(0, Math.min(10, Math.round(p / 10)));
  return "▓".repeat(n) + "░".repeat(10 - n);
}

function color(p) {
  return p >= CRIT_AT ? "#e5484d" : p >= WARN_AT ? "#f5a524" : null;
}

function scopeName(sc) {
  if (!sc) return "";
  const m = sc.model && (sc.model.display_name || sc.model.id);
  const f = sc.surface && (sc.surface.display_name || sc.surface.id || (typeof sc.surface === "string" ? sc.surface : ""));
  return [m, f].filter(Boolean).join(", ");
}

// New format: a list "limits" (also holds model-specific limits such as Fable)
function fromLimits(list) {
  const rank = { session: 0, weekly_all: 1 };
  return list
    .filter((l) => l && typeof l.percent === "number")
    .map((l, i) => {
      let label;
      if (l.kind === "session") label = "Session (5 h)";
      else if (l.kind === "weekly_all") label = "Week, all models";
      else if (l.kind === "weekly_scoped") label = "Week, " + (scopeName(l.scope) || "scoped");
      else label = l.kind + (scopeName(l.scope) ? ", " + scopeName(l.scope) : "");
      return { label: label, pct: Math.round(l.percent), reset: l.resets_at, severity: l.severity, active: l.is_active, r: l.kind in rank ? rank[l.kind] : 2 + i };
    })
    .sort((a, b) => a.r - b.r);
}

// Old format: single fields five_hour, seven_day, ...
function fromBuckets(data) {
  const rank = (k) => (ORDER.indexOf(k) === -1 ? 99 : ORDER.indexOf(k));
  return Object.keys(data)
    .filter((k) => data[k] && typeof data[k] === "object" && typeof data[k].utilization === "number")
    .sort((a, b) => rank(a) - rank(b))
    .map((k) => ({ label: LABELS[k] || k, pct: Math.round(data[k].utilization), reset: data[k].resets_at }));
}

function buckets(data) {
  if (Array.isArray(data.limits) && data.limits.length) {
    const b = fromLimits(data.limits);
    if (b.length) return b;
  }
  return fromBuckets(data);
}

function colorFor(x) {
  const c = color(x.pct);
  if (c) return c;
  if (x.severity && x.severity !== "normal") return "#f5a524";
  return null;
}

// Returns null if the amount cannot be shown safely. The extra usage line is
// then left out instead of disturbing the whole menu.
function money(m) {
  if (!m || typeof m.amount_minor !== "number" || !Number.isFinite(m.amount_minor)) return null;
  const e = typeof m.exponent === "number" ? m.exponent : 2;
  if (!Number.isInteger(e) || e < 0 || e > 6) return null;
  return (m.amount_minor / Math.pow(10, e)).toFixed(e) + " " + (m.currency === "EUR" ? "€" : clean(m.currency || ""));
}

function render(data) {
  const b = buckets(data);
  if (b.length === 0) throw new UserError("No limits in the response from Anthropic");
  const top = b.slice(0, 3);
  const titleColor = top.map(colorFor).reduce((acc, c) => (c === "#e5484d" || acc === "#e5484d" ? "#e5484d" : acc || c), null);
  const lines = [top.map((x) => x.pct + "%").join(" · ") + " | sfimage=gauge.with.dots.needle.33percent" + (titleColor ? " color=" + titleColor : "")];
  lines.push("---");
  for (const x of b) {
    const cc = colorFor(x);
    lines.push(clean(x.label) + ": " + x.pct + "%" + (cc ? " | color=" + cc : ""));
    const r = fmtReset(x.reset);
    lines.push(bar(x.pct) + (r ? "  " + r : "") + " | font=Menlo size=11 color=gray");
  }
  const sp = data.spend;
  const used = sp && sp.enabled ? money(sp.used) : null;
  const limit = sp && sp.enabled ? money(sp.limit) : null;
  if (used && limit) {
    lines.push("---");
    lines.push("Extra usage: " + used + " of " + limit + " | size=12");
  }
  return lines.concat(FOOTER, ["Source: Claude Code token | size=10 color=gray"]);
}

function run() {
  try {
    return render(loadUsage()).join("\n");
  } catch (e) {
    const msg = e instanceof UserError ? e.message : "Unexpected error in the plugin: " + ((e && e.message) || e);
    return ["✳ ? | color=gray", "---", clean(msg) + " | size=11"].concat(FOOTER).join("\n");
  }
}
