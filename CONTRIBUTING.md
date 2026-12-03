# Contributing

This file is for anyone who changes the plugin or publishes a new version. It covers the security rules, the tests and the release order.

## Files

| File | Purpose |
|---|---|
| `claude-usage.5m.js` | the plugin, run by SwiftBar every 5 minutes |
| `install.sh` | the installer, pinned to one tag and one checksum |
| `README.md` | user documentation, holds the install command and the checksum of `install.sh` |
| `tests/` | the test scripts described below |

## Security rules

These rules came out of security reviews. The README promises each of them publicly, so a change must not break them.

1. **No shell, and no token in any command line.** On macOS every local user can read the command lines of all processes with `ps`. Version v1.0.0 built a shell command that contained the token, and the token was visible that way. The plugin therefore starts `/usr/bin/security` and `/usr/bin/curl` directly through `exec()` and passes the token to curl only on standard input.
2. **curl runs with `-q` as its first switch.** Otherwise a personal `~/.curlrc` would apply to the request that carries the token, for example a setting that switches off certificate checks.
3. **Every text that reaches the menu goes through `clean()`.** SwiftBar treats everything after a `|` as parameters, and `bash=` runs a command on click. Text from the API response must never be able to inject that.
4. **Errors meant for the user are thrown as `UserError`.** Everything else is shown as "Unexpected error in the plugin", so raw engine messages do not pass as explanations.
5. **No browser cookies.** An earlier query path used the claude.ai session cookie. It was removed in v1.0.2 and must not come back.

## Do not test against the real API

The usage endpoint is internal and rate limited per account. A few dozen test requests within an hour were enough to get HTTP 429 with a wait of about four minutes, and that also blanked the plugin in the menu bar, because it shares the same budget.

All tests here work with canned responses and a placeholder token. Keep real requests to one or two per release, for the final check after installing.

## Tests

Run all three before every release. None of them calls Anthropic, reads the real token or touches the real plugin folder.

```bash
bash tests/plugin-tests.sh
bash tests/plumbing-tests.sh
bash tests/installer-tests.sh
```

- **`plugin-tests.sh`** runs the plugin with canned keychain and server responses: missing or unreadable keychain entry, expired token, no network, timeout, HTTP errors, broken responses, manipulated texts, odd values.
- **`plumbing-tests.sh`** checks the real program calls. It polls the process list while curl hangs on a silent local port, and it checks that a test `.curlrc` is ignored. Both parts run a control first: the code of v1.0.0 must show the placeholder token, and the code of v1.0.1 must honour the `.curlrc`. A test whose control does not fire proves nothing. It needs the git tags `v1.0.0` and `v1.0.1` and a free local port 18443.
- **`installer-tests.sh`** runs every branch of `install.sh` in a simulated home folder. `installer-harness.sh` replaces `defaults`, `security`, `uname`, `open` and `curl` with shell functions for that.

When you add a message or a branch, add a case for it. When you change a text, the matching case must be updated, otherwise it fails.

`bash -n` and `shellcheck` must report nothing:

```bash
bash -n install.sh && shellcheck -x install.sh tests/*.sh
```

## The checksum chain

Installs are pinned by two checksums:

```
README.md    holds the SHA-256 of  ->  install.sh
install.sh   holds the SHA-256 of  ->  claude-usage.5m.js
```

The install command downloads `install.sh` from a fixed tag (`/raw/tag/<tag>/`), and `install.sh` downloads the plugin from the same tag.

| Changed file | What has to be updated |
|---|---|
| `README.md`, `CONTRIBUTING.md`, `tests/` | nothing, no new version needed |
| `install.sh` | the checksum in the README, and a new tag |
| `claude-usage.5m.js` | `PLUGIN_SHA256` in `install.sh`, then the checksum in the README, and a new tag |

**Never move or reuse a tag.** Anyone who installed from it would get a checksum error, and a published version cannot be taken back. A fix always gets a new version number.

## Release order

Testing comes before pushing, because a published tag stays.

1. Change the plugin. Set the new version in the line `xbar.version`.
2. In `install.sh`, set `TAG` and `PLUGIN_SHA256`:

   ```bash
   shasum -a 256 claude-usage.5m.js
   ```

3. In `README.md`, set the tag in the install command, in the table and in the list of what `install.sh` does. Set the checksum of `install.sh` and add an entry under "Versions":

   ```bash
   shasum -a 256 install.sh
   ```

4. Run the three test scripts and shellcheck.
5. **Dress rehearsal, before any push.** This installs the local plugin into the real SwiftBar plugin folder with the real installer. Only the download is replaced by the local file:

   ```bash
   bash tests/rehearsal.sh --install
   ```

   Then look at the menu bar.
6. Commit and tag locally, then **push only the tag**:

   ```bash
   git add -A
   git commit -m "vX.Y.Z: what changed"
   git tag -a vX.Y.Z -m "vX.Y.Z"
   git push origin vX.Y.Z
   ```

   The README on the default branch still points to the previous version, so nothing changes for visitors yet.
7. Run the install command from the new README. This is the real download from the tag with both checksum checks.
8. **Only if step 7 succeeds**, push the branch:

   ```bash
   git push
   ```

## Terms of use

The plugin uses the Claude Code sign-in token outside Claude Code, against an undocumented endpoint. Whether Anthropic permits this has not been clarified, and the README says so. Do not describe the plugin as permitted or official anywhere.
