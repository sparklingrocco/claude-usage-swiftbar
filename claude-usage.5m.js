#!/usr/bin/osascript -l JavaScript
// SPDX-License-Identifier: MIT

// <xbar.title>Claude Usage</xbar.title>
// <xbar.version>v1.0.1</xbar.version>
// <xbar.author>Rocco GmbH</xbar.author>
// <xbar.desc>Zeigt die Claude-Limits (Session und Wochenlimits) in der Menüleiste.</xbar.desc>
// <xbar.dependencies>Claude Code (angemeldet)</xbar.dependencies>
// <swiftbar.hideRunInTerminal>true</swiftbar.hideRunInTerminal>
// <swiftbar.hideDisablePlugin>true</swiftbar.hideDisablePlugin>

// ===== Einstellungen =====
// "auto"  = zuerst das Token von Claude Code (Schlüsselbund), sonst der sessionKey aus dem Browser
// "oauth" = nur Claude-Code-Token
// "web"   = nur sessionKey
const SOURCE = "oauth";
const OAUTH_KEYCHAIN_SERVICE = "Claude Code-credentials";   // legt Claude Code selbst an
const WEB_KEYCHAIN_SERVICE = "claude-swiftbar-sessionkey";  // legst du einmalig selbst an (nur für "web")
const ORG_ID = "";        // optional: feste Organisation, falls du in mehreren bist
const WARN_AT = 75;       // ab hier orange
const CRIT_AT = 90;       // ab hier rot
// ==========================

const LABELS = {
  five_hour: "Session (5 Std.)",
  seven_day: "Woche, alle Modelle",
  seven_day_sonnet: "Woche, Sonnet",
  seven_day_opus: "Woche, Opus",
  seven_day_omelette: "Woche, Claude Design",
  seven_day_routines: "Woche, Routinen",
  seven_day_oauth_apps: "Woche, OAuth-Apps",
};
const ORDER = Object.keys(LABELS);
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

const app = Application.currentApplication();
app.includeStandardAdditions = true;
ObjC.import("Foundation");

function sh(cmd) {
  return app.doShellScript(cmd, { alteringLineEndings: false });
}
function q(s) {
  return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

// Startet /usr/bin/curl direkt, ohne Shell. Der geheime Header geht nur über
// eine Pipe (Standardeingabe) an curl und steht so in keiner Befehlszeile,
// die in der Prozessliste sichtbar wäre.
function get(url, secretHeader, headers) {
  const args = ["-sS", "--max-time", "15", "-H", "@-"];
  (headers || []).forEach((x) => args.push("-H", x));
  args.push("-w", "\\n%{http_code}", url);

  const task = $.NSTask.alloc.init;
  task.setExecutableURL($.NSURL.fileURLWithPath("/usr/bin/curl"));
  task.setArguments($(args));
  const stdin = $.NSPipe.pipe, stdout = $.NSPipe.pipe, stderr = $.NSPipe.pipe;
  task.setStandardInput(stdin);
  task.setStandardOutput(stdout);
  task.setStandardError(stderr);
  if (!task.launchAndReturnError(null)) throw new Error("curl ließ sich nicht starten");

  const w = stdin.fileHandleForWriting;
  w.writeData($(secretHeader + "\n").dataUsingEncoding($.NSUTF8StringEncoding));
  w.closeFile;
  const out = utf8(stdout.fileHandleForReading.readDataToEndOfFile);
  const err = utf8(stderr.fileHandleForReading.readDataToEndOfFile);
  task.waitUntilExit;
  if (task.terminationStatus !== 0) throw new Error(err.trim() || "curl: Exit-Code " + task.terminationStatus);

  const i = out.lastIndexOf("\n");
  return { status: parseInt(out.slice(i + 1), 10), body: out.slice(0, i) };
}

function utf8(data) {
  return $.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding).js || "";
}

// Texte aus der API-Antwort ohne "|" und Zeilenumbrüche ausgeben. Sonst könnten
// sie SwiftBar-Parameter wie bash= oder zusätzliche Menüzeilen einschleusen.
function clean(s) {
  return String(s).replace(/[|\r\n]+/g, " ").trim();
}

function keychain(service) {
  return sh("security find-generic-password -s " + q(service) + " -w").trim();
}

function viaOAuth() {
  let raw;
  try {
    raw = keychain(OAUTH_KEYCHAIN_SERVICE);
  } catch (e) {
    throw new Error("Kein Claude-Code-Login im Schlüsselbund gefunden");
  }
  const o = (JSON.parse(raw) || {}).claudeAiOauth;
  if (!o || !o.accessToken) throw new Error("Claude-Code-Eintrag ohne Token");
  if (o.expiresAt && o.expiresAt < Date.now()) {
    throw new Error("Claude-Code-Token abgelaufen: im Terminal kurz 'claude' starten");
  }
  const r = get("https://api.anthropic.com/api/oauth/usage", "Authorization: Bearer " + o.accessToken, [
    "anthropic-beta: oauth-2025-04-20",
    "Accept: application/json",
  ]);
  if (r.status === 401) throw new Error("Claude-Code-Token ungültig: im Terminal kurz 'claude' starten");
  if (r.status !== 200) throw new Error("OAuth-Endpunkt: HTTP " + r.status);
  return JSON.parse(r.body);
}

function viaWeb() {
  let key;
  try {
    key = keychain(WEB_KEYCHAIN_SERVICE);
  } catch (e) {
    throw new Error("Kein sessionKey im Schlüsselbund ('" + WEB_KEYCHAIN_SERVICE + "')");
  }
  const cookie = "Cookie: sessionKey=" + key;
  const hdr = ["User-Agent: " + UA, "Accept: application/json"];
  let orgIds = ORG_ID ? [ORG_ID] : null;
  if (!orgIds) {
    const r = get("https://claude.ai/api/organizations", cookie, hdr);
    if (r.status === 401 || r.status === 403) throw new Error("sessionKey abgelaufen oder blockiert (HTTP " + r.status + ")");
    if (r.status !== 200) throw new Error("claude.ai Organisationen: HTTP " + r.status);
    orgIds = JSON.parse(r.body).map((o) => o.uuid);
  }
  let last = "keine Organisation gefunden";
  for (const id of orgIds) {
    const r = get("https://claude.ai/api/organizations/" + id + "/usage", cookie, hdr);
    if (r.status === 200) {
      const d = JSON.parse(r.body);
      if (d && d.five_hour) return d;
      last = "Organisation ohne Limits";
    } else {
      last = "claude.ai Usage: HTTP " + r.status;
    }
  }
  throw new Error(last);
}

function parseDate(iso) {
  if (!iso) return null;
  const t = new Date(String(iso).replace(/(\.\d{3})\d+/, "$1"));
  return isNaN(t) ? null : t;
}

function fmtReset(iso) {
  const t = parseDate(iso);
  if (!t) return "";
  const m = Math.max(0, Math.round((t - new Date()) / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  const rel = d > 0 ? d + " T " + h + " Std." : h > 0 ? h + " Std. " + mm + " Min." : mm + " Min.";
  const wd = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][t.getDay()];
  const hhmm = String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0");
  return "Reset in " + rel + " (" + wd + " " + hhmm + ")";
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

// Neues Format: Liste "limits" (enthält auch modellspezifische Limits wie Fable)
function fromLimits(list) {
  const rank = { session: 0, weekly_all: 1 };
  return list
    .filter((l) => l && typeof l.percent === "number")
    .map((l, i) => {
      let label;
      if (l.kind === "session") label = "Session (5 Std.)";
      else if (l.kind === "weekly_all") label = "Woche, alle Modelle";
      else if (l.kind === "weekly_scoped") label = "Woche, " + (scopeName(l.scope) || "eingeschränkt");
      else label = l.kind + (scopeName(l.scope) ? ", " + scopeName(l.scope) : "");
      return { label: label, pct: Math.round(l.percent), reset: l.resets_at, severity: l.severity, active: l.is_active, r: l.kind in rank ? rank[l.kind] : 2 + i };
    })
    .sort((a, b) => a.r - b.r);
}

// Altes Format: Einzelfelder five_hour, seven_day, ...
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

function money(m) {
  if (!m || typeof m.amount_minor !== "number") return null;
  const e = typeof m.exponent === "number" ? m.exponent : 2;
  return (m.amount_minor / Math.pow(10, e)).toFixed(e).replace(".", ",") + " " + (m.currency === "EUR" ? "€" : clean(m.currency || ""));
}

function render(data, sourceLabel) {
  const b = buckets(data);
  if (b.length === 0) return ["✳ ?", "---", "Keine Limits in der Antwort"];
  const top = b.slice(0, 3);
  const titleColor = top.map(colorFor).reduce((acc, c) => (c === "#e5484d" || acc === "#e5484d" ? "#e5484d" : acc || c), null);
  const lines = [top.map((x) => x.pct + "%").join(" · ") + " | sfimage=gauge.with.dots.needle.33percent" + (titleColor ? " color=" + titleColor : "")];
  lines.push("---");
  for (const x of b) {
    const cc = colorFor(x);
    lines.push(clean(x.label) + ": " + x.pct + " %" + (cc ? " | color=" + cc : ""));
    const r = fmtReset(x.reset);
    lines.push(bar(x.pct) + (r ? "  " + r : "") + " | font=Menlo size=11 color=gray");
  }
  const sp = data.spend;
  if (sp && sp.enabled && sp.used && sp.limit) {
    lines.push("---");
    lines.push("Extra-Nutzung: " + money(sp.used) + " von " + money(sp.limit) + " | size=12");
  }
  lines.push("---");
  lines.push("Nutzungsseite öffnen | href=https://claude.ai/settings/usage");
  lines.push("Aktualisieren | refresh=true");
  lines.push("Quelle: " + sourceLabel + " | size=10 color=gray");
  return lines;
}

function run() {
  const errors = [];
  const tries = SOURCE === "oauth" ? [["oauth", viaOAuth]] : SOURCE === "web" ? [["web", viaWeb]] : [["oauth", viaOAuth], ["web", viaWeb]];
  for (const [name, fn] of tries) {
    try {
      const data = fn();
      return render(data, name === "oauth" ? "Claude Code Token" : "claude.ai sessionKey").join("\n");
    } catch (e) {
      errors.push((name === "oauth" ? "Claude Code: " : "sessionKey: ") + (e.message || e));
    }
  }
  return ["✳ ? | color=gray", "---"]
    .concat(errors.map((e) => e.replace(/\|/g, "/") + " | size=11"))
    .concat(["---", "Nutzungsseite öffnen | href=https://claude.ai/settings/usage", "Aktualisieren | refresh=true"])
    .join("\n");
}
