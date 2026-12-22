# Remote recovery: evidence and verification

## After a tradingserver reboot

Keep the paper desk paused. In owner HQ use `recovery check` to verify the SSH response, desk API, service startup settings, pending restart and current paper activity. Check `desk research` separately if the schedule is overdue. An active service alone cannot establish that the paper API is responding. The optional desk heartbeat requires both. A web gateway process check does not prove a browser can reach the dashboard.

If Ubuntu counts are unknown, run `cd ~/trading-bot && node linux/ubuntu-inventory.js` as the owner on tradingserver. This records totals from local apt lists without sudo or an install. Counts expire after 24 hours or a change to the installed-package database. They cannot establish that the lists were recently refreshed.

The server health extension requires the updated `desk-remote/jarvis-desk-command.sh` at the existing forced-command path on tradingserver. Keep the current file as a rollback copy and preserve the existing SSH restrictions. No key change, new port or sudo permission is required. FL's optional post-boot scan requires replacing the existing `~/hub/jarvis-health-push.ps1` with the reviewed reporter on FL. Neither file is distributed by the Mac bot update.

Checked December 9, 2026. Configuration evidence is not a completed reboot or outage test.

## Observed on PA PC (ECBPA)

- Windows `AutoAdminLogon` is `1`, with the expected owner account. No password was read.
- `sshd` is running with Automatic startup.
- `JarvisCodexRunner` is registered, Ready, with Interactive logon. It needs the desktop session.
- The enabled SSH firewall rule allows source `10.10.10.240` (Jarvis). The general OpenSSH rule is disabled.
- The available successful SSH events inspected cover December 4–9: 685 accepted connections, all from Jarvis's LAN address. This proves Jarvis → PA PC access. It does not prove a direct Florida → PA PC login, or disprove an older connection outside the retained events.
- No service named `Tailscale` was found on PA PC in this inspection. Other network arrangements were not ruled out.

## What Git establishes

- Commit `bc8d7fb` introduced restart and health behavior expecting automatic Windows sign-in.
- Commit `f4c4bed` added worker setup with `-PublicKey` for the Florida PC over Tailscale. This supports installing a Jarvis worker on Florida; it is not a record of a successful FL → PA login.
- `jarvis-ollama/tailscale-policy.hujson` describes owner access to Jarvis and tradingserver. It does not establish direct PA PC access.
- `jarvis-backup/setup-backups-and-ups.sh` configures UPS shutdown and `autorestart 1` on Jarvis.
- `tradingserver/power-on-after-outage.sh` configures power-return startup on the older Linux Mac mini.

The owner confirmed December 9 that the later outage experiment led to a **6 a.m. power-up fallback on Jarvis, the newer Mac mini**. That schedule was not found in this Git history and has not been read from the live Mac in this session. Do not replace or duplicate it on the assumption that it is missing.

## Checking from Discord

After installing this change, `recovery check` obtains fresh machine readings. It reports PA desktop sign-in, runner registration/state, SSH startup, automatic sign-in, and Jarvis's actual `pmset` power-return and schedule output. An older PA worker reports unavailable fields as unknown. Normal health monitoring also includes these settings.

This check does not restart anything. Runner registration and `codex --version` are not proof that Codex can read a project. Peer visibility is not proof of SSH authentication. A power-on schedule is not a scheduled reboot of an already-running Mac.

## Completing unattended recovery verification

1. On Jarvis, inspect `pmset -g custom`, `pmset -g sched`, and `fdesetup status`. Verify the intended daily 6 a.m. **power-on-capable** event, Mac local time, and the existing FileVault decision. A wake-only event must not be assumed to boot a shut-down Mac. Inspect before changing any schedule.
2. Verify the Florida/phone route with an actual harmless login to the intended destination (for example, `hostname`), using its existing account and authentication. If this goes through Jarvis, record that it is a jump-host route. Do not broaden PA's firewall or copy Jarvis's restricted worker key just to get a shell.
3. Before an explicitly approved restart, finish active work and obtain a fresh recovery check. After boot, verify increased boot time/reset uptime, desktop sign-in and a real read-only Codex task on PA (for example, ask Sixes to report the exact `.uproject` filename). Only then mark project access recovered.
4. Separately verify PA firmware's AC-power-return behavior and any disk-unlock requirement. A Windows service cannot start a PC whose firmware leaves it powered off.
5. Keep the UPS outage drill separate from a software restart. Verify router/internet return, Jarvis boot and services, PA boot/sign-in and project access, and tradingserver's expected saved state. Do not conduct another outage or restart merely to answer a question.

The repository's backup notes say the upstairs Xfinity gateway is not on the UPS. Remote control depends on networking returning too; verify whether that note remains current.

References: [Apple power scheduling](https://support.apple.com/guide/mac-help/mchl40376151/mac), [Windows SSH service startup](https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh_install_firstuse).
