# Server hub

The live code for the PA server hub and the Brain (the hub agent): the Jarvis bot, the self-updater, the machine setup scripts and the PA PC worker, plus the plans behind them.

- `AI-Server-Dev-Hub-Plan.md`: hardware, device roles, costs and setup order. Saved copy of the live doc at https://claude.ai/code/artifact/1fc1d497-c6f6-4c20-8821-c479ee3c28c0, which stays the source of truth.
- `BRAIN_PLAN.md`: what the Brain does, how it's built, permission rules, phases.
- `projects.json`: the project registry the Brain reads.
- `brain/briefing.js`, `Run-Briefing.cmd`, `Schedule-Daily-Briefing.cmd`: the older Phase 0 daily briefing for the PC (read-only). The copy that runs on Jarvis is in `jarvis-brain/`.
- `briefings/`: generated briefings; `latest.md` is the newest (not committed).
- `jarvis-bot/`: the Discord bot for Jarvis. It answers the owner accounts only, runs `plan` / `approve` agent tasks on the projects, and `push T<n>` sends only that task's `jarvis/T<n>` branch to GitHub (never main). Installs on the Mac mini `jarvis`; see its README.
- `jarvis-update/`: self-updates. Installs the newest `server-hub` main and rolls back if the bot doesn't stay up; also updates the X3 bot, tools, the PA PC worker and (on request) the trading desk.
- `jarvis-brain/`: the daily project briefing on Jarvis.
- `jarvis-backup/`: UPS and backups.
- `jarvis-bridges/`: Bridges to Brilliance on Jarvis (development copy, code only).
- `jarvis-crease/`: The Crease development and tests on Jarvis.
- `jarvis-retro/`: Rewind Arcade (retro-game-platform) development and tests on Jarvis.
- `jarvis-x3/`: the X3 Digital HQ Discord admin bot on Jarvis.
- `jarvis-ollama/`: Ollama as a background service on Jarvis (local only), and the Tailscale access policy.
- `pa-pc-worker/`: Jarvis runs Sixes work, backups, builds and pushes on the PA PC.
- `desk-remote/`: the restricted SSH command that lets Jarvis check and start the Trading Desk on tradingserver.
- `tradingserver/`: makes tradingserver turn itself back on after a power outage.
- `setup/`: machine setup scripts (2014 Mac mini Trading Desk host).
- `docs/`: [`HUB_STATUS_README.md`](docs/HUB_STATUS_README.md) and the [investor overview](<docs/AI Production Hub Investor Overview.md>).
- `reference/`: earlier planning briefs.

Rule: secrets never go in this repo. Tokens live only in env files on each machine.
