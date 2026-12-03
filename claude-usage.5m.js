#!/usr/bin/osascript -l JavaScript
// SPDX-License-Identifier: MIT

// <xbar.title>Claude Usage</xbar.title>
// <xbar.version>v1.0.3</xbar.version>
// <xbar.author>Rocco GmbH</xbar.author>
// <xbar.desc>Zeigt die Claude-Limits (Session und Wochenlimits) in der Menüleiste.</xbar.desc>
// <xbar.dependencies>Claude Code (angemeldet)</xbar.dependencies>
// <swiftbar.hideRunInTerminal>true</swiftbar.hideRunInTerminal>
// <swiftbar.hideDisablePlugin>true</swiftbar.hideDisablePlugin>

// ===== Einstellungen =====
const KEYCHAIN_SERVICE = "Claude Code-credentials";   // legt Claude Code selbst an
const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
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
const FOOTER = ["---", "Nutzungsseite öffnen | href=https://claude.ai/settings/usage", "Aktualisieren | refresh=true"];

ObjC.import("Foundation");

// Fehler mit einer Meldung, die so im Menü stehen soll.
class UserError extends Error {}

// Startet ein Programm direkt, ohne Shell. "input" geht nur über eine Pipe
// (Standardeingabe) an das Programm und steht so in keiner Befehlszeile, die in
// der Prozessliste sichtbar wäre.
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

// Texte ohne "|" und Zeilenumbrüche ausgeben. Sonst könnten sie
// SwiftBar-Parameter wie bash= oder zusätzliche Menüzeilen einschleusen.
function clean(s) {
  return String(s).replace(/[|\r\n]+/g, " ").trim();
}

// Liest den Eintrag von Claude Code aus dem Schlüsselbund. In der Befehlszeile
// steht nur der Name des Eintrags, der Inhalt kommt über die Standardausgabe.
function readKeychain() {
  return exec("/usr/bin/security", ["find-generic-password", "-s", KEYCHAIN_SERVICE, "-w"]);
}

// Fragt die Limits ab. Das Token geht über die Standardeingabe an curl ("-H @-").
// "-q" als erster Schalter: curl ignoriert eine persönliche ~/.curlrc.
function fetchUsage(token) {
  return exec(
    "/usr/bin/curl",
    ["-q", "-sS", "--max-time", "15", "-H", "@-", "-H", "anthropic-beta: oauth-2025-04-20", "-H", "Accept: application/json", "-w", "\\n%{http_code}", USAGE_URL],
    "Authorization: Bearer " + token + "\n"
  );
}

function loadToken() {
  const r = readKeychain();
  // Exit-Code 44 von security: Eintrag nicht gefunden
  if (r.code === 44) throw new UserError("Kein Claude-Code-Login im Schlüsselbund gefunden: im Terminal 'claude' starten und anmelden");
  if (r.code !== 0) throw new UserError("Zugriff auf den Schlüsselbund nicht möglich: im Dialog von macOS \"Immer erlauben\" (englisch \"Always Allow\") wählen");
  let o;
  try {
    o = (JSON.parse(r.out) || {}).claudeAiOauth;
  } catch (e) {
    throw new UserError("Claude-Code-Eintrag im Schlüsselbund ist nicht lesbar: im Terminal 'claude' starten und neu anmelden");
  }
  if (!o || typeof o.accessToken !== "string" || !o.accessToken || /[\r\n]/.test(o.accessToken)) {
    throw new UserError("Claude-Code-Eintrag ohne Token: im Terminal 'claude' starten und anmelden");
  }
  if (o.expiresAt && o.expiresAt < Date.now()) {
    throw new UserError("Claude-Code-Token abgelaufen: im Terminal kurz 'claude' starten");
  }
  return o.accessToken;
}

function loadUsage() {
  const r = fetchUsage(loadToken());
  // Exit-Codes von curl: 6 und 7 keine Verbindung, 28 Zeitüberschreitung, 35 und 60 TLS
  if (r.code === -1) throw new UserError("curl ließ sich nicht starten");
  if (r.code === 6 || r.code === 7) throw new UserError("Keine Verbindung zu api.anthropic.com: Internetverbindung prüfen");
  if (r.code === 28) throw new UserError("api.anthropic.com antwortet nicht (Zeitüberschreitung): später erneut versuchen");
  if (r.code === 35 || r.code === 60) throw new UserError("Sichere Verbindung zu api.anthropic.com nicht möglich: Netzwerk prüfen, etwa die Anmeldeseite eines WLANs");
  if (r.code !== 0) throw new UserError("Abruf fehlgeschlagen: " + (r.err.trim() || "curl-Fehler " + r.code));

  const i = r.out.lastIndexOf("\n");
  const status = parseInt(r.out.slice(i + 1), 10);
  if (status === 401) throw new UserError("Claude-Code-Token ungültig: im Terminal kurz 'claude' starten");
  if (status === 429) throw new UserError("Anthropic meldet zu viele Anfragen (HTTP 429): später erneut versuchen");
  if (status >= 500) throw new UserError("Anthropic meldet einen Serverfehler (HTTP " + status + "): später erneut versuchen");
  if (status !== 200) throw new UserError("Unerwartete Antwort von Anthropic (" + (isNaN(status) ? "ohne Statuscode" : "HTTP " + status) + ")");

  let data = null;
  try {
    data = JSON.parse(r.out.slice(0, i));
  } catch (e) {
    // kein JSON: wird direkt darunter gemeldet
  }
  if (!data || typeof data !== "object") throw new UserError("Unerwartete Antwort von api.anthropic.com: kein lesbares JSON");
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
  // Auf die volle Minute runden: Die API liefert manchmal 12:59:59,9 statt 13:00:00.
  const t = new Date(Math.round(exact.getTime() / 60000) * 60000);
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

// Gibt null zurück, wenn der Betrag nicht sicher darstellbar ist. Die Zeile zur
// Extra-Nutzung entfällt dann, statt das ganze Menü zu stören.
function money(m) {
  if (!m || typeof m.amount_minor !== "number" || !Number.isFinite(m.amount_minor)) return null;
  const e = typeof m.exponent === "number" ? m.exponent : 2;
  if (!Number.isInteger(e) || e < 0 || e > 6) return null;
  return (m.amount_minor / Math.pow(10, e)).toFixed(e).replace(".", ",") + " " + (m.currency === "EUR" ? "€" : clean(m.currency || ""));
}

function render(data) {
  const b = buckets(data);
  if (b.length === 0) throw new UserError("Keine Limits in der Antwort von Anthropic");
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
  const used = sp && sp.enabled ? money(sp.used) : null;
  const limit = sp && sp.enabled ? money(sp.limit) : null;
  if (used && limit) {
    lines.push("---");
    lines.push("Extra-Nutzung: " + used + " von " + limit + " | size=12");
  }
  return lines.concat(FOOTER, ["Quelle: Claude Code Token | size=10 color=gray"]);
}

function run() {
  try {
    return render(loadUsage()).join("\n");
  } catch (e) {
    const msg = e instanceof UserError ? e.message : "Unerwarteter Fehler im Plugin: " + ((e && e.message) || e);
    return ["✳ ? | color=gray", "---", clean(msg) + " | size=11"].concat(FOOTER).join("\n");
  }
}
