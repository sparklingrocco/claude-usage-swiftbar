# Claude Usage for SwiftBar

Plugin for [SwiftBar](https://github.com/swiftbar/SwiftBar) on macOS. It shows the usage limits of your Claude account in the menu bar and uses the Claude Code login to do so.

Unofficial project by Rocco GmbH. Not a product of Anthropic.

## What the plugin shows

The menu bar shows three percentages, for example `42% · 63% · 18%`:

1. Session (5-hour window)
2. Week, all models
3. Week, Fable

From 75% the display turns orange, from 90% red.

A click opens the menu with all limits, each with a bar and the time until the reset, plus a link to the usage page on claude.ai and "Refresh". Without a click the plugin refreshes every 5 minutes.

## Requirements

1. Install SwiftBar:

   ```bash
   brew install --cask swiftbar
   ```

   Start SwiftBar once and choose a plugin folder.

2. Install Claude Code:

   ```bash
   brew install --cask claude-code
   ```

   Start Claude Code (`claude` in the terminal) and sign in with your own account.

## Installation

```bash
curl -fsSL -o "$TMPDIR/claude-usage-install.sh" https://raw.githubusercontent.com/sparklingrocco/claude-usage-swiftbar/v1.0.5/install.sh \
  && echo "2210cd685cd71cb4efa42708453a911cfd53c12290a5ef18cb9f0fc4e472c1d8  $TMPDIR/claude-usage-install.sh" | shasum -a 256 -c \
  && bash "$TMPDIR/claude-usage-install.sh"
```

What the individual parts do:

| Part | Meaning |
|---|---|
| `curl` | downloads a file from the internet |
| `-f` | aborts on an HTTP error instead of saving an error page |
| `-s` | no progress display |
| `-S` | still shows error messages despite `-s` |
| `-L` | follows redirects |
| `-o "$TMPDIR/claude-usage-install.sh"` | saves the file under this name; `$TMPDIR` is the temporary folder that macOS creates for each user separately and that only this user can access |
| `…/v1.0.5/install.sh` | downloads `install.sh` from the fixed version v1.0.5, not from a later state |
| `&&` | the next command runs only if the previous one succeeded |
| `echo "<checksum>  <file>"` | prints the expected checksum and the file name, separated by two spaces |
| `\|` | passes this output on to `shasum` |
| `shasum -a 256` | calculates with the SHA-256 method |
| `-c` | compares the file with the given checksum and reports `OK` or `FAILED`; on `FAILED` the chain stops |
| `bash "$TMPDIR/claude-usage-install.sh"` | runs the installation script |

`install.sh` does the following:

1. It checks that macOS is running, that SwiftBar is installed and a plugin folder is chosen, and that Claude Code has an entry in the keychain. It does not read any token while doing so.
2. It downloads `claude-usage.5m.js` from version v1.0.5 and compares the SHA-256 checksum with the value that is fixed in the script. On a mismatch it aborts and installs nothing.
3. It moves other files `claude-usage*.js` in the plugin folder to the Trash (with a timestamp in the name) and prints which ones they were.
4. It installs the plugin and reloads SwiftBar.

There is no automatic update. The script downloads nothing but this one file.

## Notes

**Keychain:** On the first run macOS asks for access to the keychain. Click "Always Allow", on a macOS set to German the button reads "Immer erlauben". This lets the program `/usr/bin/security` read the entry "Claude Code-credentials" without asking from then on. That applies to every program that calls `security` under your user account, not only to this plugin. Without this permission macOS would ask again on every refresh, that is every 5 minutes.

**Token expired:** The Claude Code token expires and is only renewed when Claude Code is used. If the plugin shows "token expired", start `claude` in the terminal once.

**Too many requests:** Anthropic limits how often the limits may be queried. If you click "Refresh" several times in quick succession, you will see "too many requests". After a few minutes the query works again by itself.

**Unofficial:** The plugin uses an internal, undocumented Anthropic endpoint. It can stop working at any time. Unofficial, not a product of Anthropic.

**Terms of use:** The plugin uses the Claude Code sign-in token outside Claude Code. Whether Anthropic permits this has not been clarified. Use is at your own responsibility.

## Privacy

- The plugin reads only your own Claude Code token from the macOS keychain.
- It queries only `api.anthropic.com` and sends nothing anywhere else.
- The plugin starts `security` and `curl` directly, without a shell, and passes the token only on standard input. The token therefore appears in no command line and is not visible in the process list.
- `curl` runs with the switch `-q` and therefore ignores a personal `~/.curlrc`.
- Text from Anthropic's response is cleaned before it is displayed, so that it cannot inject commands or links into the menu.
- The menu item "Open usage page" opens claude.ai in the browser, but only when you click it.

## Versions

To update, run the command from the "Installation" section again. The installed version is noted at the top of the file `claude-usage.5m.js` in the plugin folder (line `xbar.version`).

- **v1.0.5:** The project moved from Codeberg to GitHub (github.com/sparklingrocco/claude-usage-swiftbar). The installer now downloads from GitHub. No change in behaviour.
- **v1.0.4:** All texts are in English: README, menu, error messages and installer. No change in behaviour. Versions up to v1.0.3 show German texts.
- **v1.0.3:** The notes on the keychain dialog name both button labels, "Always Allow" and "Immer erlauben". Otherwise unchanged from v1.0.2.
- **v1.0.2:** Clear error messages. `curl` ignores a personal `~/.curlrc`. The query path via a browser cookie is removed from the source, it had already been switched off. The reset time no longer jumps between two minutes. The installer aborts if a folder sits at the target name.
- **v1.0.1:** Security fix. The token no longer appears in the process list during a query. Text from Anthropic's response is cleaned.
- **v1.0.0:** First version. Please do not use it any more: the token was briefly visible in the Mac's process list during every query.

## Development

[CONTRIBUTING.md](CONTRIBUTING.md) describes the security rules, the tests and the release order.

## Uninstall

Delete the file `claude-usage.5m.js` from the SwiftBar plugin folder. This command shows which folder that is:

```bash
defaults read com.ameba.SwiftBar PluginDirectory
```

## License

MIT, see [LICENSE](LICENSE).
