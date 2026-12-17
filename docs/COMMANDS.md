# Jarvis commands

Generated from the bot's own help text by `jarvis-bot/commands-doc.js`; do not edit by hand. Jarvis's knowledge base learns from this file, so `ask` can answer questions about Jarvis's own commands.

## Discord and HQ

- Owner HQ · Type “Show my X3 dashboard” or say “Show my mobile dashboard”. Tap Review for outstanding decisions or What changed? for milestones. Watch changes for five minutes, hear a briefing or save a copy.
- “How is your brain doing?” checks local services, memory freshness, practice and scheduled jobs in owner HQ.
- “How are my local answers doing?” shows seven days of local project answers, handoffs and reasons for escalation.
- “What should we do next?” ranks existing work. In HQ add “on X3” to narrow it to one project. No agent starts.
- Owner HQ · “Check my projects” scans GitHub and local failures. “What is broken in Crease?” narrows it down.
- Owner HQ · “How are my agents improving?” compares verified results. “Which agents have you built?” lists automatic local helpers.
- Owner HQ (any of your owner accounts) · “Open my brain” returns the private web link after Mac setup. Pair the code displayed on your device and tick “Remember this device” to skip pairing for a week; Add to Home Screen opens it like an app. Tap a region to zoom in. Type or talk at the bottom like a message here (it posts in HQ; approvals still happen here). “Close brain” disconnects all tabs and forgets remembered devices.
- Owner HQ or DM · “Voice on” answers out loud (MP3 under each reply), “voice off” stops, “say that” reads the last answer, “voice lewis” (or george, daniel, emma…) changes the voice. Replies to `use voice` notes are spoken once.
- Owner HQ · “Workplace” shows the agent workplace: the Builder manager proposes local agents that learn a job (project questions, plans, diagnosing failed checks, code review, building) from what Claude and Codex did; “approve agent <id>” starts one in shadow mode, where the Auditor grades it on new work and nothing it says is used; “decline agent <id>”, “pause agent <id>”, “resume agent <id>”, “audit agent <id>”; “workplace propose” looks for new agents now.
- Owner HQ · “Sweep” summarizes the file sweep (work files on the FL PC and PA PC by project, repos with work not on GitHub, Claude artifacts); the brain's Sweep view lists them. “Sweep pa” lists the PA PC through its worker. Nothing is copied or changed.
- Owner HQ · “Supabase status” says whether Retro's backend (rewind-arcade) is running or paused; Jarvis posts when it changes. “Brain drive” checks the Drive files shown in the brain: a “Jarvis Brain” folder in your Drive with a subfolder per project.
- Owner HQ or DM · “Voice check” has the voice agent speak a sentence and hear it back, with timings and the last day of use. It keeps Whisper and the voice loaded, checks hourly, restarts or reinstalls voice itself and posts only when voice breaks or recovers. “Voice repair” fixes it now; “voice restart” reloads the models.
- Owner HQ · “Start autopilot for Crease on the Mac: improve queue reliability” previews an isolated branch from master after setup.
- Owner HQ · “Start autopilot for X3 with draft PRs: improve scheduling reliability” previews publishing permission for that goal.
- Owner HQ · “What will you work on next?” shows the autopilot queue, limits and blockers.
- Owner HQ · “Show me the project roadmap” lists milestones and proposals. “Renew autopilot for all” previews eligible extensions.
- Say “Test my local models” in HQ to run all four synthetic checks together. “Stop model tests” interrupts the bake-off.
- HQ: `bakeoff coding`, `bakeoff vision` or `bakeoff embeddings` compares the active model with optional installed tags on synthetic data. No paid judge.
- “Should we switch models?” compares installed roles with the last held-out tests. Model changes require owner action.
- HQ: “Keep working automatically on X3: check bookings; Retro: test saves”. Ask “What’s blocked?” for automatic retries and owner decisions.
- “How are my models doing?” shows local routing tests. `bakeoff screen [tag]` finishes the synthetic checks for the active router and selected candidates. `bakeoff screen misses [tag]` says why cases failed, with examples.
- “Any new models?” checks public Ollama releases and possible upcoming support. “Model watch” shows the daily snapshot.
- Owner HQ: “Keep working on X3 automatically: improve scheduling reliability” or “start autopilot for all”. Check the preview for downloads and paid review. Ask “How’s X3 doing?” or “Autopilot status” for progress. “Pause autopilot” stops it.
- Owner HQ · “start autopilot for X3 and Bridges” shares a goal. Use “then” for ordered starts. Verify an unmerged completion with “accept completion T<n>”. “How are my projects doing?” shows checks and weekly results.
- `learning` shows practice results. `capabilities` checks local setup. `reload` restarts me after you edit my settings or channels file. `memory audit` reviews disk use without deleting files.
- `imagine <original scene>`: local PNG. Exclude named real people, brands and existing characters.
- `google status`, `drive search <title>`, `drive ask 1 <question>`. Prefix with `bridges` for the separate account. Owned Docs, Sheets and Slides only.
- `mail summary`, `mail reply 1`, `mail draft to <address> about <topic>`. Prefix with `bridges` for Bridges Gmail. Drafts only.
- `files T<n>`: retrieve files from a finished build in this channel.
**Jarvis commands** (only the owner accounts can use these)
- `retro checks` shows the local Rewind Arcade test prerequisites.
- `research <question>` searches the web with sources.
- Send a voice note in the owner channel or DM. Review the transcript, then use `use voice <id>` or teach its route.
- `status`: machine health, local AI, trading server reachability
- `mission`: what Jarvis is for, what you asked for and the known gaps (MISSION.md)
- `exam <model>`: compare an installed model with the brain on the full model exam (about an hour, in the background; results post here). `exam status`, `exam stop`
- `librarian`: the files manager. `librarian scan` plans, `librarian apply` moves files (nothing is deleted; `librarian undo` reverses), `librarian delete` asks before emptying its holding folder, `librarian auto on` runs it nightly
- `briefing`: the "Needs you" list from the latest daily briefing
- `reset`: forget this conversation
- `ask <question>`: answer from the hub's own knowledge base, with sources
- `learn`: refresh the knowledge base now (it also learns every night at 02:30). `learn status`: check the latest step and the last completed index.
- `reviewer check`: test six examples. `reviewer details`: see each practice verdict. `reviewer T<n>`: review a local hub task. `reviewer last`: recall the latest result. `reviewer progress`: see owner-checked outcomes.
- `knowledge`: what the knowledge base holds and when it last learned
- **Just ask for live things too**: "what trades are open?", "give me the desk page", "how's everything running?" get answered right away, no agent. If I get you wrong, tell me ("no, I wanted a report") and I learn it; or teach me: "when I say X, I mean Y". `phrases` lists what I've learned
- **Talk normally:** several things in one message ("check the desk, then plan what's next on retro"), ask about earlier work ("how did T28 go?", "what did that change?"), "do the same for crease", "undo that". If something could mean different things I ask one short question. I remember the conversation across restarts.
- `think <anything>`: talk it through with the strongest Claude model (it can read all the projects, changes nothing). Plain "help me think about…" / "what should I focus on?" goes there too. Screenshots you attach are passed to the agents.
- `dismiss T3 T8 …`: you've dealt with these, so they leave `what needs me?` and the summary (nothing is deleted; `restore T3` undoes). `dismiss old` does every task untouched for 7+ days. Tasks merged on GitHub by hand are noticed automatically.
- `summary` (or "what happened today?"): the last day's finished, merged and stopped tasks, what waits on you, agent runs. The 7:30 morning post now includes it plus fresh machine health.
- `x3 docs` (or `docs retro`, `x3 docs athlete`): the project's published files from the brain library, attached here, plus its Google Drive links.
- `heat`: Jarvis's heat level (checked every minute). Warm holds background work, hot also holds new Autopilot builds, an emergency stops local AI, voice and builds on the Mac until you send `heat resume` (Discord only).
- `health` (or "how hot is everything?"): temperatures, disk space, drive health, memory, GPU, UPS and who is online for every machine. Jarvis checks every 10 minutes and posts only problems. `health help` for setup.
- **Per project:** `use sixes codex model astra 6 medium effort` (or "for sixes use codex astra 6 on medium"); `use retro plans codex low effort` + `use retro builds claude high effort` to split; `use sixes default` clears. `models` shows all. Words in a request still win.
- `merge T<n>` shows what a pushed task changes; `confirm merge T<n>` merges it into main (Bridges is always merged by a founder).
- `merge pr <n> [project]` does the same for a pull request someone else opened, like Codex (hub by default); `confirm merge pr <n>`.
- Owner HQ: “merge 76” previews one Jarvis PR. “Merge 76 through 83 and update” previews the whole range with one confirmation.
- `prs` lists open pull requests; `pr <n>` (or `show pr <n>`) shows one without merging. `clear tasks` empties the `tasks` list (nothing deleted; `tasks all` shows past ones).
- Questions about a project go to my **local agent** first (free, private), and to Claude when it isn't sure. `local off` turns that off.
- `models`: which model tier each project uses · `model <project> <top|mid|light>` to change one · `usage`: runs, time and tokens by project and model
- `repair claude` / `repair codex` (asks first): reinstall a broken agent on Jarvis, then check it answers
- `update status`: installed version, queue and last reported step on Jarvis · `updates`: also check GitHub · `update` (Jarvis + X3) · `update tools` · `update desk` (asks first) · `update everything`. Nightly at 03:15 when idle
- anything else: just talk. Work and questions about a project go to Claude Code or Codex; other questions to the local AI

## Agent tasks

**Agent tasks** (Claude Code or Codex; nothing reaches GitHub without you)
- **Just talk to me.** "what's next on retro", "fix the login bug in x3", "take a look at the project": I work out the project (and remember it for follow-ups), read it with Claude Code or Codex, and bring back a plan. Say `go` to carry it out, or tell me what to change. Questions about a project ("how does scoring work in sixes?") get an answer from the files. Anything new while an agent works waits in line; nothing gets interrupted. `stop` stops the running job.
- `work on <anything>` / `look <project> <question>`: the same, spelled out
- `local ask hub How does the queue work?`: read the existing project copy using Ollama only. `local results`: local-only outcomes in the last seven days.
- `local research check`: try three research questions with the installed Ollama model in a temporary practice project. `local research results`: last completed score.
- `local agent draft hub queue Explain task approval`: design a named research agent from the project skill card. Try it with `local agent ask hub queue What happens after go?`.
- `local agent results hub queue`: see its seven-day record. `local agent use hub queue` selects it for routine local questions. `local agent reset hub` restores the general researcher.
- `plan <project> <what you want>`: read-only; replies with a plan and a task id. Jarvis picks Claude Code or Codex itself (switches when one hits its limit); add `--claude` or `--codex` to choose
- `approve <id>`: carry out that plan in a separate copy on branch `jarvis/<id>`; commits there, never pushes
- `T49: <your answers>`: answer or change a waiting plan; I bring back a revised plan to approve
- `retry <id>`: run a failed, interrupted or stopped task again (also a build that changed nothing)
- `bakeoff fast|agent [tags...] · bakeoff memory <helper-tag> · bakeoff thinking [fresh]`: compare installed models on held-out examples. Agent plans and optional answer replays use the paid Claude judge.
- `training`: how many examples are saved for training my local model (plans, answers, builds, your verdicts)
- `playbook`: what my local model has learned about the agents and how you talk to me (refreshed by `learn`)
- `tasks`: recent tasks · `cancel <id>` (or `stop <id>`): stop a task, no retries · `clear queue`: drop waiting jobs · `discard <id>`: delete its copy and branch
- Ask “how did that go?” for results or “keep going” for the next plan. Review included checks before saying “go ahead with the retro plan” (use your project name).
- `what needs me?`: plans waiting for approval, stopped tasks, and completed work to review in this channel. `attention 2` shows the next page.
- Projects: trading, retro, x3, bridges, hub (Jarvis's own code) (on Jarvis) · sixes and crease (on the PA PC, in its working folders, backed up to GitHub before and after)
- PA PC: `restart pa pc` (you confirm) when `health` says it is stuck at the sign-in screen.
- `kill switch` (you confirm): switches the whole hub OFF (tradingserver, PA PC, then Jarvis). Power buttons bring it back.
- Sixes: `sixes status` · `checkpoint sixes` (backup, also nightly at 02:00) · `build sixes` · `commit sixes` · `push sixes` (these three ask you to confirm)
- **Send me a photo or screenshot** with a plain question (or none): my local eyes answer, nothing leaves the Mac. With project work ("fix this on retro", "think: …") it goes to the agents as before.
- `research <question>` (also "look up …", "search the web for …"): a web answer with numbered sources, by Claude Code's web search (free on the subscription); Perplexity once its key is set, or `with perplexity`. Read-only; web pages can't make me do anything.
- Bridges TEST copy (Base44, sample data): `plan bridges-test <what you want>` or `look bridges-test <question>`, then `go`. Claude Code edits the TEST copy only, with a Base44 checkpoint before and after; the live app is never touched.
- X3 (also in your X3 channel): `x3 brief` (also 07:00) · `x3 week` (also Sundays 18:00) · `x3 permissions` (checked 21:00, tells you only when it changes) · a #staff-chat PT reminder at 17:00 if tomorrow's PT post is missing
- X3 and Bridges: `x3 schedule` (today and tomorrow: sessions with who is in/out, PT slots; I check tomorrow's posts every night at 20:00) · `x3 status` (is the X3 bot up, version, recent errors), `bridges status` (branches waiting for founder review, merged, stuck) · `bridges digest` (preview of the weekly founders' post, Mondays 09:00)
- Crease: `crease status` · `checkpoint crease` (also nightly) · `test crease` · `commit crease` · `push crease` (asks you to confirm)

## Trading desk (paper only)

**Trading Desk**
- `desk report`: each open trade with P&L, pending orders, recent fills · `desk link`: phone page
- `desk status`
- `pause desk` / `resume desk`: paper entries off / on
- `stop desk`, `restart desk`, `start desk`: each asks you to confirm first
