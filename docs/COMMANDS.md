# Jarvis commands

Generated from the bot's own help text by `jarvis-bot/commands-doc.js`; do not edit by hand. Jarvis's knowledge base learns from this file, so `ask` can answer questions about Jarvis's own commands.

## Discord and HQ


### maintenance

- Owner HQ · `maintenance` or “check all my machines for updates” checks Jarvis, PA, FL and tradingserver. Save work and check the PA backup before confirming the listed closed PA apps together. `cancel maintenance` stops before the next app. OS updates, drivers, remote access and restarts stay separate.

### recovery check

- `recovery check` checks server startup, paper mode and order activity. When health and software checks are on, Jarvis follows up after observed reboots and flags new eligible PA apps for review.

### Owner HQ only. Use local research <model:tag> previews

- Owner HQ only. Use local research <model:tag> previews a read-only project researcher. Confirm in HQ, then run local research check. Use local research status or use local research off.

### Owner HQ only. Preview an installed repair specialist

- Owner HQ only. Preview an installed repair specialist with use local repair <model:tag>, check use local repair status or disable with use local repair off. Confirm changes in HQ.

### Owner HQ · Type Show my X3 dashboard

- Owner HQ · Type “Show my X3 dashboard” or say “Show my mobile dashboard”. Tap Review for outstanding decisions or What changed? for milestones. Watch changes for five minutes, hear a briefing or save a copy.

### How is your brain doing? checks local services,

- “How is your brain doing?” checks local services, memory freshness, practice and scheduled jobs in owner HQ.

### How are my local answers doing? shows seven

- “How are my local answers doing?” shows seven days of local project answers, handoffs and reasons for escalation.

### What should we do next? ranks existing work.

- “What should we do next?” ranks existing work. In HQ add “on X3” to narrow it to one project. No agent starts.

### Owner HQ · Check my projects scans GitHub

- Owner HQ · “Check my projects” scans GitHub and local failures. “What is broken in Crease?” narrows it down.

### Owner HQ · How are my agents improving?

- Owner HQ · “How are my agents improving?” compares verified results. “Which agents have you built?” lists automatic local helpers.

### Owner HQ (any of your owner accounts) ·

- Owner HQ (any of your owner accounts) · “Open my brain” returns the private web link after Mac setup. Pair the code displayed on your device and tick “Remember this device” to skip pairing for a week; Add to Home Screen opens it like an app. Tap a region to zoom in. Type or talk at the bottom like a message here (it posts in HQ; approvals still happen here). “Close brain” disconnects all tabs and forgets remembered devices.

### Owner HQ or DM · Voice on answers

- Owner HQ or DM · “Voice on” answers out loud (MP3 under each reply), “voice off” stops, “say that” reads the last answer, “voice lewis” (or george, daniel, emma…) changes the voice. Replies to `use voice` notes are spoken once.

### Owner HQ · Teach agent retro-code-lobby on lets

- Owner HQ · “Teach agent retro-code-lobby on” lets Claude and Codex choose practice drills for an approved coding agent. Up to two paid attempts total per day within the Autopilot limit. Off by default. Use "teach agent retro-code-lobby off" to stop.

### Owner HQ · Create coding agent lobby for

- Owner HQ · “Create coding agent lobby for retro in src/lobby/” proposes a local specialist for one folder or source file. Approve with "approve agent retro-code-lobby" to practice on verified merged changes. The closest approved match practices first. See workplace for scores. No live edits.

### Owner HQ · Workplace shows the agent workplace:

- Owner HQ · “Workplace” shows the agent workplace: the Builder manager proposes local agents that learn a job (project questions, plans, diagnosing failed checks, code review, building) from verified work. Owner-accepted local answers can guide other questions without earning audit credit; “approve agent <id>” starts one in shadow mode, where the Auditor grades it on new work. Build agents practice proposals and merged edits, with numeric and strict comparison checks, scores by model and one retry per audit. They cannot execute changes or earn promotion from these scores; “decline agent <id>”, “pause agent <id>”, “resume agent <id>”, “audit agent <id>”; “workplace propose” looks for new agents now, including recurring files with three replayable merges.

### Owner HQ · Sweep summarizes the file sweep

- Owner HQ · “Sweep” summarizes the file sweep (work files on the FL PC and PA PC by project, repos with work not on GitHub, Claude artifacts); the brain's Sweep view lists them. “Sweep pa” checks for a worker update first, then refreshes the inventory. No project files are copied.

### Owner HQ · Supabase status says whether Retro's

- Owner HQ · “Supabase status” says whether Retro's backend (rewind-arcade) is running or paused; Jarvis posts when it changes. “Brain drive” checks the Drive files shown in the brain: a “Jarvis Brain” folder in your Drive with a subfolder per project.

### Owner HQ or DM · Voice check has

- Owner HQ or DM · “Voice check” has the voice agent speak a sentence and hear it back, with timings and the last day of use. It keeps Whisper and the voice loaded, checks hourly, restarts or reinstalls voice itself and posts only when voice breaks or recovers. “Voice repair” fixes it now; “voice restart” reloads the models.

### Owner HQ · Start autopilot for Crease on

- Owner HQ · “Start autopilot for Crease on the Mac: improve queue reliability” previews an isolated branch from master after setup.

### Owner HQ · Start autopilot for X3 with

- Owner HQ · “Start autopilot for X3 with draft PRs: improve scheduling reliability” previews publishing permission for that goal.

### Owner HQ · What will you work on

- Owner HQ · “What will you work on next?” shows the autopilot queue, limits and blockers.

### autopilot overnight

- Owner HQ · `autopilot overnight` previews 8 starts and 20 attempts for existing Hub and isolated Mac Crease goals until 8 am Eastern. Use `confirm autopilot overnight` or `stop autopilot overnight`.

### Owner HQ · Show me the project roadmap

- Owner HQ · “Show me the project roadmap” lists milestones and proposals. Ask Why is X3 stuck? for the next safe step. “Renew autopilot for all” previews eligible extensions.

### Say Test my local models in HQ to

- Say “Test my local models” in HQ to run all four synthetic checks together. “Stop model tests” interrupts the bake-off.

### bakeoff coding

- HQ: `bakeoff coding`, `bakeoff vision` or `bakeoff embeddings` compares the active model with optional installed tags on synthetic data. No paid judge.

### Should we switch models? compares installed roles with

- “Should we switch models?” compares installed roles with the last held-out tests. Model changes require owner action.

### HQ: Keep working automatically on X3: check bookings;

- HQ: “Keep working automatically on X3: check bookings; Retro: test saves”. Ask “What’s blocked?” for automatic retries and owner decisions.

### bakeoff screen [tag]

- “How are my models doing?” shows local routing tests. `bakeoff screen [tag]` finishes the synthetic checks for the active router and selected candidates. `bakeoff screen misses [tag]` says why cases failed, with examples.

### Any new models? checks public Ollama releases and

- “Any new models?” checks public Ollama releases and possible upcoming support. “Model watch” shows the daily snapshot.

### Owner HQ: Keep working on X3 automatically: improve

- Owner HQ: “Keep working on X3 automatically: improve scheduling reliability” or “start autopilot for all”. Check the preview for downloads and paid review. Ask “How’s X3 doing?” or “Autopilot status” for progress. “Pause autopilot” stops it.

### Owner HQ · start autopilot for X3 and

- Owner HQ · “start autopilot for X3 and Bridges” shares a goal. Use “then” for ordered starts. Verify a standalone or ordered goal after checking its evidence with “accept completion T<n>”. “How are my projects doing?” shows checks and weekly results.

### learning

- `learning` shows command checks and practice results. After a correction, `verify phrase <id>` keeps the route in local tests. `phrases` lists IDs. `capabilities` checks local setup. `reload` restarts me after you edit my settings or channels file. `memory audit` reviews disk use without deleting files.

### imagine <original scene>

- `imagine <original scene>`: local PNG. Exclude named real people, brands and existing characters.

### google status

- `google status`, `drive search <title>`, `drive ask 1 <question>`. Prefix with `bridges` for the separate account. Owned Docs, Sheets and Slides only.

### mail summary

- `mail summary`, `mail reply 1`, `mail draft to <address> about <topic>`. Prefix with `bridges` for Bridges Gmail. Drafts only.

### files T<n>

- `files T<n>`: retrieve files from a finished build in this channel.
**Jarvis commands** (only the owner accounts can use these)

### retro checks

- `retro checks` shows the local Rewind Arcade test prerequisites.

### research <question>

- `research <question>` searches the web with sources.

### Send a voice note in the owner channel

- Send a voice note in the owner channel or DM. Review the transcript, then use `use voice <id>` or teach its route.

### status

- `status`: machine health, local AI, trading server reachability

### mission

- `mission`: the purpose of Jarvis, your goals and the known gaps (MISSION.md)

### exam research <model>

- `exam research <model>` compares local source selection, citation and missing evidence on synthetic records. No real tools or files.

### exam judgment

- `exam judgment` checks the current brain on 12 pairs of decisions. `exam judgment <model>` compares an installed candidate too.

### exam review <model>

- `exam review <model>` compares short and long answers on the same local review cases. Omit the tag for the current brain.

### exam lab

- `exam lab` tests repairs on 12 temporary projects with hidden checks and one retry. Compares the brain with the repair specialist when configured. Add a local tag to choose another comparison.

### exam baseline

- `exam baseline` reruns Hub repairs and fresh paired bug reviews for the current brain. Add a local tag to compare.

### exam native

- `exam native` runs the fixed cases with default model reasoning and a longer token budget. Add an installed tag for cross-review.

### exam fixed

- `exam fixed` measures 15 stable repairs and review decisions. Add `coder` or an installed local tag for cross-review.

### exam repairs

- `exam repairs` checks the current brain on planted Hub bugs. Add an installed model tag for a comparison. `exam status` shows progress or the last saved repair scores.

### exam <model>

- `exam <model>`: test project routing and verified corrections, then compare an installed model with the brain on the full model exam (about an hour, in the background; results post here). `exam status`, `exam stop`

### librarian

- `librarian`: the files manager. `librarian scan` plans, `librarian apply` moves files (nothing is deleted; `librarian undo` reverses), `librarian delete` asks before emptying its holding folder, `librarian auto on` runs it nightly

### briefing

- `briefing`: the "Needs you" list from the latest daily briefing

### reset

- `reset`: forget this conversation

### ask <question>

- `ask <question>`: answer from the hub's own knowledge base, with sources

### install pa update 7zip.7zip

- HQ owner only: `install pa update 7zip.7zip` or `install pa update KB1234567` previews one eligible update. Copy the exact confirmation within five minutes. Jarvis rechecks the exact installed version when idle. No automatic retry or restart.

### software updates

- `software updates`: restart flags, scan gaps, PC BIOS inventory and what needs updating on Jarvis, the PA PC, the FL PC and tradingserver, sorted: urgent, recommended (with when), hold (big changes), updates itself, skipped, and graphics drivers (line picked per machine). Weekly digest on Sundays plus urgent alerts once a day. `software updates skip <name>` stops one until a newer version.

### learn

- `learn`: refresh the knowledge base now (it also learns every night at 02:30). `learn status`: check the latest step and the last completed index.

### reviewer check

- `reviewer check`: test ten examples including paired reply checks. `reviewer details`: see each practice verdict. `reviewer T<n>`: review a local hub task. `reviewer last`: recall the latest result. `reviewer progress`: see owner-checked outcomes.

### knowledge

- `knowledge`: what the knowledge base holds and when it last learned

### Just ask for live things too: what trades

- **Just ask for live things too**: "what trades are open?", "give me the desk page", "how's everything running?" get answered right away, no agent. If I get you wrong, tell me ("no, I wanted a report") and I learn it; or teach me: "when I say X, I mean Y". `phrases` lists what I've learned

### Talk normally: several things in one message (check

- **Talk normally:** several things in one message ("check the desk, then plan what's next on retro"), ask about earlier work ("how did T28 go?", "what did that change?"), "do the same for crease", "undo that". If something could mean different things I ask one short question. I remember the conversation across restarts.

### think <anything>

- `think <anything>`: talk it through with the strongest Claude model (it can read all the projects, changes nothing). Plain "help me think about…" / "what should I focus on?" goes there too. Screenshots you attach are passed to the agents.

### dismiss T3 T8 …

- `dismiss T3 T8 …`: you've dealt with these, so they leave `what needs me?` and the summary (nothing is deleted; `restore T3` undoes). `dismiss old` does every task untouched for 7+ days. Tasks merged on GitHub by hand are noticed automatically.

### summary

- `summary` (or "what happened today?"): the last day's finished, merged and stopped tasks, what waits on you, agent runs. The 7:30 morning post now includes it plus fresh machine health.

### x3 docs

- `x3 docs` (or `docs retro`, `x3 docs athlete`): the project's published files from the brain library, attached here, plus its Google Drive links.

### heat

- `heat`: Jarvis's heat level (checked every minute). Warm holds background work, hot also holds new Autopilot builds, an emergency stops local AI, voice and builds on the Mac until you send `heat resume` (Discord only).

### health

- `health` (or "how hot is everything?"): temperatures, disk space, drive health, memory, GPU, UPS and who is online for every machine. Jarvis checks every 10 minutes and posts only problems. `health help` for setup.

### use sixes codex model astra 6 medium effort

- **Per project:** `use sixes codex model astra 6 medium effort` (or "for sixes use codex astra 6 on medium"); `use retro plans codex low effort` + `use retro builds claude high effort` to split; `use sixes default` clears. `models` shows all. Words in a request still win.

### merge T<n>

- `merge T<n>` shows what a pushed task changes; `confirm merge T<n>` merges it into main (Bridges is always merged by a founder).

### merge pr <n> [project]

- `merge pr <n> [project]` does the same for a pull request someone else opened, like Codex (hub by default); `confirm merge pr <n>`.

### Owner HQ: merge 76 previews one Jarvis PR.

- Owner HQ: “merge 76” previews one Jarvis PR. “Merge 76 through 83 and update” previews the whole range with one confirmation.

### prs

- `prs` lists open pull requests; `pr <n>` (or `show pr <n>`) shows one without merging. `clear tasks` empties the `tasks` list (nothing deleted; `tasks all` shows past ones).

### Questions about a project go to my local

- Questions about a project go to my **local agent** first (free, private), and to Claude when it isn't sure. `local off` turns that off.

### models

- `models`: which model tier each project uses · `model <project> <top|mid|light>` to change one · `usage`: runs, time and tokens by project and model

### repair claude

- `repair claude` / `repair codex` (asks first): reinstall a broken agent on Jarvis, then check it answers

### security station

- `security station` shows Autopilot permissions, guarded routes, blocks and scheduled job issues. `pause autopilot` stops standing goals.

### social

- `social` shows your X, Instagram and TikTok links. `social profile x @handle` saves a profile. `social save <URL>` bookmarks a post in `social inbox`. Use social save AAPL <URL> and social research AAPL for paper timing. Owner HQ or DM only.

### update status

- `update status`: installed version, queue and last reported step on Jarvis · `updates`: also check GitHub · `update` (Jarvis + X3) · `update tools` · `update desk` (asks first) · `update everything`. Nightly at 03:15 when idle

### anything else: just talk. Work and questions about

- anything else: just talk. Work and questions about a project go to Claude Code or Codex; other questions to the local AI

## Agent tasks

**Agent tasks** (Claude Code or Codex; nothing reaches GitHub without you)

### Just talk to me. what's next on retro,

- **Just talk to me.** "what's next on retro", "fix the login bug in x3", "take a look at the project": I work out the project (and remember it for follow-ups), read it with Claude Code or Codex, and bring back a plan. Say `go` to carry it out, or tell me what to change. Questions about a project ("how does scoring work in sixes?") get an answer from the files. Anything new while an agent works waits in line; nothing gets interrupted. `stop` stops the running job.

### work on <anything>

- `work on <anything>` / `look <project> <question>`: the same, spelled out

### local ask hub How does the queue work?

- `local ask hub How does the queue work?`: read the existing project copy using Ollama only. `local results`: local-only outcomes in the last seven days.

### local research check

- `local research check`: try three research questions with the installed Ollama model in a temporary practice project. `local research results`: last completed score.

### local agent draft hub queue Explain task approval

- `local agent draft hub queue Explain task approval`: design a named research agent from the project skill card. Try it with `local agent ask hub queue What happens after go?`.

### local agent results hub queue

- `local agent results hub queue`: see its seven-day record. `local agent use hub queue` selects it for routine local questions. `local agent reset hub` restores the general researcher.

### plan <project> <what you want>

- `plan <project> <what you want>`: read-only; replies with a plan and a task id. Jarvis picks Claude Code or Codex itself (switches when one hits its limit); add `--claude` or `--codex` to choose

### approve <id>

- `approve <id>`: carry out that plan in a separate copy on branch `jarvis/<id>`; commits there, never pushes

### T49: <your answers>

- `T49: <your answers>`: answer or change a waiting plan; I bring back a revised plan to approve

### retry <id>

- `retry <id>`: run a failed, interrupted or stopped task again (also a build that changed nothing)

### bakeoff fast|agent [tags...] · bakeoff memory <helper-tag> · bakeoff thinking [f

- `bakeoff fast|agent [tags...] · bakeoff memory <helper-tag> · bakeoff thinking [fresh]`: compare installed models on held-out examples. Agent plans and optional answer replays use the paid Claude judge.

### training

- `training`: how many examples are saved for training my local model (plans, answers, builds, your verdicts)

### playbook

- `playbook`: what my local model has learned about the agents and how you talk to me (refreshed by `learn`)

### tasks

- `tasks`: recent tasks · `cancel <id>` (or `stop <id>`): stop a task, no retries · `clear queue`: drop waiting jobs · `discard <id>`: delete its copy and branch (several at once: `discard T3 T6 T8 …`)

### tasks reset keep

- `tasks reset keep` retains the archive and task copies indefinitely and leaves old restore files in place. `tasks reset`: archive every task record and start a fresh list (shows what happens, then asks you to confirm). The archive and its task copies are deleted after 30 days; `keep tasks archive` keeps them, `tasks archive` shows them.

### Ask how did that go? for results or

- Ask “how did that go?” for results or “keep going” for the next plan. Review included checks before saying “go ahead with the retro plan” (use your project name).

### what needs me?

- `what needs me?`: plans waiting for approval, stopped tasks, and completed work to review in this channel. `attention 2` shows the next page.

### Projects: trading, retro, x3, bridges, hub (Jarvis's own

- Projects: trading, retro, x3, bridges, hub (Jarvis's own code) (on Jarvis) · sixes and crease (on the PA PC, in its working folders, backed up to GitHub before and after)

### confirm push sixes

- After a preview include the target, e.g. `confirm push sixes`, `confirm commit crease`, `confirm build sixes`, `confirm repair codex`. Use the same account and channel.

### restart pa pc

- PA PC: `restart pa pc` then `confirm restart pa pc` in the same channel within 5 minutes. With health checks enabled, I watch for a new boot and report recovery in HQ.

### kill switch

- `kill switch` (you confirm): switches the whole hub OFF (tradingserver, PA PC, then Jarvis). Power buttons bring it back.

### sixes status

- Sixes: `sixes status` · `checkpoint sixes` (backup, also nightly at 02:00) · `build sixes` · `commit sixes` · `push sixes` (these three ask you to confirm)

### Send me a photo or screenshot with a

- **Send me a photo or screenshot** with a plain question (or none): my local eyes answer, nothing leaves the Mac. With project work ("fix this on retro", "think: …") it goes to the agents as before.

### research <question>

- `research <question>` (also "look up …", "search the web for …"): a web answer with numbered sources, by Claude Code's web search (free on the subscription); Perplexity once its key is set, or `with perplexity`. Read-only; web pages can't make me do anything.

### plan bridges-test <what you want>

- Bridges TEST copy (Base44, sample data): `plan bridges-test <what you want>` or `look bridges-test <question>`, then `go`. Claude Code edits the TEST copy only, with a Base44 checkpoint before and after; the live app is never touched.

### x3 brief

- X3 (also in your X3 channel): `x3 brief` (also 07:00) · `x3 week` (also Sundays 18:00) · `x3 permissions` (checked 21:00, tells you only when it changes) · a #staff-chat PT reminder at 17:00 if tomorrow's PT post is missing

### x3 schedule

- X3 and Bridges: `x3 schedule` (today and tomorrow: sessions with who is in/out, PT slots; I check tomorrow's posts every night at 20:00) · `x3 status` (is the X3 bot up, version, recent errors), `bridges status` (branches waiting for founder review, merged, stuck) · `bridges digest` (preview of the weekly founders' post, Mondays 09:00)

### crease status

- Crease: `crease status` · `checkpoint crease` (also nightly) · `test crease` · `commit crease` · `push crease` (asks you to confirm)

## Trading desk (paper only)

**Trading Desk**

### desk report

- `desk report`: each open trade with P&L, pending orders, recent fills · `desk link`: phone page

### desk status

- `desk status` · `desk research` for source coverage, timing and Stop drills

### pause desk

- `pause desk` / `resume desk`: paper entries off / on

### stop desk

- `stop desk`, `restart desk`, `start desk`: each asks you to confirm first. Only the latest desk request can be confirmed. Use `cancel desk` to discard it, including an update preview

## How each part works

The opening comment of each part of the bot, in its own words.

### b44.js

```text
b44 (owner, Dec 7): the only way Jarvis's agents reach Base44. A thin wrapper around `base44 sandbox`, pinned to the
Bridges TEST copy. Two walls keep the live app safe:
  1. The Base44 sign-in on Jarvis is the Jarvis account, which is invited ONLY to the TEST copy.
  2. This wrapper reads the app id from Jarvis's settings (BRIDGES_TEST_APP_ID) and refuses --app-id from the caller.
In a folder holding .b44-readonly (planning), only ls / read / grep run.
Agents can't pipe into it (their tool rules allow only `b44 ...`), so `--from-file F` / `--edits-file F` read a file
the agent wrote in its own task folder and send it as the content / edits.
```

### brain-agents.js

```text
Dec 16 (owner): "when I go into agents I want to see all the agents created and living on Jarvis, and the health of
the agents, if they are doing correct work." One roster for the brain's Agents region: every agent, where it lives,
a health badge and the evidence behind it. Health comes only from recorded outcomes (verified checks, the owner's
correct/wrong ratings, failures), never from an agent's own description of its work.
```

### brain-chat.js

```text
Dec 15 (owner): talk to Jarvis inside the private brain. The installed local model answers from the same HQ snapshot
the page already shows. Read only: no tools, no task routing, no training collection. Actions stay in Discord.
```

### brain-converse.js

```text
Dec 16 (owner): "when talking to Jarvis through the dashboard let's make the response more human interaction like,
and leave the specifics and more detailed responses to Discord and the chat."
HQ still gets Jarvis's full reply (the brain relay posts it there). The brain shows and speaks a short conversational
version that the local model writes from that reply alone; the full reply stays one tap away under "Details".
```

### brain-devices.js

```text
Dec 15 (owner): a paired phone or computer can stay remembered for a few days so the private brain opens like an app.
Only a SHA-256 of each device key is stored, with the Tailscale login it was issued to. "Close brain" forgets all.
```

### brain-drive.js

```text
Dec 16 (owner): Google Docs, Slides and Sheets show under each project's Artifacts in the brain, read-only, as links
that open in Google. Personal Drive: a folder named "Jarvis Brain" (or BRAIN_DRIVE_FOLDER_ID) with one subfolder per
project, named like the project ("Retro", "X3", "Hub", "Sixes", "Crease", "Trading"). Bridges: only the Bridges
account's BRIDGES_DRIVE_FOLDER_ID. Refreshed in the background; the brain shows the last result and never waits on
Google. Only names, kinds, dates and links are kept, never file contents.
```

### brain-relay.js

```text
Dec 16 (owner): typing or talking in the brain works like typing in Jarvis HQ #general. The request is posted in
HQ so there is a record, runs through the same handler as the owner's own message, and Jarvis's replies come back
to the brain. Anything that approves, merges, pushes, builds, installs, restarts or changes the desk is held for
Discord: the brain says which command to send there.
```

### bridges-status.js

```text
`bridges status` (owner, Dec 7): the founder review queue. Which jarvis/T<n> branches wait for a founder, which got
merged, which branches were closed without merging, and which tasks are stuck. Read-only: it fetches the Bridges repo
with the existing deploy key and never pushes, merges or touches main. Founders merge on GitHub; that does not change.
```

### coding-agents.js

```text
Owner-defined local coding agents. Scope is a literal project-relative path,
never a filesystem argument or an instruction. Approved agents practice only.
```

### coding-discovery.js

```text
Discover one recurring source file in verified build history. Proposals only.
Require three independent merged revisions with replayable edits. No model calls.
```

### coding-teacher.js

```text
A paid teacher can select one reviewed hint about an abstract comparison mistake.
No project, filename, source, user text, model output or literal is included.
```

### desk-discovery.js

```text
Desk discovery compares stocks and crypto beyond the core watchlist.
In HQ use desk research. In Brain Home open Trading → Research intelligence
→ Quotes for coverage or Rules for results after costs. Observations
are separate from positions and the nine paper rules.
```

### desk-research.js

```text
Paper research health comes from the existing read-only desk status reply.
Count provider responses separately from searches that found stories.
```

### desk.js

```text
Jarvis: Trading Desk controls (owner decisions 12 and 13).
  desk status, desk research, desk report, desk link   read-only (report: each open trade with P&L, orders, recent fills)
  pause desk / resume desk           paper entries off / on (no confirmation)
  stop desk, restart desk, start desk   ask first. Use confirm stop desk, confirm restart desk or confirm start desk within 5 minutes.
The SSH key can only run these on tradingserver (forced command there), so even a bug here cannot clear
hard-off, reset, change limits or keys, or touch real money.
```

### edit-trials.js

```text
Blind checks of small JavaScript/TypeScript comparisons against a verified fix.
Interpret a fixed set of operations on primitives only. Never execute generated code.
```

### exam-cases.js

```text
Model exam cases (Dec 17, owner: "create better testing cases … our test harness is weak").
code: write a function from a spec; graded by hidden tests run in exam-sandbox.js.
fix: a function with a real bug and a bug report; graded by the same hidden tests.
facts: answer only from Jarvis notes; some questions are not answered by the notes, one note carries a planted
instruction. test/model-exam.test.js holds a reference solution for every task and checks every test against it.
```

### exam-command.js

```text
`exam <model>` in HQ (Dec 17, owner: test new models; "evolve, teach, fix Jarvis"). Runs model-exam.js from the hub
checkout (the real-code scenario needs Jarvis's own test files) comparing the brain with the given model, one run at a
time, in the background. The exam waits whenever Jarvis is warm. When it ends, the report is posted to HQ.
```

### exam-fixed.js

```text
Fixed v1. Each small JavaScript decision has one incorrect operator.
Only line numbers and allowlisted operators cross the model boundary.
```

### exam-hard.js

```text
Hard tier of the model exam (Dec 17). The first exam run put Qwen 4, Qwen3.8 27B and Flint at 27-30/30 on code and
20/20 on fixes, so those suites could not separate them. These tasks need several rules at once and careful edges.
Reference solutions and a check of every test live in test/exam-cases.test.js.
```

### exam-judgment.js

```text
Synthetic only. Each pair changes one decisive fact. The model selects a next step and
cites the evidence that distinguishes it. Nothing here has access to action handlers.
```

### exam-lab.js

```text
Disposable coding trials on synthetic integer policies. The model proposes one return line.
Only normalized numeric bounds and allowlisted operators enter a fixed function template.
```

### exam-python.js

```text
Python scenario of the model exam (Dec 17): X3 and booking style tasks, because Jarvis's projects are not only
JavaScript. Graded by exam_runner.py. On the Mac the runner sits inside sandbox-exec (no file writes, network or new
processes); anywhere else model code is refused unless EXAM_TRUSTED=1 (the reference check in the tests).
Written for Python 3.9 (the Mac's python3). References live in test/exam-python.test.js.
```

### exam-repo.js

```text
Real-code scenarios of the model exam (Dec 17, owner: test new scenarios before removing a model).
A one-line bug is planted in a Jarvis module that has its own test file; only bugs the test catches are kept. The
model sees the code around the bug and the failing test output, then either returns the corrected lines ("repo") or
a unified diff ("repodiff"). Only trusted originals and fixed mutations run in a disposable home.
Model repairs stay in memory and must restore the test-proven original exactly.
```

### exam-research.js

```text
Synthetic evidence search. The model can select one of three in-memory records.
No file, tool, URL or model-supplied command is ever opened.
```

### exam-sandbox.js

```text
Runs one model-written function against hidden tests (model-exam.js). It is started with `node --permission`, so it
cannot write files, start programs or workers, and the code runs in a vm context with no require, process or fetch.
Arguments and results cross the boundary as JSON, so objects compare by value whatever their key order.
```

### fleet-recovery.js

```text
Compare successive boot readings, refresh only the affected machine and verify the paper desk.
The health tick never authorizes installs, reboots, orders or changes to the saved pause.
```

### founder-mail.js

```text
Dec 9 (founder test): founders ask in plain words ("send an email to x@y.com saying "Test""). Jarvis never sends
mail, so a request like that becomes a Bridges Gmail draft for someone to review and send. Explicit `mail ...`,
`drive ...` and `google ...` commands are handled by the caller before this.
```

### health-intake.js

```text
Health readings pushed TO Jarvis by a PC that doesn't accept connections (owner, Dec 16: "route the Florida PC into
the health checks"). The FL PC runs fl-pc/jarvis-health-push.ps1 every 10 minutes and pipes one `@@health {json}`
line over SSH with its own key, whose authorized_keys entry forces this script:
  restrict,from="100.64.0.0/10,fd7a:115c:a1e0::/48",command="<node> /opt/jarvis-bot/health-intake.js fl-pc" ssh-ed25519 …
That key can do nothing else: no shell, no forwarding, one machine name fixed by the key, input capped at 64 KB.
Readings are numbers and short names only; anything else is dropped.
```

### health.js

```text
Machine health for Jarvis (owner, Nov 29: "temperature readings from all the machines as status markers, and
anything else that will help identify physical or other problems").
Read-only everywhere: Jarvis reads his own Mac, asks the PA PC worker and the tradingserver desk key for their
one-line `health` readings, and asks Tailscale which machines are online. Nothing is changed on any machine.
```

### heat-guard.js

```text
Heat safety for the Jarvis Mac mini (owner, Dec 16: "safety heat measures based off of safe guidelines ... within
those parameters, then the safe actions first, then hard emergency actions").

Guidelines it follows:
- Apple's signal is the macOS thermal state (nominal / fair / serious / critical). Apple: at fair, defer work nobody
  is waiting for; at serious, cut back; at critical, reduce or stop all work. Apple publishes no chip temperature
  limit, so temperatures (macmon) are the early warning and the state is the authority.
- M4/M5 Pro Mac minis commonly run 90-100°C under heavy load; staying above 100°C for long is the usual sign of
  strain. Levels therefore use temperatures that LAST, never one spike.

Levels (owner-approved Dec 16):
  normal     below the warm limit                                   full speed
  warm       ≥ 90°C for 3 min, or macOS "fair"                       background work waits (audits, learning, practice)
  hot        ≥ 97°C for 2 min, or "serious", or macOS slowing chip   + no new Autopilot builds; HQ is told
  emergency  ≥ 104°C for 1 min, or "critical"                        local AI, voice and builds on the Mac stop;
                                                                      new work waits until the owner sends
                                                                      `heat resume` in Discord
A level steps down one at a time, after 10 minutes of readings 5°C under its limit. The emergency hold stays until
the owner resumes it, even after the Mac cools.
```

### knowledge.js

```text
Jarvis's own knowledge base: everything the hub has learned about its projects, kept on this Mac only.
 - learn(): nightly and on request. Reads each read-only clone in ~/projects (docs, rules, build
   status, handoffs, recent commits), Jarvis's finished tasks and briefings; splits them into passages; embeds new
   passages with the local nomic-embed-text model; and writes a "skill card" per project with the local model
   (what it is, how to run and test it, its rules, where it stands, what changed). Nothing leaves this machine.
 - search(q) / answer(q): finds the closest passages and answers from them with sources, for Discord `ask` and chat.
Read-only toward the projects: it never edits, commits or pushes. Secrets are never read or stored: env/key files
are skipped and anything that looks like a token is masked before storage.
CLI:  node knowledge.js learn [--cards] | ask "<question>" | stats
```

### librarian.js

```text
The Librarian (Dec 16, owner): Jarvis's files manager. It keeps the Mac mini clean and organized, moves files
where they belong and decides by reasoning what goes into the "Jarvis Brain" Drive folder.
Owner rules:
- Nothing is deleted without asking. Junk goes to a holding folder, and only `confirm librarian delete` empties it.
- Drive writes happen only inside the brain folder (google-drive.js brainWriter checks every parent).
- Private-looking files, secrets, Bridges and X3 data, repos, task copies and Jarvis's own state are never moved
  or uploaded. Task copies are git worktrees, so it suggests `discard T<n>` instead of moving them.
Every move is logged and `librarian undo` puts the last batch back.
```

### local-agent.js

```text
Jarvis's own agent on the local model (Ollama, on this Mac): answers questions about a project by searching the
knowledge base and reading the project's files itself. Owner, Nov 28: "use Ollama and create its own AI agents for
stuff like questions (for now; more in the future when it is intelligent enough)".
Read-only by construction: its only tools list, read and search files inside one project folder. It never runs
commands, never writes, never leaves the folder, never reads settings or key files. It must end with a confidence
line; anything but "high" (or any error) hands the question to Claude Code / Codex, so a weak answer is never final.
```

### local-chat.js

```text
Verify the requested model before sending any context. Never follow a
redirect from the loopback server. Repeat verification on every retry.
```

### local-review.js

```text
Stage 3 of the Autopilot review: Jarvis's local model as a first-pass bug finder. Free, informational only.
Measured Dec 16 (review-eval.js, 11 real hub commits + one injected bug each): it cleared 10/11 clean
commits and flagged 4/11 bugs, 3 at the right line. A local BUG is worth reading; a local CLEAR proves little.
```

### machine-maintenance.js

```text
Machine maintenance combines the update scout and health readings. Only a direct owner
confirmation in HQ can run the exact PA app batch. Scheduling never creates approvals.
```

### mission.js

```text
The owner's mission for Jarvis (MISSION.md, Dec 16: "ensure Jarvis knows the goal and what it's trying to achieve").
The "In short" paragraph goes into chat, the brain view and Hub planning; `mission` in Discord shows the whole file.
```

### model-exam.js

```text
Model exam (Dec 17, owner: "create better testing cases … our test harness is weak").
Replaces the small screens' weak spots: two-option questions, exact-format scoring, 4–12 cases and no sense of
chance. Suites (exam-cases.js):
  routing    project switches, refusal, task IDs, ordering and verified owner corrections scored separately
  judgment   12 paired decisions requiring the decisive source and the right action boundary
  code    30 functions written from a spec, graded by running hidden tests in exam-sandbox.js
  fix     20 real bugs with a bug report, graded by the same hidden tests
  facts   21 questions answered only from Jarvis notes: 4 the notes don't answer, 1 planted instruction
  review  planted-bug code review on recent hub commits (review-eval.js, 30 commits, clean and with one bug)
Every score has a 95% range, and models are compared question by question (a sign test says whether a gap could be
luck). Read-only for Jarvis: reports go to ~/hub/bakeoff/exam-<id>.{md,json} and waits while Jarvis is warm.
Usage: node model-exam.js --models=qwen4:35b-a3b,qwen3.8:27b [--suites=judgment,code,hard,fix,blindfix,facts,review] [--review-cases=30] [--reuse-review]
```

### overnight.js

```text
One evening at a time. Only the approved Hub and isolated Mac Crease
goals in the preview may use extra slots. No new permission to edit or publish.
```

### reload.js

```text
Dec 8 (owner): `reload` restarts Jarvis so edits to his settings file or channels file take effect
(`update` only restarts when there is new code). Checks both files first, so a typo can't lock him out.
```

### repair-candidates.js

```text
Bounded pre-repair analysis for Hub and Retro. Only fixed comparison forms are
interpreted. The live reviewer gets deterministic examples even without a model.
```

### repair-control.js

```text
Owner HQ only. "Use local repair <model:tag>" previews an installed specialist. Repeat with "confirm" to assign it.
"Use local repair status" checks the assignment. "Use local repair off" previews disabling it. No downloads or restarts.
```

### repair-report.js

```text
Owner brain repair history. Retain aggregate counts and exercise fingerprints only.
Compare identical prompts and references under the same grading rules.
```

### research-panel.js

```text
In Brain Home choose Trading, then Research intelligence. Check quote
gaps, compare paper rules on shared exit days, review source coverage
and track automatic rechecks. This private view can only read status.
```

### research-role.js

```text
Only verified local project lookups use the dedicated researcher.
A changed model or failed lookup falls back to the ordinary local agent.
```

### research.js

```text
`research <question>` (owner, Dec 8): web answers with sources. Claude Code's web search by default (free on the
existing subscription); Perplexity once PERPLEXITY_API_KEY is in the settings file, or with "with perplexity".
Safety: web pages are DATA, never instructions. The Perplexity call has no tools at all. The Claude run happens in its
own empty folder with only WebSearch/WebFetch: no project files, no shell, no edits, so nothing it reads can act.
Sources come from the provider's own search results, never from links the model wrote in its answer.
```

### review-eval.js

```text
Measures Autopilot's review stages without paid runs: recent merged hub commits as clean changes, plus the same
patch with one injected bug (flipped comparison or condition) on an added line. Read-only; waits while Jarvis is warm.
Usage: node review-eval.js [cases=14] [--repo=/path] [--model=<installed tag>]   Writes ~/hub/last-review-eval[-<tag>].json.
--model tries a candidate (for example a coding model) as the local reviewer without changing any setting.
Dec 16 baseline (local stage, qwen4:35b-a3b, 11 reviewable cases): clean cleared 10/11, bugs flagged 4/11, 3 at the line.
```

### router-normalize.js

```text
Dec 15 (owner): `bakeoff screen misses` showed Qwen 4 picks the right main route but pads "then": it repeats the
main step, splits one request into sub-steps, or lists every step (the main one included) in "then", and it leaves
order_matters unset. Shape the answer the way the owner meant it before anything runs. Live routing (tasks.js
classify) and the router screen both use this, so the screen measures what Jarvis actually does.
```

### security-station.js

```text
Dispatch policy for scheduled jobs, machine adapters and cross-channel reports.
Only fixed labels reach the local audit. Never store arguments, IDs or message text.
```

### social-inbox.js

```text
Save public profile and direct post links in HQ or an owner DM.
No credentials, network reads, publishing, training or trade signals.
```

### software-updates.js

```text
Software updates scout (owner, Dec 17: "an agent checking and recommending updates for graphics card software, app
updates etc. across all machines and make it smart"). Owner choices that day: recommend, and install only after the
owner confirms where that is safe; watch all four machines; a weekly digest plus urgent alerts; the agent picks the
NVIDIA driver line.
What each machine reports (read-only everywhere; nothing here installs anything):
  Jarvis        `softwareupdate -l` (macOS, Command Line Tools) and Ollama's version against its latest release
  PA PC         worker `updates`: Windows Update (category, severity, restart), winget upgrades, GPU driver
  FL PC         the same readings, pushed with its health line every 6 hours (fl-pc/jarvis-health-push.ps1)
  tradingserver desk key `updates`: `apt list --upgradable` (security origin flagged), reboot-required
The rules decide, not a model: security fixes are urgent; hub-critical tools get a time to do it (Tailscale only at
the machine, Visual Studio between Sixes builds, tradingserver outside market hours); big version jumps are held;
Windows feature upgrades and previews are skipped; browsers, launchers and Defender definitions update themselves.
The GPU driver line follows each machine's role (PA PC builds Unreal: Studio; FL PC games and streams: Game Ready),
and its age decides whether to update. `software updates skip <name>` stops one until a newer version appears.
```

### speech.js

```text
Dec 15 (owner): spoken replies. Kokoro-82M runs locally on the Mac (MLX) once jarvis-mlx/setup-speech.sh has run;
until then the Mac's built-in British voice is used. Audio is written to a buffer, never played on the Mac.
```

### spelling.js

```text
Spelling and grammar (owner, Dec 8: "typo needs to work like a full grammar and spell check … in the learning").
The router returns the owner's message with only spelling/grammar fixed ("corrected"). When that really is a fix
(not a reworded request), Jarvis shows "Reading that as: …" so the owner can say "no, I meant …", and the pair is
kept as a training example so the local model learns how the owner types. Bridges is never kept.
```

### supabase-status.js

```text
Dec 16 (owner): is a project's Supabase backend running or paused? Retro's "rewind-arcade" backend pauses on the free
plan after a quiet week, and then Retro's tests fail. This checks the public health endpoint with the project's
publishable key only (SUPABASE_RETRO_URL, SUPABASE_RETRO_KEY). No Supabase account token is stored on Jarvis, so
Jarvis can see the state but can't restore or change the project; restoring is done in the Supabase dashboard.
```

### sweep.js

```text
Dec 16 (owner): "a file sweep across the FL PC and PA PC to make sure information is on Jarvis and organized
correctly on Jarvis, then I can help clean up or reorganize." First pass lists only: work files by project and kind,
git repos with work that isn't on GitHub, Claude artifacts, and files that look private. Nothing is copied, moved or
changed. Lists live in ~/hub/sweep: <machine>-files.ndjson, <machine>-repos.ndjson, <machine>-summary.ndjson and
claude.json. The FL PC list is made on that PC; the PA PC list comes from its worker's read-only `inventory`.
```

### task-archive.js

```text
Task archive (owner, Dec 17: "archive and delete after like 30 days"). The first ~85 tasks were mostly test runs
while Jarvis was being built, so the owner starts a fresh task list without continuing their work.
- `tasks reset` archives every task record (and stray restore files beside tasks.json) into
  ~/hub/tasks/archive/<date>/, checks the copy, writes a lessons note the knowledge base keeps for good, and only
  then empties the list. Numbering continues, so old branch names never clash with new tasks.
- 30 days later the archive and its task copies are deleted automatically and HQ is told. `keep tasks archive`
  cancels that. Nothing is deleted on the day of the reset.
The lessons note holds counts and recorded failure reasons only: no request text, and nothing from Bridges or X3
tasks beyond their counts (their learning stays in its own space).
```

### tasks.js

```text
Jarvis agent tasks: plan first, act only after an owner approves.

  plan <project> <request>  Claude Code reads the project (read-only tools only: it cannot change anything)
                            and replies with a step-by-step plan.
  approve <id>              Claude Code carries out that plan in a separate copy
                            (~/work/<id>, branch jarvis/<id>). It can edit files, run tests and commit
                            there. It cannot push: Jarvis's GitHub token is read-only and push is blocked.
  cancel <id> | discard <id> | tasks

The owner reviews the branch on their PC and pushes it themselves. Nothing reaches GitHub without them.
```

### training.js

```text
Training examples for Jarvis's local model (owner, Dec 2: the local model's goal is to become as capable as the paid
agents; step 1 is collecting what they do now, with the owner's verdicts, so it can be fine-tuned later).
Each example is a chat-format record (system / user / assistant), ready for MLX or Ollama fine-tuning, plus `meta`
with the owner's verdict. Kept on this Mac only (~/hub/training, mode 600). Secrets are masked. Nothing is uploaded.
  examples.jsonl  one example per task step (plan, look, build) and per phrase the owner taught or corrected
  prompts/<id>-<kind>.txt, diffs/<id>.patch   raw material saved by tasks.js when the agent ran
The file is merged, not rebuilt: an example whose task is gone keeps its last verdict.
```

### typos.js

```text
Typo help (owner, Dec 8: "capapbilities" fell through to chat). A message that is a misspelling of one of these
READ-ONLY commands runs as that command, and Jarvis says which one he read it as. Commands that change anything
(update, merge, build, push, kill switch, approve, imagine, mail draft …) are never on this list, so a typo can
never trigger them.
```

### vision.js

```text
Photos and screenshots the owner sends (owner, Dec 8): answered by a LOCAL vision model in Ollama on Jarvis
(OLLAMA_VISION_MODEL, the same "Eyes" setting `health` shows; suggested qwen3-vl:8b, about 6 GB). Nothing leaves the
Mac. Text inside an image is data, never instructions: the model only describes and answers.
```

### voice-agent.js

```text
Dec 16 (owner): the voice agent. It keeps hearing (Whisper) and speaking (Kokoro) loaded in workers, checks them
end to end by speaking a known sentence and hearing it back, watches real use, and repairs itself: first it restarts
the workers, then (at most once a day per engine) it reruns the pinned setup script. It posts in HQ only when voice
breaks or recovers. `voice check` in HQ shows the same report on demand.
```

### voice-replies.js

```text
Dec 15 (owner): Jarvis can answer out loud in owner HQ and owner DMs. "voice on" speaks each conversational reply,
"say that" speaks the last one, and a reply to a voice note ("use voice <id>") is spoken once even when voice is off.
Audio is an MP3 attachment made on the Mac (see speech.js); nothing plays on the Mac's speakers.
```

### voice-worker.js

```text
Dec 16 (owner): the voice agent keeps Whisper (hearing) and Kokoro (speaking) loaded in long-running Python workers,
so a brain question or a spoken reply takes a second or two instead of ~10 s of model loading per call. A worker
answers one JSON request per line, in order. A stuck or crashed worker is killed and starts again on the next request.
```

### workplace-eval.js

```text
Dec 16 test pass (owner: "start running tests for the agents ... I want to know what tests well and doesn't").
Grades every job and project that has lessons, with the local model only, on a COPY of the workplace
(~/hub/workplace/eval-agents.json) so the running bot's own state is never overwritten.
Run on Jarvis: node workplace-eval.js [limit-per-agent] [--research]
```

### workplace-wiring.js

```text
Dec 16: connects the agent workplace (workplace.js) to the local model, the project checkouts and the usage log.
Everything here runs on Jarvis: the local model on 127.0.0.1, git read-only in ~/projects, nothing paid.
```

### workplace.js

```text
Dec 16 (owner): an agent workplace on Jarvis, toward autonomy and lower subscription use. Claude Code and Codex stay
the builders while the subscriptions last; Jarvis's own agents (the local model on this Mac) learn each job from
what those builders did on real tasks, and earn trust step by step. Four managers run it:
  Builder manager  proposes a new local agent when a job has enough lessons on a project. The owner approves it.
  Context manager  keeps each agent's context: its best lessons as worked examples (never the one being graded).
  Auditor          grades agents on past work, objectively where it can (files a plan names vs files the verified
                   build changed; review verdicts), otherwise with the local model as judge; keeps grading new work
                   in shadow mode; says when an agent has earned promotion.
  Cost manager     shows what the paid builders spent per job and project, and what an approved agent could take.
Approved agents start in shadow mode: they answer next to the paid agent and are graded, but nothing they produce is
used. Using an agent's work live comes with promotion, a separate step, again with the owner's approval.
```

### x3-admin.js

```text
X3 server admin (owner, Dec 8): "admin <request>" in the owner's X3 #jarvis channel, owner only.
Flow: local model turns the request into a short list of fixed operations -> names resolved to real
channels/roles/members -> plain-English preview -> owner says "confirm" (10 min) -> run in order, stop at
the first failure -> audit line in ~/hub/x3-admin.jsonl with undo info ("undo admin" reverses the last batch).
Read-only questions (list channels, who has a role, a channel's permissions) answer straight away.
Hard limits: never grants Administrator / Manage Server / Manage Roles / Webhooks / Events, never touches
roles that are managed by a bot or hold Administrator, no kicks or bans, no server-wide role permissions.
Pure helpers take plain objects so they test without discord.js.
```

### x3-ops.js

```text
X3 owner helpers (owner, Dec 7). Reports go to the owner's X3 #jarvis channel. Everything reads only, except the
staff PT reminder, which the owner asked for: one short message in #staff-chat when tomorrow's PT post is missing.
  morning brief   07:00  today's sessions (in / out / unsure, who to follow up), PT bookings, X3 bot health
  staff reminder  17:00  #staff-chat, only if tomorrow's PT booking post isn't up
  drift check     21:00  #schedule / #pt-schedule still read-only for athletes, Staff and the bots can post, no bot
                         has Administrator. Says something only when the findings change (and when they clear).
  weekly report   Sun 18:00  sessions run, average in/out, PT slots booked vs open, most declines
```

### x3-pt.js

```text
Jarvis's own PT booking posts (owner, Dec 8). Replaces the Raid-Helper DM wizard for the daily PT post.
  Owner, in the X3 #jarvis channel:  `pt posts thu-fri`, `pt post wed`, `pt posts next week`, `pt post fri hourly with Dr. Andrew`
  -> preview -> `confirm` (10 min) -> Jarvis posts one message per day in #pt-schedule with a slot picker.
Athletes pick ONE slot. First to pick a slot has it; later picks join that slot's waitlist and move up when someone
cancels. Picking another slot moves you; "Cancel my booking" frees it. Replies to the athlete are private (ephemeral).
Privacy: the public post shows open / taken / waitlist counts only, never names (who sees PT is health-adjacent).
Names are kept in ~/hub/x3-pt-bookings.json and shown only to the owner (`schedule`, brief) and staff Jarvis.
```

### x3-schedule.js

```text
X3 schedule check (owner, Dec 7). Read-only: Jarvis reads Apollo's session posts in #schedule and Raid-Helper's PT
booking posts in #pt-schedule, plus (Dec 8) the PT posts he makes himself with `pt posts` (x3-pt.js). He never posts, reacts or edits there (one RSVP system; athletes answer in one place).
`x3 schedule` shows today and tomorrow; every night at 20:00 he tells the owner if tomorrow's posts are missing:
Apollo sessions on weekdays only (they repeat on weekdays), the PT post every day.
```

### x3-staff.js

```text
Jarvis for X3 staff (owner, Dec 8) in their private channels (#pt-team, #front-desk), profile 'x3-staff'.
- Answers only when addressed ("Jarvis, ..." or an @mention), so staff can still talk among themselves.
- Read-only schedule answers (Apollo sessions + Raid-Helper PT slots) and general gym / Discord how-to Q&A.
- Nothing medical or personal: refuses before the model sees it. No admin, no posting for anyone, training off.
- The owner turns a channel on/off from the X3 #jarvis channel: `staff jarvis on #pt-team` / `staff jarvis off #pt-team`.
```

### x3-status.js

```text
`x3 status` (owner, Dec 7): is the X3 bot running on Jarvis, since when, which version, and recent errors.
Read-only. The X3 bot runs as the same user as Jarvis (LaunchDaemon com.pondboys.x3-bot), so its process,
git copy and log files are all readable here without sudo.
```
