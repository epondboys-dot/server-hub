# The Brain ("Jarvis"): hub agent plan (draft 0.2)

Draft started October 29, 2026. The Brain is named **Jarvis**, after the Mac mini it lives on (hostname `jarvis`, standard macOS user `jarvis`). The dated implementation notes and the operational checks below supersede the original phase estimates. See `jarvis-bot/README.md` for operating instructions.

## Machine maintenance

The owner HQ maintenance plan combines the four-machine update scout with fresh health and paper desk checks. Scheduled reports have no install authority. Jarvis can verify a single approved batch of small PA app upgrades one at a time. It stops on drift or uncertainty. The health tick compares timestamped Ubuntu package counts without retaining trading details. See [the operating instructions](jarvis-bot/README.md#machine-maintenance).

## December 15, 2026 · Automatic research helpers

Repeated failures on approved HQ builds can now produce reusable read-only research profiles for Hub, X3 and Retro. The local planner receives a bounded focus and selects from existing filenames. The planner and builder share one assignment. Compare verified outcomes with the previous 14 days in HQ or on the visual brain. Keep model training separate and require existing goal approval, tests and independent review.

## December 12, 2026 · Continuing a goal

Search records the embedding model and vector width. On a model-name change the bot stages replacement vectors at startup while searches use the prior index. This rebuild leaves skill cards, training records and source freshness unchanged.

Local project research checks source freshness, stops duplicate tool loops and reports fixed handoff reasons over seven days. Track completion separately from owner-verified correctness.

HQ and restricted project channels share a read-only prioritization rule. The owner can compare open work across projects. Founders see only their own outstanding channel tasks in this answer.

Retro now has a local responsive layout check for new approvals. It verifies two viewport sizes and catalog navigation in the production build. This first visual check does not assess artistic quality or other projects.

The HQ queue preview shares scheduling logic with the autopilot worker. At equal cycle counts, give untouched goals a turn before retrying a blocked setup. Explicit dependencies and saved plans still take precedence.

During approved repairs, point to earlier reviewed and merged fixes from the same goal, project and channel using Git revisions. Track passing reruns separately from verified changes. No additional training collection.

New editable goals allow one local retry for a busy port or resource, including explicit SQLite contention. Compare reported counts on retry. Weekly reports separate these from first passes. Unclassified failures need inspection before paid repair.
For newly confirmed editable goals, missing setup shares two bounded rechecks across planning and building. A saved plan can resume without replanning. These waits survive restarts and respect owner pauses and daily limits.

Owner HQ roadmaps show recorded merges and proposed next steps. The owner can renew eligible goals together for seven days with a fresh confirmation. The planner receives up to six recent merged milestones for the same goal to limit context growth. Renewal preserves the original project permissions and rolling budgets.

## December 11, 2026 · Owner-delegated project work

The idle scheduler limits both project starts and paid attempts. The default rolling allowance is twelve paid calls per day across standing goals, including retries and independent reviews.

New editable goals use optional local file selection from the checked-out revision and fixed diagnostics for failed checks. Weekly reports measure shortlist overlap with eventual changes. The paid planner still verifies the repository and scope.

Owner HQ compares first-pass and repaired builds over consecutive seven-day windows. The morning briefing flags recurring check failures and aging work. Planners receive scoped check history using fixed check names and task IDs.

Repeated local retries and verified merged repairs provide prevention suggestions for the same goal. Derive them from 14 days of existing task outcomes, without retaining new logs or changing model weights.

Compare coding agents on matching project checks. Exclude resource retries and setup problems from builder selection, retain them in operational reports and show the selection evidence in task details.

Surface missing local prerequisites in owner previews, queues and progress reports. Recheck before unattended planning and building. Keep active goal prevention tips scoped to that goal.

New goals persist up to two suggested next steps. A completed plan deferred by foreground work can continue from the saved task after restart. The scheduler rechecks scope, eligibility and checkout revision before editing and prioritizes X3 among equally served projects.

New goal confirmations allow the single repair attempt to cover an independent review finding on an added line. A changed repair commit needs fresh checks and a fresh review. HQ project progress uses persisted tasks and the rolling scheduler budget.

New goals include project readiness checks, merged milestones from the same goal and a second coding agent’s read-only review after local verification. Retro can provision missing Playwright engines listed in the confirmation. The daily briefing includes review blockers. Project history informs builder selection when the owner has no build preference. The next milestone is verifying these behaviors on the Mac with an X3 goal.

Jarvis can now take a seven-day goal in owner HQ after a scope preview and confirmation. The idle scheduler tracks outcomes, waits for merges and reports blockers. X3, Hub and Retro can run local branch work with fixed tests and one repair. Other projects require implementation approval. Background work is excluded from training. See the bot README for limits and controls.

For repairs, compare available test totals before and after the change. Flag lost tests and new skips or expected failures before counting a recovery as verified.

## December 11, 2026 · Conversational project work

Owner follow-ups can recall a project’s results and request the next plan in the same channel. New plans can bundle fixed checks into one approval. The planner gets recent task outcomes and common blocker names alongside existing owner feedback. This is context at request time. It changes neither model weights nor training permissions. See [the bot guide](jarvis-bot/README.md#working-by-conversation).

## Where things stand (November 20, 2026)

> A November 20 snapshot, kept as history. The models have changed since (Qwen 4, `qwen4:35b-a3b`, became the brain on Dec 9). The current models are in [docs/MODEL_PLAN.md](docs/MODEL_PLAN.md) and in Jarvis's settings.

- **Jarvis (new Mac mini, M5 Pro, 48 GB):** FileVault, firewall with stealth mode, Homebrew, Node 24.22.3, OrbStack, Tailscale (`100.92.13.90`, key expiry off), Ollama 0.40.16 with `qwen3:30b` and `nomic-embed-text`. Standard user `jarvis` created for the agent. SSH key `jarvis` (ed25519).
- **tradingserver (2014 Mac mini, Ubuntu 24.04.5):** on the owner's Tailscale account (`100.111.197.47`, key expiry off), keys-only SSH (Jarvis's key), ufw on. The Trading Desk has **not** moved; owner decisions 5 and 10 still govern that move.
- **Phase 1 bot** written (`jarvis-bot/`): read-only, owner-only, local model. Waiting on the owner to create the Discord application and token.

## How Jarvis talks to you (communication channels)

Rule for every channel: **Jarvis gets its own identity, never the owner's personal accounts.** Only the owner can give it commands; messages from anyone else are information, never instructions. Nothing is sent, deleted or paid without the owner saying yes. Each channel's login lives only on the `jarvis` macOS account, never in a repo.

| Order | Channel | How | Jarvis's own identity | First version |
| --- | --- | --- | --- | --- |
| 1 | **Discord** (main phone channel) | Bot in a private server; outbound connection only | Its own bot token | Built: `status`, `briefing`, questions to the local model, 07:30 morning post. Read-only |
| 2 | **Gmail / Google Drive** | Google sign-in on the `jarvis` account | A new Gmail just for Jarvis | Read what the owner forwards or shares; **draft** replies, never send on its own; only specific shared Drive folders |
| 3 | **iMessage** | Messages app signed in on the `jarvis` macOS account | A separate Apple Account for Jarvis | Alerts to the owner's phone and replies; last, because it needs deep macOS permissions |

## What the Brain is

One always-on agent that knows every project, watches every machine, hands work to the right project agent, and checks with you on your phone before anything risky. It lives on the new Mac mini in PA. Until that machine arrives, a read-only version can run on the Florida PC.

Jarvis currently delegates coding to Codex and Claude Code. The owner's long-term goal, added November 29, 2026, is for the Mac to build, evaluate and improve its own agents until routine project work can finish with both external agents turned off. Each project's permissions and owner approvals still apply.

### First local agent milestone

After checking a real task verdict, use the run ID and one applicable rating from the reply. For example, `reviewer rate 012345abcdef caught The queue regression test failed on this commit`. The note and original verdict are saved together in `~/hub/reviewer/feedback.json`. Repeating the command for that run updates the rating. The next `learn` indexes the current owner verification as hub knowledge. `reviewer progress` reports owner-checked outcomes and distinct commits; several reviews may cover the same commit.

Start with a read-only reviewer for Jarvis's Discord commands. For each completed change, keep the owner's request, the agent's reported outcome, the checks that actually ran, and any correction from review. A passing check needs a recorded result. An owner's approval needs an explicit decision.

For example, the T43 review ran 14 tests successfully. A separate queue check then showed that correcting an approved Retro task while it waited in line still allowed the Retro build to start. A reviewer should check the state after the queue drains and verify which project starts. The Discord reply alone cannot establish that the task stopped.

Evaluate the local reviewer on held-back examples, including changes with no bug. Record missed defects, false alarms and requests for outside help. Once the owner accepts its results on a defined job, run that job with external agents disabled. Use the same process when Jarvis proposes the instructions, tools and tests for its next agent.

In Discord, send `reviewer check` for ten repeatable practice cases including two synthetic pairs for stale replies and overly broad assertions. Each goes independently to the configured local Ollama review model, with the expected answer withheld from the prompt. The check scores the verdict and cited code line. Each missed pair gets one hinted retry after all ten blind cases. Assisted results stay separate from the original score and owner ratings. Send `reviewer details` to see each verdict and hint. The report uses the most recent completed practice check, even if a real task has been reviewed since.

Send `reviewer T<n>` before reading an outside review. Jarvis compares the saved task base with the local hub branch, records both commits, and shows which files it reviewed. Its scope is changes to `tasks.js`, `discord-bot.js`, `knowledge.js` and `local-agent.js`. Older local branches can differ from GitHub, so compare the displayed commit with the one you intend to merge. The reviewer cannot approve, build or merge. The latest 30 completed runs are kept in `~/hub/reviewer/runs.json`; `reviewer last` recalls the newest. Use previously unseen real tasks to measure progress separately from the practice score.

## How it fits together

```
 You (Galaxy Fold, anywhere)
   |  chat, alerts, tap-to-approve
   v
 Phone channel: Discord (decided October 29)
   |
   v
 THE BRAIN (Mac mini, 24/7)
   - project registry (projects.json)
   - decisions + handoff log
   - permission rules (below)
   - reasoning: Claude API; cheap chores: local Ollama model
   |
   +--> Project agents:  Codex / Claude Code sessions per repo
   +--> Machine checks:  PA PC, 2014 Mac mini, Florida PC (over Tailscale)
   +--> Room sensors:    temperature, humidity, leak
   +--> Trading Desk:    READ-ONLY status, never trades
   +--> The Crease:      job queue status, review requests
   +--> Bridges helper:  sample data only, never client records
```

## What it does, by phase

| Phase | Where it runs | What it can do | Permission level |
| --- | --- | --- | --- |
| 0. Briefings | Florida PC, now | Read each repo's git status, HANDOFF / BUILD_STATUS / CODEX_NEXT files and logs; write a daily briefing of what changed, what's blocked, what's next | Read only |
| 1. Phone channel | Florida PC, then Mac mini | Send the briefing and alerts to your phone; answer questions about any project | Read only |
| 2. Dispatch | Mac mini | Start a project agent on a task you approve, track it, report the result | Approve to start |
| 3. Machine care | Mac mini | Health checks, disk space, backups, restarts of approved services, sensor alerts | Auto for checks; approve for restarts |
| 4. Business assistants | Mac mini | Bridges helper, content engine scheduling, admin chores | Per assistant |

Phase 0 needs no new hardware, so it can start now and become the base for everything after.

## Permission tiers

| Tier | Examples | Rule |
| --- | --- | --- |
| Read | git status, logs, briefings, sensor readings | Automatic |
| Safe actions | Run tests, write notes and briefings, open a draft branch | Automatic, reported afterward |
| Shared changes | Merge or push code, restart a service, change a schedule | Tap-to-approve on the phone |
| High stakes | Publish content, deploy anything public, spend money, delete data | Tap-to-approve plus a written summary first |
| Never | Place trades, clear a Trading Desk hard-off, expose the desk beyond `tailscale serve`, touch Bridges client records, read or move credentials | Blocked in code, not just in instructions |

## Rules the Brain inherits from existing projects

- **Trading Desk** (`ai-daytrading-bot/AGENTS.md`, `docs/OWNER_DECISIONS.md`): simulation only, no funded account, no order paths, loopback plus `tailscale serve` only, never reset the owner runtime or clear `HARD_OFF.json`. The Brain may read status and relay alerts; nothing more.
- **Retro Game Platform** (`AGENTS.md`, `BUILD_PLAN.md`): one milestone at a time; public deployment and payments need your explicit authorization.
- **The Crease**: already human-in-the-loop, with Discord used for mobile review and a restricted `crease-mcp` server. The Brain should use that server rather than reach into the database.
- **Bridges**: live app and client records stay on Base44; the Brain works only on local copies with sample data.
- **All repos**: several agents share them. `git pull --ff-only` before work, never overwrite someone else's uncommitted changes, leave a handoff note.

## Security notes found while planning

- `ai-daytrading-bot` has plaintext key files in the working folder (`etrade APIkey.txt`, `owner passkey update code.txt`). They should move into a password manager or the OS keychain before any agent, including the Brain, gets broad file access on this machine. The owner decision to rotate keys before real money still stands.
- The Brain gets its own accounts and tokens with the smallest access that works, never your personal logins.
- **Network fences (updated November 2026, lean plan):** the separate Verizon line was cut. The hub sits behind its own UniFi Cloud Gateway Ultra on the Xfinity line (double NAT, no open ports, Tailscale for remote access), with firewall rules keeping the hub and Trading Desk networks away from the family network. The text below is the original October 30 Plan AA, kept for reference.
- **Network fences (Plan AA, October 30, superseded):** the Brain lives on the hub's own internet line (Verizon 5G Home), never the family's Xfinity line. Its segment reaches only approved sites; Tailscale rules let it read the Trading Desk's status page and nothing else in that segment. The Bridges assistant and each business entity's assistant run as separate macOS users with their own containers and tokens. Full details: the Security segment in `AI-Server-Dev-Hub-Plan.md`.

## Project registry (first pass)

See `projects.json`. Each entry: repo, machine and folder, the rules file agents must read, the status file the Brain reads for briefings, and what the Brain may do there.

## Open decisions

1. **Brain model and budget:** decide when building the desk (Phase 2). Phase 0 uses no AI calls; the Phase 1 bot uses only the local Ollama model on Jarvis (no paid API).
2. **Which agents it dispatches to:** decided December 2: both, with set roles (see "How Jarvis picks an agent" below).
3. **Name:** decided November 20: **Jarvis**.
4. **Knee project:** include it in the registry or leave it out.

## Long-term goal for the local model (owner, December 2, 2026)

Jarvis's own local model is meant to grow until it is as capable as Claude, Codex, Grok, Perplexity and the other paid models. Until then the hub keeps using those models for real work, and everything they do is also material the local model learns from. Every change to Jarvis should move toward this goal, not away from it.

The path, in order:

Owner evaluation commands and the proposed training threshold are described in [the model plan](docs/MODEL_PLAN.md#owner-acceptance-on-the-mac). Paired thinking trials and router readiness reporting are implemented. Adapter training awaits enough approved data and owner confirmation.

1. **Collect training examples (built December 2).** Every plan, answer and build the paid agents do is saved with its prompt, its output (builds include the code diff) and what the owner did with it: approved, merged, rejected, replaced. Phrases the owner taught or corrected are saved as routing examples, and questions the local model wasn't sure about are flagged. Chat format, ready for fine-tuning; on Jarvis only (`~/hub/training`, mode 600), secrets masked. `training` in Discord shows the count. Gap: PA PC builds save the summary and file list, not the diff yet. Since Dec 8, eligible Bridges and X3 work has **separate learning spaces**. Only explicitly training-enabled project tasks and eligible X3 structural changes can enter these files. The current channel registry disables task collection. Segment paths (`~/hub/training/segments/bridges` and `/x3`) that never mix into Jarvis's own examples; switches `BRIDGES_LEARNING=off` / `X3_LEARNING=off`.
2. **Practice runs (manual bake-off on the review branch).** Use `bakeoff fast` for held-out router examples and `bakeoff agent` for cited answers, research practice and plan comparisons. The owner authorized idle shadow judging after the first manual agent comparison. Morning reports group scores by project and model. The local model writes its own plan next to the paid agent's; Jarvis scores the two. Kinds of work where it keeps up move to the local model.
Owner-approved voice examples use the same collection path and held-out phrase split. A voice note can be transcribed and used as a normal request. The owner can also explicitly label a short transcript with its intended route. MLX Whisper runs on demand on Jarvis.

3. **Planned, awaiting benchmark and owner approval.** Reserve bake-off task families permanently. Fine-tune on the examples, and move to stronger open models as they come out** (Jarvis's 48 GB of memory is the limit on model size).

## How Jarvis picks an agent (decided December 2, 2026)

This is the rule the code follows (`jarvis-bot/tasks.js`: `DEFAULT_PREFS`, `pickOrder`, `runAuto`). Change both together.

1. **Split the message.** Several requests in one message become separate jobs: urgent first, then quick actions, then questions, then work. Your order is kept when it matters.
2. **Pick the project and machine.** Sixes and The Crease run on the PA PC (LAN only); everything else runs on Jarvis.
3. **Pick the agent, first match wins:**
   - an agent you name in the request ("using codex");
   - your `use <project> ...` setting;
   - the standard roles: **Codex on Astra** for Sixes and The Crease plans and builds; **Claude Code** for every other project;
   - project questions go to Jarvis's local model first, which hands over when it isn't sure.
4. **Pick the model:** the project's tier (top for Sixes and the hub, mid for the rest; questions one lower), unless you name a model or say "best" or "quick".
5. **Backup:** if the chosen agent is at its usage limit, hangs to the time limit, or answers with nothing, the other agent takes over once and Jarvis says so.
6. **Approval:** plans are read-only (10 minutes). Builds run on a branch (45 minutes) only after your "go"; push and merge each need your confirmation.
7. **Learning:** after tasks and every night at 02:30, `learn` records how each task went (agent, model, files changed, switches, whether you merged it) and the phrases you taught or corrected. The local model writes these up as the **agents playbook** (`playbook` in Discord). It informs answers; it does not change these rules on its own.

## Phase 0: built October 29, 2026

- `brain/briefing.js` (Node.js, no extra packages) reads `projects.json`, checks each project's Git state and status files, flags credential-looking files by name only, and writes `briefings/YYYY-MM-DD.md` plus `briefings/latest.md`.
- Strictly read-only: Git runs with `--no-optional-locks` and only read commands; it never writes inside a project folder or opens a credential file.
- Uncommitted counts ignore line-ending-only differences, so the same repo reads the same on Windows and Linux.
- **Run it:** double-click `Run-Briefing.cmd`. **Every morning at 7:30:** run `Schedule-Daily-Briefing.cmd` once.
- **Discord (start of Phase 1):** create a webhook in a private Discord channel (channel settings, Integrations, Webhooks), then in a terminal run `setx BRIEFING_DISCORD_WEBHOOK "<the webhook URL>"`. The "Needs you" summary then posts there each run. Keep the URL out of every repo: anyone with it can post to that channel.

### December 8 · task files

Owner-requested local build artifacts live in private task outboxes. `files T<n>` retrieves them in the originating conversation.

### December 8 · email

Personal and Bridges Gmail have separate verified credentials. Owner-only summaries and draft creation stay outside conversation history and training. The owner sends from Gmail.

### December 8 · local illustrations

Use `imagine` in an owner conversation for a queued offline MLX illustration. The owner installs the pinned weights once. Discord carries the generated PNG.

### December 8 · messaging and finance decisions

Discord is the active delivery channel. All iMessage categories are off. Preserve iMessage as an optional future transport for video and Messages-specific features. Quiet hours are 02:00–07:00 America/New_York. Before enabling any delivery, confirm the recipient, payload, timing and Apple Account with the owner.

The intended audience for the future Bridges Cash Flow & Expenses summary is the Bridges founders channel. Grant a dedicated service account Viewer on that one sheet. Aggregate amounts by category and period. Keep transaction descriptions, account numbers, staff and client information out of the report. Owner reviews a preview before recurring delivery.

## Project channel follow-ups

All eight projects appear in HQ progress reporting. Local filename selection now works independently of automatic edit permission on newly approved goals for projects checked out on Jarvis. Remote workers retain their existing planning paths.

X3 update recovery now attempts to restore the previous clean checkout and Python environment after an activation failure. A failed startup gets one checked restart after restoration. An interrupted deployment still requires inspection.

HQ can select independent projects or sequence their first milestones. Keep the approval window, expiry and paid budget shared. X3 leads equal priorities without starving other projects, and explicit dependencies take precedence.

Bridges founders and X3 owners share the follow-up vocabulary from HQ. Retrieve the requester's own task and report patch evidence, failures and the next permitted action. Keep project conversations out of training and require review before publication.

## Project recovery

Separate owner goals share one confirmation. Preserve distinct restrictions and project scope. Record temporary planning retries and show automatic work and review needs in the daily briefing. Do not automatically replay interrupted edits.

## Model qualification

Save versioned owner comparison results separately from synthetic screens. Require stable digests and a unique leader. Flag a changed assignment, changed weights or evidence older than 30 days for retesting.

Idle router screening is separate from learning. Every tested installation digest and suite version gets independent synthetic scores across eight projects. Continue to require real held-out comparison and owner approval to switch.

## Release monitoring

The daily model watch separates published library tags from proposed Ollama support. Compare observed revisions locally before switching. A listing alone grants no permission to install weights.

The router screen now covers 96 synthetic requests across eight projects. It checks both steps of ordered routes, keeps runtime failures separate and archives superseded suites. Automatic discovery skips cached or expired listings. Owner examples remain the evidence for promotion.

Owner phrase memory accepts single reusable routes. Both turns must qualify before an inferred correction is saved. Explicit teaching takes precedence and stale actions return to classification.

Hub installation requires a complete, consistent TAP summary. X3 preflight and activation exclude expected failures and skips from actual passes. Inconsistent summaries need review before autonomous work continues.

The read-only Mac console answers task and test questions using the shared HQ dashboard projection. Project follow-ups stay scoped. Voice rechecks the configured owner after local transcription.

## Project check evidence

Keep test counts alongside task outcomes. Flag changes from the latest verified merge for inspection. Scope historical task context to one project and channel.

## Role comparisons

One owner request runs synthetic routing, retrieval, coding and visual readout checks locally. Report JavaScript and Python separately. Discard comparisons if a revision changes and flag outdated synthetic suites for retesting. Keep these separate from held-out examples and actual project validation.

## Operational checks

Morning reporting isolates failed sections and labels partial results. Only the unclaimed owner briefing gets a 15-minute same-day recovery window. A persisted attempt prevents duplicate posting. Health polling older than 25 minutes and index work with no progress for over two hours are marked for inspection. These indicators alone do not establish an outage.

Missing planned check results now follow the same rule across project summaries, planning context, owner priorities and the private dashboard. A pushed branch can still require verification. The Review button displays the outstanding evidence and leaves authorization with the owner.

The [visual brain](docs/JARVIS_MOBILE.md) shares the HQ dashboard projection and verified specialist outcomes. The standalone Mac console reads the saved task file without bot startup recovery. After optional private Serve setup the first HQ owner can also open an on-demand view on paired devices. Local transcription accepts short questions for review, with no training, command dispatch or public listener.

The HQ dashboard now builds its seven-day timeline on demand from existing plan timestamps. It includes only task IDs, project labels, times and fixed milestone descriptions. Watch refreshes skip timeline calculations. The offline copy supports local filtering and read-aloud without a new service.

Mobile follow-up uses a five-minute in-memory watch on one private HQ card per owner. No agent budget is spent. Project priorities distinguish saved plans and pending review retries from running work. Verified completions appear consistently in HQ and the dashboard. Repair summaries require the existing verification rules before reporting a successful retest.

New editable goals require an independent review tied to a changed line and the requested milestone. One delayed read-only review retry can recover from unavailable paid capacity. Newly ordered goals require an owner-confirmed completion when no merge is recorded. Project cards, playbook and searchable passages now publish in one transaction.

New ordered sequences verify the original suite and review against the merged revision for editable prerequisites. The queue reports missing evidence and points to the task. Existing sequences retain their approved rules.

Owner router comparisons and idle practice use the synthetic screen’s scoring rules. A suite change retires earlier routing advice and starts new practice comparisons without resetting daily attempt limits.

Main learning, spelling, voice and evaluation share project alias exclusions. Review both input and response before using a paid judge. Recheck saved examples during collection while preserving task history.

The [mobile dashboard](docs/JARVIS_MOBILE.md) reads saved HQ task evidence and personal autopilot goals through private Discord interactions. Owners can refresh, hear a locally generated briefing or save a dated offline copy. No new listener, command authority or model calls are required.

Owner HQ can inspect service states, job attempts and knowledge freshness without running models. Eastern calendar jobs persist the attempted day before dispatch and keep one status per job. Uncertain deliveries require inspection.

Search scores one vector at a time and reads only the selected passages from the same published snapshot. Background practice requires a valid start record for paid judging. A cancelled practice pass stops before the next stage. Conversation reset invalidates outstanding writes in that channel. These changes leave model weights and owner training records unchanged.

## Autonomous work and evidence

The owner briefing now looks for reproducible regressions in branch checks, local task history and X3 service readings. It proposes work using fixed descriptions. The owner selects the scope. Only a freshly confirmed draft-enabled goal can publish eligible X3, Retro or Hub changes. Keep reviews and merge consent independent. Crease Mac work requires a separate explicit goal, setup and review against master.

Use the task ledger and roadmap as handoff history. A PR, merged commit, installed revision and healthy service are distinct observations. Calendar availability, uptime signals and founder task counts stay outside training. Live account connections and production operations need separate verification.

## Command reliability · Dec 17

Permanent parser checks run in CI, in the staged update tests and in the learning report. Model exams replay synthetic project routing and eligible verified corrections separately. Exact phrase recall helps immediately. Idle practice measures whether the unaided router can repeat the correction. The fast bake-off checks the held-out subset and withholds a recommendation on a regression. Owner verification and withdrawal control which corrections remain active. No fine-tuning or automatic promotion.

Idle routing practice now informs live owner questions. Within the existing 40-example limit, up to three related owner-verified phrases missed by this fast model get priority. A successful retest, withdrawal, changed model or benchmark, or 30 days without fresh evidence removes that priority. Incomplete attempts do not count as mistakes. Held-out cases stay outside practice hints. No additional inference, weight updates or automatic approvals.

The local exam measures evidence-based judgment separately from routing and code generation. Record the active model's paired baseline before comparing candidates. Keep approval mistakes visible even when overall accuracy rises. The tests use synthetic records only and cannot authorize actions or update weights.

## Recovery lessons from December 18

- A handoff is a lead. Reproduce it, separate focused checks from full verification and report the evidence for each. A passing editor build does not verify gameplay.
- A request to confirm existing tasks is about those records. Do not generate an unrelated plan on the last focused project.
- Check installed capabilities before planning new ones. Sweep inventories artifacts. Workplace shadow builders now rehearse implementation proposals. Only verified owner answers, eligible checked tasks and approved or merged examples belong in shared practice. Proposals cannot prove a patch works.
