# Self-updates

| What | How it updates | When |
|---|---|---|
| Jarvis bot, knowledge job, this updater | root updater installs newest `server-hub` main, waits 45 s, rolls back if the bot didn't stay up; a commit that failed is skipped until a newer one arrives | `update` in Discord, nightly 03:15 when idle; 04:20 fallback restarts Jarvis if he's down |
| X3 bot | Test fetched main in a temporary checkout and fresh Python environment. Recheck the live revision, fast-forward, install dependencies, rerun tests, then verify a new stable PID before recording the version | with every hub update |
| Claude Code, Codex, Ollama, Node 24 (Jarvis) | Homebrew upgrade as the admin account | `update tools`, nightly when idle |
| PA PC worker | the PC fetches `pa-pc-worker/jarvis-worker.ps1` from GitHub itself (Jarvis only asks), syntax check, old copy kept as `.prev` | after each Jarvis update, nightly |
| PA PC Claude Code / Codex | `claude update`, `npm i -g @openai/codex@latest` | nightly, `update everything` |
| Trading desk (tradingserver) | bundle of `ai-daytrading-bot` main, fast-forward only; refuses on hard-off or local edits; rolls back if the service doesn't stay up | only `update desk` + `confirm update desk` |
| Agent repos (retro, crease, trading) | fast-forwarded before every plan | always |
| X3 planning | Detached checkout at the fetched main revision under `~/work/x3-planning`. Only the updater advances the service copy during normal operation. | before every plan |

The updater installs its own next version at the end of a hub update. The new X3 staging flow runs on the following update. A failed preflight leaves the service files and installed packages alone. Activation still updates the live checkout and environment in place. If activation or startup fails, inspect the X3 service log and retry after correcting the problem. The PID check samples launchd after 5 and 20 seconds. Discord connectivity needs a separate check.

Not automatic (on purpose): macOS/Windows/Ubuntu system updates, Ollama models, the desk's forced-command script, the PA PC worker's SSH key setup.

Trust: code only comes from GitHub `main`. Anyone who can push to `server-hub` main can change what runs as root on Jarvis, so keep that repo's write access to the owner. Jarvis's own agents can't push (read-only token).

Files: `/usr/local/libexec/pondboys/hub-update.sh`, log `/Library/Logs/hub-update.log`, result `/usr/local/var/pondboys/update-result.txt`, requests `/Users/jarvis/hub/update/queue/`.
Send `update status` in Discord to see the installed version, queued requests, last reported step of an unfinished run, and last recorded result. It reads the Mac's local files. `updates` also checks GitHub. A normal termination signal during an update records the interrupted step. After a power loss the last step can remain until the next run.
If an update fails, say `fix the hub update` in Discord: an agent reads the logs and plans a fix on `server-hub` (lands after you push it).
