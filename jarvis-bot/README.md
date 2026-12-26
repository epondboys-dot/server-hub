# Jarvis Discord bot

### Webull paper quote checks

During an active research week on Desk 0.4.192 or later, use `desk status`,
`desk research` or Brain → Trading → Research intelligence → Quotes.
Advancing means two consecutive fresh book timestamps with at most 150
seconds from the previous source time to the second check. The latest must
still be within 90 seconds. This is a snapshot. Refresh to check progress.
The account read expires separately after a minute. Even three advancing
symbols cannot clear past gaps, unlock studies or authorize entries.

### Tradingserver recovery

For the saved-pause check, install Desk 0.4.191 before this Hub revision.
The previous Desk can still receive its app upgrade when idle. A missing
saved setting keeps Ubuntu maintenance on hold. Check `desk report` after
pausing and again after recovery. A temporarily disabled account can still
have entries armed for a later restart.

In Brain Home → Trading → Research intelligence → Quotes, the longest gap
shows the spacing between two quote timestamps and the second quote's age
at the check. Missing polls can contribute. This cannot identify the cause
on its own. Older observations may have a duration without a breakdown.

For older installations still on Hub #270, first install Desk 0.4.190
or later. Earlier Desk releases omit the full pending order count, so the
Hub guard will withhold remote restarts and Desk updates until the Desk
is upgraded.

Use `desk report` and `desk status` to compare full pending counts and
confirm the expected paper controls. Jarvis checks both readings and all
study activity again on confirmation. Ubuntu work additionally requires
paused entries and a local check. A historical unpriced exit keeps its
study locked even when no simulation is holding a position.

Use `recovery check` for service startup settings. When the older machine
helper omits every startup flag, a complete Desk reading up to 30 seconds
old can supply them. Partial results and conflicting failures need review.
Verify uptime and service health again after a planned reboot.

### Research intelligence

In Brain Home, open Trading and choose Research intelligence under the remote
desk link. Quotes shows the current session and two completed sessions.
Rules pairs the eight paper rules with No filter on shared exit days.
Sources separates response rates from measured follow-up windows. Checks
tracks the next three successful responses after repeated misses. It also
reports gaps and simulation locks. Recovery counts describe observations
only. They cannot diagnose the cause, change settings or release a lock.

On Desk 0.4.198 or newer, Rules also shows the number of pending windows
with inputs for each rule and the next grading time. An opening breakout
needs the first hour. A pending observation is separate from a paper
position. The 19-minute observation can wait up to a minute for local
grading without changing any eligible price. If grading fails, check
the recorded reason before comparing results. When available, a paper
hold with a gap shows the last quote state at detection. No later quote
can supply a missing exit. All views are read-only.

The panel uses the existing private research read once per refresh, every
minute while visible. Closing or locking it cancels pending reads. Older
desks may lack live timing, matched days or rechecks. The text views
remain available. No broker credentials, provider payloads or new actions
are required.

### Social links

Use an owner DM for privacy. HQ replies are visible to anyone in HQ.
Each owner gets a separate local list under `~/hub/social`. Use
`social profile x @handle`, `social profile instagram @handle` or
`social profile tiktok @handle`. Check with `social` and remove a profile
with `social unlink x`. Profile links do not verify account ownership.

`social save <URL>` stores a direct X status, Instagram post or reel, or
TikTok video URL. Enclose the URL in angle brackets to suppress Discord
previews. Use `social inbox` or `social inbox 2` for the next page. Up to
100 distinct links are kept, newest first. The bot discards query strings
and fragments. Short links require the full URL. This does not fetch posts,
grant account access, call paid APIs, train models or affect the trading desk.

Use `social save AAPL <URL>` to tag a new or existing post. Saving the same URL
with another symbol replaces its tag. `social research` counts bookmarks per
symbol. `social research AAPL` lists the latest five links for that symbol and
checks timing and halt coverage from the existing read-only desk status. The
supported symbols are AAPL, SPY, QQQ, MSFT, NVDA and IWM. No link or owner data
goes to the desk. Counts describe links, which can repeat the same claim.
Check original sources before relying on a post.

If Autopilot cannot send a patch for review, the completion message and
`details T<n>` explain whether it was empty, too large, or flagged by the
secret check. Inspect the local change before any publication. A skipped
review cannot qualify for a draft. During `exam lab`, `exam status` distinguishes
model calls, heat checks, retries and report preparation.

When idle, Autopilot checks a pushed task for an external merge using its
exact commit. It checks at most one task per tick and each unchanged head
at most once per ten minutes. A merge never supplies missing reviewer
evidence. The next tick still applies the existing goal, budget and safety checks.

Desk status separates account positions from simulated holds and pending
signals. A confirmed desk restart or update checks both the paper report
and current study activity. The updater checks again after bundle transfer.
Busy research, incomplete readings, open positions, pending orders or a
study in progress require a fresh preview when idle. This is a point-in-time
check. Stop and pause stay available. Old unpriced results remain locked.

## Paper study in Brain and HQ

Desk 0.4.183 reports the three-minute core rotation during halt-enabled Webull
paper weeks. HQ shows the last successful SEC fetch and next due time when known.
The SEC collector and AAPL sampling run separately. A fresh receipt resolves
the outage warning while the previous AAPL miss count remains visible until
the next sample. The cumulative coverage still includes those misses.
If the closing week contains an unpriced hold, only observations can renew,
subject to fresh verification. All studies stay locked for review. Paper account
controls remain separate. Earlier desks still report a blocked rollover.

Desk 0.4.182 adds a paper leaderboard to Trading → Desk status and `desk status`.
It ranks by prior days' total simulated net at double costs. No filter is the
baseline. Each ranked rule and No filter need six days with priced exits and
ten exits each. Gaps withhold that rule, and a baseline gap withholds all ranks.
Today's activity stays in Research status. Each rule shows how many idle checks
it evaluated, and unpriced holds include the last recorded reason when available.
On 0.4.182 an unpriced hold blocks automatic renewal even
when the setting is on. The leaderboard cannot change a strategy, place an
order or unlock a study.

With Desk 0.4.188, `desk research` reports quote coverage for the last two
completed sessions. Three consecutive source misses or repeated gaps in the
active session can trigger a diagnostic suggestion in scheduled health checks.
No new fetch, study unlock or agent job is authorized by a suggestion.

For AAPL, SPY and QQQ, `social research AAPL` also joins private tag times
to the first scheduled window starting within the next 30 minutes. A shared
window counts once. Failed windows stay unavailable. Legacy links without a
tag time remain unmatched. The direction describes paper midpoint movement
over roughly 15 minutes after the check. It cannot establish a post's impact.

With Desk 0.4.187, Trading → Research status and `desk research` show counts
of scheduled observation windows, missing endpoints and reduced-size comparisons.
An active session can flag paper quote timestamps older than 150 seconds.
Historical intervals and current ages are separate. With no samples the
report says so. The health check needs an actual timestamp to alert on age.
The private `social research AAPL` view can show matched news, Hacker News
and SEC group counts for the ticker. These measurements are independent of
saved links. No post contents or new market data are requested.

With Desk 0.4.181, Trading → Research status and `desk research` show nine
parallel paper tests. The original study keeps its own start and ledger.
Each comparison row reports evaluations, wins over priced exits, net after
costs, net with costs doubled and maximum closed drawdown. An unpriced hold
withholds that row's estimates. The no-filter control still obeys all guards.
Agreement requires two signal families. Similar price rules share one vote.
Opening breakout requires the opening range and VWAP requires volume.
Results are exploratory. No comparison changes trading permissions.
The current original study's closed net is also visible in `desk status`.

Open Trading → Desk status or ask for `desk status` to see prior simulation days.
`desk research` adds the next-day comparison and resampled outcomes when the desk
has six completed days with exits. The doubled-cost comparison uses the same
exits. Gaps suppress estimates. These hypothetical results never enable entries
or establish Webull production approval. Older desks omit the comparison.

## Machine maintenance

Daily and deferred scans can flag newly offered versions of eligible closed PA apps once per version. These notifications never issue an approval code. Send `maintenance` to recheck and preview a batch in owner HQ.

With health and software checks enabled, Jarvis remembers each machine's observed startup across bot restarts. The first reading is a silent baseline. A later boot triggers a read-only check of that machine when idle. The ten-minute loop takes one machine at a time, retries incomplete checks up to twice, and expires outstanding work after 12 hours. FL remains push-only. The Brain picks up newer FL reports between full scans. The updated FL reporter also scans on the first report after startup. A verified PA app batch refreshes only PA inventory.

For tradingserver, **recovery check** separates SSH, service status, paper API, restart status and paper orders. The updated server helper also checks the gateway, persistent service startup, user lingering and Tailscale. A Hub update alone cannot replace the server helper or FL reporter. Older helpers show missing evidence. See [recovery verification](../docs/REMOTE_RECOVERY.md). No check resumes entries or reboots a host.

Open **Machines** in the Brain overview or Hub project, or ask the Brain “check my machines” for the last saved checks. The view labels partial, deferred and expired scans and shows restart flags separately. It flags scans older than the latest observed startup when uptime is available. If the server returns an incomplete list without package names, HQ and the Brain can show a recent Ubuntu package count from the health check. Counts alone cannot verify an install or clear a restart. Use HQ for fresh checks and approvals.

Type **maintenance** or **check all my machines for updates** in owner HQ. Jarvis checks for urgent offers and separates work that could interrupt remote access, OS changes, hardware, and routine apps. It checks Time Machine on Jarvis, the PA desktop and SSH service, the latest FL report, and paper desk activity. Check the affected machine's own backup before approving work. SSH startup settings cannot prove recovery after a reboot.

* The Sunday digest includes the maintenance plan. Daily alerts include security counts when Ubuntu exposes only totals. With health checks and software updates enabled, the ten-minute check also compares newer Ubuntu package-list receipts, even after a bot restart. The first is a silent baseline. A changed count can reflect a refreshed list or an install. Login notices and stale readings cannot verify either. No new service or SSH permission is needed.
* Only the **closed PA apps listed in the preview** can be installed together. The updated PA worker checks 7-Zip, VLC and Notepad++ process names. Jarvis requires a current Time Machine backup, a signed-in PA desktop, automatic and running SSH, no known critical machine alarm on those hosts, complete Windows and app checks, and a clear PA restart reading. The owner checks the separate PA backup and saves work. Copy the exact five-minute confirmation including the code and “backup checked” in the same HQ channel. Approval expires for any remaining apps too. No queued approvals or retries.
* Before each install Jarvis rechecks the exact offer, owner skips and idle state. Only increasing same-major versions from winget qualify. The PA worker rechecks before installing. Jarvis verifies each version, restart flag and remote access before moving on. **cancel maintenance** stops before the next app. An already dispatched install may finish. An uncertain outcome leaves a read-only follow-up. Check **software updates** for details.
* FL remains a reporting client. OS packages, major changes, network tools, drivers, firmware and restarts never join a batch. Tradingserver keeps its Tailscale-only connection. Check **desk report** and use the owner's local Ubuntu preview in a maintenance window. The agent cannot change entries, place orders, run sudo, or reboot a machine.

With Desk 0.4.179, `desk research` can distinguish an SEC service, access, response or storage failure without including contact details or provider text. If the restricted server connection cannot list Ubuntu packages, `software updates` distinguishes counts from the last owner-run Ubuntu package preview from the older login notice. Both can lag behind new changes. Check the package list on the server before any maintenance.

Ask whether trading research is working or use `desk research` in HQ. The Trading panel’s Research status uses the same restricted read. The last Webull account lookup can expire while research continues. News and discussion source counts include valid empty results. Separate item totals count checks with results. The health routine watches for overdue work, repeated source misses, SEC failures and failed Stop drills. Only a verified active check clears a research alert. A desk on 0.4.173 adds individual source counters and seven-day headline trial counts. Research remains paper-only. With Desk 0.4.177, the HQ morning briefing includes the latest completed paper week once after it ends. Delivery is recorded only after Discord accepts the message. A missed briefing can catch up within seven days. Closed results exclude unpriced simulations. Use `desk research` for the latest counts and weekly renewal status. Enable renewal from the owner console on tradingserver and it continues until disabled, subject to paper verification and safety checks. When the scheduled simulation has observations, `desk research` also shows hypothetical signals, entries, exits, canceled signals and unpriced holds. An unpriced hold or unavailable simulation triggers a warning. The desk never counts a missing price as an exit.

The owner’s `desk status` and Brain status use the same read-only snapshot. They separate the paper entry switch, Webull sandbox account read and stock research schedule. A pending read means there is no account snapshot yet. Scheduled market checks can continue while entries are paused. The desk cannot verify production API approval from an account-opening email, a sandbox read or a working feed. Missing entry and Stop fields remain unverified. Use `desk report` to check orders separately.

The research panel shows the paper week deadline, last attempt, stock freshness, halt checks, crypto agreement, news coverage and simulated stop drills. During active stock checks, symbols last sampled over 20 minutes ago appear near the top of the HQ report before long tables can be cut off. Counts measure coverage only. Scheduling stays local to tradingserver.

The [neural map](../docs/JARVIS_MOBILE.md#neural-map-and-project-artifacts) zooms into projects, shows sampled workers and check issues, and opens curated guides, videos and the configured Bridges test preview. Ask “Open my brain” in HQ after private setup.

Ask “How are my agents improving?” in owner HQ. Two unresolved failures of the same check and category in 14 days select a specialist assignment on the next eligible plan. The planner and builder use fixed instructions for regression tests, fixtures, build diagnostics, layout or evidence review. They use the existing calls and budget. A verified passing check retires the streak. The runner investigator handles repeated timeouts or missing browser isolation. Each recommendation cites recent task IDs. Only assignments with a recorded pass or failure for their original check enter the verified fraction. Two more matching failures after assignment prompt a different hypothesis on the next eligible plan. Results compare two 14-day windows, with no claim of causality. This changes instructions, never model weights, permissions or executable code. The report reads only owner HQ autopilot builds for Hub, X3 and Retro. No raw errors are added to prompts.

Ask “Which agents have you built?” to see reusable local research profiles. On an eligible approved goal with local planning enabled, Jarvis builds a checklist from the repeated check and failure category, including setup issues. Local file selection considers that focus during its existing call. A helper uses the same read-only project research tools and citation rules as a manually drafted profile. Run `local agent show hub auto-hub-port-in-use` or `local agent ask hub auto-hub-port-in-use Where are test ports allocated?` if that helper exists. Existing preferences and handmade names are preserved. Only fixed categories go into profiles. Assignments expire automatically and saved helpers remain available for explicit questions.

### Project monitoring

When a stacked PR moves to main, GitHub can return multiple **Hub checks** jobs for the same commit. Jarvis accepts them only when they all pass, have distinct job, run and suite IDs, and point to the same Hub PR and head on main. A pending run still waits in a batch. Failures, skipped required jobs and ambiguous results block merging.

Hub Dependabot checks Actions and bot packages weekly with up to two open routine updates per ecosystem. Routine npm major upgrades stay manual. No automatic dependency merges. The offline bot tests stub Discord, so check the installed client before rolling out a library change.

Owner project scans include X3 service state and the recent error count. Raw errors stay out of the suggested goals. To check the public home page of a site, put its public DNS hostname alone in RETRO_SITE_HOST or BRIDGES_SITE_HOST. HTTPS HEAD checks report availability only. A redirect does not prove the destination is healthy. No hosting credentials are needed.

For Bridges, use a separate least-privilege ClickUp account limited to the approved list. Configure BRIDGES_CLICKUP_LIST and BRIDGES_CLICKUP_TOKEN privately on the Mac. The ClickUp token may have wider permissions than this read-only integration. `bridges status` in HQ reports the public site response and open and past-due counts for the first page. To share those counts in one authorized founders channel, also set BRIDGES_OPS_CHANNEL to its ID. The existing role and status permission checks still apply. No ClickUp tasks are created, changed, copied to notes or used as agent instructions.

### Crease on the Mac

“Start autopilot for Crease on the Mac: improve queue reliability” explicitly selects a detached planning checkout at origin/master, then a task worktree for local changes, Ruff, mypy, pytest and independent review. Worktrees isolate Git changes only. A fresh owner confirmation is required. Ordinary Crease goals still plan on the PA PC. Neither PA changes nor unmerged PRs are included on the Mac. Review any overlap with active work first. Publish with `push T<n>` and review on GitHub against master. No automatic Crease publication or merge.

After updating Hub, run the following on the Mac as the admin account. Setup leaves an existing dirty or non-master checkout for inspection. It requires GitHub read access as jarvis. Confirm the scripts are present in the updated checkout first.

```bash
/opt/homebrew/bin/brew install python@3.12 ffmpeg
sudo -H -u jarvis bash /Users/jarvis/projects/server-hub/jarvis-crease/setup-isolated.sh
```

For an existing checkout with unfinished work, use a separate clean copy of master. Run this only after the updated script is installed. Each run creates a new workspace under the jarvis account. Keep the workspace referenced by the helper. It replaces the helper only after Ruff, mypy and pytest pass.

```bash
s=/Users/jarvis/projects/server-hub/jarvis-crease/setup-isolated.sh
grep -q -- '--separate' "$s" && sudo -H -u jarvis bash "$s" --separate
```

### Optional external monitoring and personal calendar

Create separate Healthchecks.io checks and an independent notification destination. Keep the UUID portion of each private ping URL in the bot settings only. Use a ten-minute period with twenty minutes of grace for HC_BOT (Discord connected and polling), HC_OLLAMA (API and both model probes), HC_PA (worker Codex response), HC_DESK (active desk service) and HC_BACKUP (healthy Time Machine reading). HC_MORNING signals a complete morning post once per day, allow at least an hour of grace. Pings contain no body. Missing signals can mean disabled polling, stale backups, service or network failure. Check “brain status” for configuration and verify receipt on the monitoring site. Leave unused IDs unset.

For owner HQ availability enable Google Calendar API and the calendar.freebusy scope in the existing personal Google OAuth project. Reconnect using the same local tunnel as Drive. This replaces the personal refresh token only after Gmail, Drive and calendar verification. Store no OAuth URLs in Discord.

```powershell
ssh -L 127.0.0.1:43871:127.0.0.1:43871 epondboys@Jarvis
```

```bash
sudo -H -u jarvis /opt/homebrew/opt/node@24/bin/node /opt/jarvis-bot/gmail.js personal --drive-calendar
```

Open the printed URL on the tunneled computer. Try “when am I busy?” in owner HQ. Only busy times are shown. Enable CALENDAR_BRIEF=on only if everyone with access to HQ may see those times. No event writes or Bridges calendar access.

For a new owner HQ goal only, try “Start autopilot for X3 with draft PRs: improve scheduling reliability”. Review and confirm the preview. X3, Hub (public) and Retro support this single-project option. A clean, independently reviewed single commit on the current main base can be pushed to a new task branch with a draft PR. This needs GitHub Contents and Pull requests write access. Drafts can trigger hosted checks. The bot uses a generic title and body. The code itself goes to GitHub. File filters cannot guarantee the absence of sensitive data. Use only for work suitable for publication. Repairs with multiple commits, delayed review retries and ambiguous publication results need manual inspection. Renewals drop draft permission. Pausing cannot recall an already submitted write. Owners mark drafts ready and retain merge control.

Owner HQ supports “Check my projects” and “What is broken in Crease?”. The morning report includes the same read-only scan unless `PROJECT_SCAN=off`. It checks GitHub branch heads, recent open draft and dependency PRs, the installed Hub revision and outstanding owner task failures. It suggests a goal for preview without starting work. Bridges is excluded from this cross-project scan. Missing access is reported separately from failed checks. Revision equality alone cannot establish runtime health.

## Installing several Jarvis PRs from owner HQ

`pr 123` and `pr 123 crease` show GitHub Actions results for the head commit separately from merge conflicts. Review apps do not count as tests. Hub merges require Checks read access and a successful GitHub Actions job named **Hub checks**. Missing, unreadable, incomplete or unsuccessful results stop the merge. Batches can wait about three minutes per PR for GitHub. If a task confirmation opens a new PR, Jarvis may ask you to retry after CI finishes. Drafts must be marked ready on GitHub. Jarvis no longer retries refused PR operations as direct merges.

The bot checks head results. GitHub branch rules are still needed to enforce checks for other writers and changes to the base branch. After the first passing workflow, require **Hub checks** from GitHub Actions on main, require an up-to-date branch if appropriate and review bypass permissions. Protect workflow changes with independent review. Other projects keep their own CI policies.

Send “Merge 76 through 83 and update” or “Execute all Jarvis updates from #76–#83”. Review the titles, authors, revisions and any branch changes. Send `confirm merge 76-83 and update` from the same account and channel within ten minutes. Use “merge 76-83” to merge only. “Merge 76” previews a single hub PR and “merge T76” refers to task T76.

Ranges cover up to 20 consecutive server-hub PRs. Jarvis checks the entire range, skips PRs already merged into main and processes the rest in order. A stacked PR can move to main after the exact earlier branch revision in the preview merges. If a retarget or merge response is lost, Jarvis checks the PR again before continuing and never repeats the write automatically. Drafts, forks, missing numbers, changes or unresolved GitHub checks stop the batch. Use `cancel batch` to stop after any in-flight request. Earlier merges remain in main. Repeat the original request to preview the remaining work.

Installation uses the usual hub updater once after the whole range succeeds. It installs the latest main, including other changes already there, and checks X3. A standalone `update` also checks X3 when the hub version is current.

## Delegating ongoing project work

X3 planning reads a detached copy at `~/work/x3-planning`. An edited planning copy stops the next plan for inspection. Task branches use the fetched main revision. The scheduled project refresh fetches X3 changes and leaves service deployment to the hub updater.

Ask **Why is X3 stuck?** or **What is blocking Retro?** in owner HQ for a saved goal and its next step. Jarvis rechecks the linked task, even after it ages out of the two-week shortlist. A pause or expired window still requires review. Asking never starts work or renews permission. The project dashboard and morning briefing use the same recovery advice.

Jarvis allows 12 paid agent launch attempts per rolling 24 hours across standing goals by default. Set `AUTOPILOT_DAILY_CALLS` to 0–99 in the bot settings to adjust this. Zero or invalid values suspend automatic calls. The counter persists before each launch including retries, fallback agents, repairs and reviews. Manual requests, local work and unrelated practice runs are separate. Each attempt can consume a different number of tokens.

The confirmation, autopilot status and usage report show the allowance. When it runs out after planning, eligible new goals retain their saved plan until capacity returns. New editable goals get one idle retry at least 30 minutes after an unavailable review. The retry uses paid capacity and checks the saved goal, branch, commit, tree and test results. It cannot edit files. An outstanding review still needs attention after this retry.

With local help enabled, newly confirmed goals on X3, Hub, Retro, Bridges and Trading give the installed Ollama agent model up to 15 seconds to choose up to five likely files from 80 filtered Git paths. The model receives the standing goal and filenames only. The paid planner verifies the choices. Missing or invalid responses fall back to normal planning. `local off` skips this assistance. Remote PA PC and Base44 work skips this step. Planning help grants no edit permissions. The HQ project report includes planning-only projects and shows missing check history explicitly.

Jarvis classifies failed checks locally before saving results. The agent receives fixed failure categories and suggested checks. Setup failures and unverified checks block automatic code repair, including when another test fails in the same run.

Ask “How are my projects doing?” in owner HQ. Jarvis uses local task records in that channel. It shows the last recorded check suite and its age, plus two seven-day windows of autopilot build results by finish date. A first-pass success requires all requested checks, a change and a clear review when required. Repair results count completed retests. The merge count reflects current merge status for each window. Manual retries replace the task’s prior attempt and leave the autopilot sample.

After two distinct Autopilot tasks in the same goal show the same recognized failure category on a check within 14 days, project status and the next planner can suggest a focused check. These are diagnostic hints. A repeated category alone cannot establish the cause. A clean run clears the suggestion. No new goal, permission or training record is created.

The morning briefing flags a check that failed or went unverified on at least two tasks in 14 days until the same check passes again. It also flags outstanding reviews and interrupted work aged three to fourteen days. Future autonomous plans get the repeated check names and task IDs. These reports use saved outcomes and make no agent calls.

“How is X3 doing?” also shows prevention suggestions when two or more tasks under one goal recover from the same check and failure category within 14 days. Local retries and verified, merged repairs count separately. A clean first pass clears that check's pattern. Up to two suggestions reach the next planner for that goal. These are informational and never start work or trigger a morning alert by themselves.

Goal previews, the queue and project health flag missing local setup for X3, Hub and Retro. The morning report limits setup alerts to active editing goals with cycles remaining. These read-only checks inspect the local checkout, test directories, runtimes and helper files. They do not fetch Git updates or prove a browser can launch.

For newly confirmed editing goals, missing prerequisites before planning or before build approval share two idle rechecks, after 30 minutes and then another two hours. A saved plan resumes without a second planning call or cycle if setup returns, the plan and revision still match and the goal is still authorized. Permission problems, exhausted retries or a failed final worktree check require review. Existing goals keep their original limits.

New goals can carry up to two proposed milestones into the next planning cycle. Ask “How’s X3 doing?” to see them. The planner checks them against current code and the confirmed goal each time. Projects with fewer cycles go first, with X3 winning ties. When both paid agents are cooling down, Jarvis waits before starting a cycle.

If foreground work takes the queue after planning, Jarvis saves the finished plan. It can resume that same plan after a restart without another planning call or cycle charge. Jarvis checks the goal, plan, checkout revision and other project work first. An interrupted agent run still needs review.

In the owner's home Discord channel, type `Keep working on X3 automatically: improve scheduling reliability` or `start autopilot for all`. All uses a default goal of finding a reproducible reliability issue or regression gap, starting with X3. Review the scope and type `confirm autopilot` from the same account and channel within five minutes. Use `autopilot status` for progress and `pause autopilot` or `pause autopilot x3` to stop.

Ask “Show me the project roadmap” or “Show me the X3 roadmap” for your goals here, the last three merged milestones per goal, open work and proposals. “Keep X3 going for another week” or “Renew autopilot for all” previews expired or cycle-limited goals with no pending work or unmet dependencies. Review the selected projects, browser downloads and scope before saying “confirm autopilot” within five minutes. If a selected goal changes, request a new preview. Renewal grants up to three cycles over seven days, keeping milestones, prior retry use, project order, permissions and rolling daily limits. Paused or completed goals stay stopped.

To select a group, try “Keep working on X3, Retro and Bridges automatically: improve reliability”. Each receives the same goal. In new sequences like “start autopilot for X3 then Hub then Retro”, each project waits for the preceding goal’s first qualifying merge or your verification of its completion report. Editable goals require the original checks and independent review on the merged revision. Planning-only goals can still hand off through a manual merge. Ask “What can you work on next?” for the blocker and task ID. New goals require the planner to cite evidence and offer an independent check before claiming completion. For standalone and ordered goals, check the result yourself, then say `accept completion T<n>` in owner HQ to record verification and release any dependent goal. A changed report invalidates verification. Only the original owner can verify it. A recorded merge does not verify deployment. Replacing a prerequisite blocks its dependent until you propose a new sequence. Existing approvals retain their original terms.

Jarvis checks for idle time each minute from 5 am to midnight on the Mac. A goal lasts seven days and allows three cycles per project, with four starts across projects per rolling 24 hours and at least 15 minutes between starts. A cycle can use multiple paid agent calls. It plans one step, reports in the home channel and waits for a recorded merge before continuing. Interrupted runs, outstanding work, local changes and failed checks need review. Background tasks have training disabled.

Between 6 pm and 8 am Eastern an owner can send `autopilot overnight` in Discord HQ and confirm with `confirm autopilot overnight` within five minutes. Only the previewed local Hub and isolated Mac Crease goals can use the extra slots. Automatic drafts, replacement goals and teaching get no increase. The trial requires the default budget and raises the shared rolling ceilings to eight starts and twenty paid attempts. At 8 am Eastern, on `stop autopilot overnight` or on a global pause, the normal caps apply again. Earlier usage still counts, so further work can wait until older calls roll off. The trial survives a restart and never renews itself. Quiet hours, spacing, reviews, goal limits and publishing restrictions still apply.

X3, Hub and Retro can run a scoped change on a separate branch with fixed checks and one repair and retest for ordinary test failures. Tests run as the Jarvis user and can execute project code. Use trusted checkouts. Pushing and merging require owner action. Sixes, Crease, Trading, Bridges and Bridges-test stop at a plan because they use shared machines, publishing workflows or lack a fixed local test suite. Include `plan only` to limit any project to planning.

Before paid planning for editable goals, Jarvis checks access to the local runtime or helper and required test paths. For new Retro goals the confirmation lists permitted Playwright downloads. WebKit is the default. Mention Firefox to add it or include “offline” to skip browser downloads. Jarvis probes the shared installation before implementation. Missing package installations still require owner setup. Existing approvals keep their previous download and review limits.

After local checks pass on a new goal, Jarvis asks the other paid coding agent for a read-only review of the branch diff. The morning briefing flags concerns and missing reviews. Use `details T<n>` for the finding. Large patches and detected secret markers require manual review. A clear review still requires your merge decision.

Each cycle sees previous merged files and check outcomes for that goal. Where no build preference applies, Jarvis compares up to 20 recent background changes with the same checks, project and owner channel. Verified merges and repairable failures count. Local retries, setup problems, cancellations and changed merge revisions are excluded. With at least three comparable results per agent and a gap of 25 percentage points, Jarvis favors the higher first-pass merge rate. Task details show the preference and counts. Cooldowns and fallback can change which agent actually builds.

For a confirmed standing goal, ask “How’s X3 doing?” in owner HQ to see milestones, test and review outcomes, and starts used across projects in the last day. The daily briefing counts recorded agent runs separately from cycle starts.

Newly confirmed goals share one repair attempt across test failures and reviewer findings. A reviewer must identify a changed file and added line. The builder checks the reported defect independently. Jarvis reruns checks and requests one more paid review if a fix changed the commit and passed. Unresolved findings appear in “what needs me?” and the initial finding stays in task details. Older confirmations keep their previous repair scope.

When a runner reports test counts before a repair, Jarvis compares the retest against those counts. Fewer discovered tests, more skips or TODOs, more expected failures, or a missing retest count require review. X3 expected failures do not count as passes. The comparison stores counts only. It cannot detect a weakened assertion or a replacement test with the same totals.

The installed updater requires a nonempty Hub TAP report with matching totals and no failures or cancellations. Both staged and live X3 checks require a single unittest summary with OK and at least one real pass after skips and expected failures. A new updater script takes effect on the next invocation after installation.

## Working by conversation

In owner chat, try “What happened with Retro?” or “Keep working on X3.” Jarvis uses the current project and channel for short follow-ups. “Keep going” can request a new plan or bring back pending work. It never grants approval. Taught phrases still take precedence over these shortcuts.

Name earlier tasks in a request ("plan T68-T72", "redo T70") and Jarvis gives the agent his own records of them: what you asked, the plan's summary, the result and recorded checks. Agents can't read Jarvis's task list themselves. With no project named, the request goes to the project those tasks were in.

New owner plans can include a list of checks. Review it before saying “go ahead with the X3 plan.” Jarvis runs those checks after the agent finishes and reports results in the conversation, task details and morning digest. Independent checks continue after a failure. Check results reflect the working copy at the time of the run.

- Hub runs the bot tests and X3 runs Python unit tests with temporary home directories.
- Retro runs unit tests, a build and WebKit. Ask for Firefox to include it. If the approval mentions a download, Jarvis checks for Playwright’s Firefox binary and can install it through the shared clone when missing. “No downloads” keeps it offline for browser setup. Existing plans retain their original scope.
- Sixes and The Crease use the PA worker for the editor build and tests respectively. Stopping SSH may leave a remote process running.
- Trading and Bridges use a Git patch check. That checks whitespace and conflict markers only. The Bridges test copy keeps its separate Base44 workflow.

Checks use fixed programs. They still execute project code as the Jarvis user or on the PA PC. Review the plan before approving. Existing publishing and backup rules still apply.

Restart questions now read current PA PC health without requesting a restart. `Do not restart pc`, `cancel restart`, and a contextual `no` decline the owner's pending restart in that channel before the language router runs. A queued restart can be withdrawn before dispatch; a command already sent to Windows is explicitly reported as not cancelled. Questions and refusals never authorize a restart.

`recovery check` reads fresh health and recovery settings, including PA automatic sign-in/SSH startup and Jarvis's power-on schedule. It does not reboot machines or claim that runner registration proves project access. See [remote recovery evidence and verification](../docs/REMOTE_RECOVERY.md).

Jarvis's private phone channel. Written November 20, 2026. It runs on the Mac mini `jarvis` as the standard user `jarvis`, starts at boot, and:

- answers **only the owner accounts** listed in `OWNER_DISCORD_ID` (BDev and epondboys, comma-separated); everyone else, and every other bot, is ignored
- `status`: uptime, disk, local AI (Ollama) health and models, whether `tradingserver` answers over Tailscale
- `briefing`: the "Needs you" list from a daily briefing file, if one is set
- `local ask hub How does task approval work?`: asks Ollama to read the Mac's current hub checkout. The explicit local command skips Git fetch, live desk requests, and external coding agents. If the files do not support an answer, Jarvis reports that. `local results` counts answers, uncertain results and errors over seven days.
- `local research check` runs the installed local researcher on a temporary project. It must report a setting in a specified sentence with the right source line, read a changed value, and withhold an answer when the files lack it. A checker compares the replies with the fixture. Use `local research results` for the last completed score. This practice is separate from owner ratings on real questions.
- After `learn`, send `local agent draft hub queue Explain how approvals and queued tasks work`. Ollama uses the hub's saved skill card to design a short research checklist. Jarvis shows you the checklist and saves it under the name `queue` for this project.
- Send `local agent ask hub queue What happens when two plans are waiting and I say go?` to try the checklist against the current checkout. Use `local agent list hub` to see saved names and `local agent show hub queue` to read one. To try a revised version after learning new material, draft it under a new name.
- `local agent results hub queue` shows that specialist's seven-day record, including answers you verified. Send `local agent use hub queue` to make it the local researcher for regular hub questions. `local ask hub …` stays on the Mac. A regular `look hub …` can hand off to an outside agent when local research is inconclusive. Explicit agent choices and project settings take priority. Use `local agent reset hub` to restore the general researcher.
- Check the cited line, then use the answer ID in `local agent rate <id> correct|wrong <what you verified>`. Write a self-contained detail, such as “With two pending plans, go asks which task to approve.” The specialist can consult its three latest notes and must still cite current files. `learn` also indexes your note for the project and can use it in the project skill card. Repeat the command to revise a rating, or use `local agent unrate <id>` to withdraw it. `local results` counts the specialist answers you checked over the last seven days.
- Ordinary project questions and coding requests follow the configured routing and may use Claude Code or Codex. `help` lists the commands on the installed bot.
- posts a morning summary at 07:30
- Task commands can plan, build, push and merge through the project's configured approval flow.

The code lives in `/opt/jarvis-bot`, owned by root, so the bot can't rewrite itself. The token lives only in `/Users/jarvis/.jarvis-bot.env` (owner `jarvis`, mode 600). Never in this repo, a note, a photo or a chat.

## 1. Discord (only you can do this part)

1. Go to <https://discord.com/developers/applications> → **New Application** → name it `Jarvis`.
2. **Bot** tab:
   - **Reset Token** → **Copy**. Keep it on your clipboard only until step 4; don't paste it anywhere else.
   - Turn **Public Bot** OFF.
   - Turn **Message Content Intent** ON. Save.
3. **OAuth2 → URL Generator**: scope **bot**; permissions **View Channels**, **Send Messages**, **Read Message History**. Open the URL and add Jarvis to **your private server** (make one just for you if needed, with a `#jarvis` channel).
4. In Discord: **Settings → Advanced → Developer Mode** ON. Right-click your own name → **Copy User ID**. Optionally right-click `#jarvis` → **Copy Channel ID**.

## 2. Install on Jarvis (admin account `epondboys`)

Copy this folder to Jarvis first. From the PA PC in PowerShell (asks for Jarvis's admin password):

```
scp -r G:\AI-Projects\server-hub\jarvis-bot epondboys@jarvis:~/
```

(Use Jarvis's IP instead of `jarvis` if the name doesn't resolve.) Then on Jarvis in Terminal:

```
sudo bash ~/jarvis-bot/install.sh
sudo nano /Users/jarvis/.jarvis-bot.env
```

In nano, fill in `DISCORD_BOT_TOKEN`, `OWNER_DISCORD_ID` and (optional) `JARVIS_CHANNEL_ID`. Save with Ctrl+O, Enter, then exit with Ctrl+X. Then start it:

```
sudo bash ~/jarvis-bot/install.sh
```

Jarvis posts "Jarvis is online" in your channel or DMs. Type `help`.

## Day to day

- Log: `sudo tail -n 50 /Users/jarvis/Library/Logs/jarvis-bot.log`
- Stop: `sudo launchctl bootout system/com.pondboys.jarvis-bot`
- Start or update after changes: `sudo bash ~/jarvis-bot/install.sh`
- New token (if it ever leaks): Developer Portal → Bot → Reset Token, put the new one in the env file, rerun the installer.

## Needs

- Ollama running (it runs in the admin account's login session; after a reboot, log in to `epondboys` once to unlock FileVault and start it).
- Node 24 at `/opt/homebrew/opt/node@24`.
- `jarvis` must stay a **Standard** account; the installer refuses to run if it's an admin.

## Later phases (not in this bot)

Gmail/Drive (Jarvis's own Google account, read-only and drafts only), iMessage (Jarvis's own Apple Account), dispatching work to project agents with tap-to-approve. See `../BRAIN_PLAN.md`.

## Agent tasks (added November 23, 2026)

Owners can ask Claude Code (your Claude subscription) or Codex (your ChatGPT subscription) to work on a project, with your approval in between. Claude Code is the default; add `--codex` to `plan` to use Codex (it runs in its own read-only or workspace-only sandbox with no network). Codex uses the ChatGPT sign-in saved in the jarvis account, so it needs no token:

- `plan <trading|retro|crease> <what you want>`: read-only (Read/Glob/Grep only). Replies with a plan and an id like `T1`.
- `approve T1`: carries out that plan in a separate copy, `/Users/jarvis/work/T1`, on branch `jarvis/T1`. It may edit, run tests and commit there. `git push` is blocked, and the GitHub token is read-only anyway.
- `tasks`, `cancel T1`, `discard T1`.

You review and push from a PC (the reply prints the exact commands):

    git fetch epondboys@10.10.10.240:/Users/jarvis/work/T1 jarvis/T1:jarvis/T1

One-time setup:

1. As the jarvis user at the Mac (not through sudo): `claude setup-token`, then `nano ~/.jarvis-bot.env` and paste it after `CLAUDE_CODE_OAUTH_TOKEN=`.
2. On Jarvis as epondboys, so PCs can fetch task branches from jarvis's folder: `git config --global --add safe.directory '*'`.
3. Rerun `sudo bash ~/jarvis-bot/install.sh`.

Tasks use your Claude plan's usage limits. One task runs at a time; planning times out after 10 minutes, approved work after 30.

## Push tokens (`push T<n>`)

Agents never push. When a task on Jarvis is done, the owner sends `push T<n>` (or just "push" for the latest one) and
Jarvis sends branch `jarvis/T<n>` to GitHub with a review link; merging stays on GitHub. Two locks keep main safe:
the bot only ever pushes `refs/heads/jarvis/T<n>`, and a root-owned `pre-push` hook in every project copy refuses
anything else (installed by install.sh step 4e). A node_modules link committed by mistake is removed before pushing.

Optional: by default Jarvis pushes with his saved GitHub login (read and write). To use a separate token instead: GitHub > Settings > Developer settings > Fine-grained tokens > Generate new token. Name "Jarvis push",
resource owner epondboys-dot, repositories: ai-daytrading-bot, retro-game-platform, the-crease, x3-discord-admin-ai,
server-hub; permission Contents: Read and write. Then on Jarvis: `sudo nano /Users/jarvis/.jarvis-bot.env`, paste it
after `JARVIS_PUSH_TOKEN=`, save, and `sudo launchctl kickstart -k system/com.pondboys.jarvis-bot`.
Bridges uses its own deploy key and pushes automatically; Sixes and Crease push from the PA PC (`push sixes`).

## Project channels

The owner channel and owner DMs handle hub administration. A private registry can enable project-only conversations for Bridges founders and designated X3 owners. See the [channel permissions and Mac setup](../jarvis-bridges/README.md#discord-channel-setup).

With tasks enabled, ask “What’s left?” for your own open work or “Did the tests pass?” for the latest task. “Tell me more” can use your last plan or answer after a restart. “Build it” and “try again” require one eligible task and the existing permissions. Jarvis retries malformed edit JSON once and checks the staged diff for whitespace errors and conflict markers. App tests and branch review are still separate. Chat context belongs to each requester within the channel, while the explicit task list remains shared. Training stays off.

## Local model bake-off

In the owner channel, send `training` to refresh the local history, then `models` to see installed sizes, configured roles and last observed use. Last use is unknown until a probe or comparison observes the model. `health` checks the Ollama version, loaded VRAM, model directory size and a one-line reply from the agent and fast models within 30 seconds.

Qwen 4 (`qwen4:35b-a3b`) has been the brain since Dec 9; [docs/MODEL_PLAN.md](../docs/MODEL_PLAN.md) has the current roles, every comparison and the Dec 17 exam. To try a new model, the owner approves the download and pulls it on the Mac (`OLLAMA_HOST=127.0.0.1:11434 ollama pull <tag>`). Then send `exam <tag>` in HQ for the full exam (about an hour, against the brain), or `bakeoff fast <tag>` / `bakeoff agent <tag>` for the quick role checks. Each compares the candidate with the current model. Repeat monthly and after a model change. The agent comparison uses a paid, tools-disabled Claude top-tier judge for each eligible historical plan per model. After the first completed multi-model agent comparison, idle practice compares new owner-approved paid plans. The morning post groups matches by project and model. Private local drafts and one-attempt records live in ~/hub/bakeoff/practice. Set BAKEOFF_BACKGROUND=off to disable future runs. Loaded-memory and on-disk warnings default to 38 GB and 100 GB respectively.

One fifth of normalized owner phrases and task families are permanently assigned by hash to evaluation. Future training exporters must exclude every family for which `heldOut` returns true. `training accept T<n>` records explicit acceptance of a completed look answer, and `training withdraw T<n>` revokes it. Only accepted answers containing file:line references enter historical citation scoring. The independent research practice checks reading a real fixture, a changed value and an unsupported question. Look replay requires exact text after whitespace normalization. Set BAKEOFF_JUDGE_ANSWERS=on to allow a paid Claude judge to assess paraphrases with matching citations. The judge compares a plan to an approved reference or assesses whether it avoids the defects of a rejected one.

`OLLAMA_FAST_MODEL` selects the helper used for live routing, project selection and quick chat; when unset, those keep using `OLLAMA_MODEL`. A bake-off does not change either setting.

Live routing and fast comparisons request the same constrained JSON schema: intent categories, available action names and known projects are separate fields. This prevents invalid field values at generation time but does not establish that the chosen route is correct.

Fast comparisons use live action descriptions and routing instructions without learned phrases or conversation history. Standalone routes must match intent, action and project. Explicit `none` matches `null`. Extra steps, task references, revisions, corrections and clarification requests fail the comparison. Reports show recognized labels and suppress invalid model text. The synthetic screen, owner bake-off and idle practice share scoring rules. After a suite change, rerun `bakeoff fast` before relying on earlier advice. Old reports remain on disk.

Fast runs below 20 held-out examples are labeled preliminary and cannot recommend a model. At least 90% routing accuracy is also required, alongside a unique best score and no errors. These are operational screening thresholds, not proof of statistical confidence or readiness for every task. Memory observations include the peak total loaded model VRAM and how often the main brain was present in candidate snapshots. A missing main brain is reported as not observed, not as an incompatibility: the benchmark does not preload it. Snapshots do not establish sustained co-residency or total system memory use.

`bakeoff memory qwen3.5:4b` runs a separate owner-only, idle-only check with installed local weights. It alternates four short main/helper probes at 8192 context, requests five-minute keep-alive, and records load times and whether both models appear in each loaded-model snapshot. It does not unload other models, download anything, change assigned roles, or run paid agents. Existing loaded models may affect the outcome. Results append to `~/hub/bakeoff/YYYY-MM-DD-memory.md`; failed probes and unavailable snapshots are explicitly reported. This checks short-term residency, not sustained capacity or routing accuracy.

Reports append to `~/hub/bakeoff/YYYY-MM-DD-<role>.md`. Throughput uses Ollama generation timings. First token measures time until streamed answer content arrives. The memory column samples per-model VRAM reported by Ollama, not total Mac memory. Research practice uses the existing non-streaming agent and contributes only to quality and memory. Compare scores on the same run. A tie, an incomplete comparison or a practice-only result leaves the selection open. The owner chooses production models after testing on Jarvis. MLX training awaits an owner-confirmed dataset and model selection. Owner voice notes can supply approved router examples (below).

## Spoken replies

“Voice on” in owner HQ or an owner DM adds an MP3 of each conversational reply (after a short pause, so progress messages don't each get read). “Voice off” stops it, “say that” reads the last answer, and “voice lewis” (george, daniel, fable, emma, isabella and others) changes the voice. A request that started as a voice note (`use voice <id>`) is answered out loud once even when voice is off. Audio is made on the Mac and attached; nothing plays on the Mac's speakers.

**Voice agent** (Dec 16, `voice-agent.js`, `voice-worker.js`).
- **Models stay loaded:** Whisper and Kokoro run in long-lived workers, so hearing a question and speaking an answer take about a second each instead of about ten. If a worker fails, the old one-shot scripts are used.
- **Hourly self-check:** the agent speaks “Jarvis voice check.” and hears it back. If that fails, it first restarts the workers. If voice is still broken, it reruns that engine's setup script from the checkout, at most once a day; the script reinstalls the frozen `requirements-installed.txt`.
- **Posts in HQ only when voice breaks or recovers.**
- **Commands:**
  - “Voice check” shows both engines, timings, loaded workers and the last day of use.
  - “Voice repair” runs the repair now.
  - “Voice restart” reloads the models.
- **Brain:** the Agents region shows the same status.
- **Settings:** `VOICE_WORKER=off` turns the workers off.
- **Code changes:** coding agents follow [the voice engineer playbook](../.claude/agents/voice-engineer.md).

Until the local voice is installed, replies use the Mac's built-in British voice. For the natural voice (Kokoro-82M, Apache-2.0, MLX, about 350 MB, pinned revision, safetensors only), run once from the admin account after `update`:

```sh
sudo -H -u jarvis bash /Users/jarvis/projects/server-hub/jarvis-mlx/setup-speech.sh
```

## Voice notes on Jarvis

From the admin account install ffmpeg and Python with `brew install ffmpeg python@3.12`. Then run the following in Terminal as the standard `jarvis` user from the updated project checkout.

```sh
cd ~/projects/server-hub
bash jarvis-mlx/setup-voice.sh
```

The setup downloads mlx-community/whisper-small-mlx at revision 45f3915923c7a79a5a5b5a7d909d39aeb0e5630e into ~/hub/mlx/models/whisper-small. MLX runs on demand and offline. The bot accepts up to 12 MiB and five minutes per note in the owner channel or a direct message. It decodes audio from memory. The transcript preview stays available for ten minutes. To use the words as a normal request, reply `use voice <id>`. To label the spoken phrase for future router fine-tuning, reply `teach voice <id> as look hub`. Supported intents are look and work. Supported projects are hub, trading, retro, crease and sixes. This saves the phrase, verified route and voice provenance through the existing training collector. The held-out split applies to spoken and typed phrases alike.

## Task attachments

Ask for a file in the approved build. In the same owner channel or DM, send `files T<n>` to retrieve up to ten validated files from `~/hub/outbox/T<n>`. Local Claude builds can write static SVG, Markdown, CSV, TXT, JSON, PDFs or images up to 8 MiB each. For PNG charts, use a future fixed CSV renderer with numeric columns and bounded dimensions. Keep arbitrary agent scripts out of the renderer.

## Gmail drafts on Jarvis

1. In Google Cloud Console create an OAuth project and enable both Gmail API and Google Drive API. In Google Auth Platform set the branding and contact details, choose External audience, and add gmail.readonly, gmail.compose and drive.readonly under Data Access. Publish to **In production** for ongoing personal use. Google's [OAuth documentation](https://developers.google.com/identity/protocols/oauth2#expiration) specifies a seven-day lifetime for external Testing refresh tokens with these scopes. Google may show an unverified-app warning or require Workspace administrator approval. Verify the application is yours.
2. Under Clients create a Desktop app. Download its JSON to your Mac admin Downloads folder as gmail-desktop.json. Keep it private. After the bot update, run these commands from the Mac admin account.

```sh
sudo install -d -o jarvis -g staff -m 700 /Users/jarvis/hub/secrets
sudo install -o jarvis -g staff -m 600 ~/Downloads/gmail-desktop.json /Users/jarvis/hub/secrets/gmail-desktop.json
```

3. Use a browser on the Mac or configure Termius local forwarding on the phone from 127.0.0.1:43871 to 127.0.0.1:43871 over the existing SSH connection. Start the forward before using the phone browser. Run each command separately and open its printed URL within five minutes. Verify the first account is epondboys@gmail.com, the second bridges.to.brilliance01@gmail.com. Wait for account verification in Terminal after each consent. Stop the forward afterward.

```sh
sudo -H -u jarvis /opt/homebrew/opt/node@24/bin/node /opt/jarvis-bot/gmail.js personal --drive
sudo -H -u jarvis /opt/homebrew/opt/node@24/bin/node /opt/jarvis-bot/gmail.js bridges --drive
```

4. Use the main owner channel or a private DM. Try `mail summary`, `mail reply 1`, or `mail draft to name@example.com about Thursday's meeting`. Prefix any of these with `bridges` for the second account. The first 15 unread messages from the last day get a short excerpt. Reply numbers expire after an hour or restart and refer to the displayed From address. Review recipients and text in Gmail Drafts before sending. Gmail's compose scope also grants send permission. Jarvis restricts writes to draft creation. The Gmail UI link may open the drafts list depending on the client.

## Local images

1. On the Mac, wait for agent work to finish. Use the admin account in Termius. Check that Homebrew Python is 3.11 or newer. After merge and the Discord `update`, run the following.

```sh
# If native Python 3.11+ is missing, first run /opt/homebrew/bin/brew install python@3.12 without sudo.
sudo bash /opt/jarvis-bot/setup-images.sh
```

2. Setup installs mflux 0.24.0 and pinned [Apache-2.0 FLUX.1-schnell Q4 weights](https://huggingface.co/mflux-community/flux-1-schnell-mflux-q4) under the jarvis account. Allow room for dependencies, the model and its cache. Q4 files total 9.61 GB and Q8 files 18.00 GB. Startup and activation buffers add memory beyond those sizes. Record the sample's maximum resident set size and peak memory footprint from macOS time -l (bytes divided by 1,000,000,000 gives decimal GB). The offline test image must succeed before jobs are enabled.
3. In the owner channel or DM try `imagine a watercolor of a snowy barn`. Use original subjects. Named real people, recognizable logos, brands and existing characters are excluded by the prompt rules. A local classifier screens requests and can make mistakes. The bot queues behind agent work, releases large Ollama models, and generates one 768×768 PNG with a five-minute process limit. Subsequent Ollama questions can take longer while weights reload. The local PNG stays in ~/hub/outbox/I<message-id>.

## Optional Messages delivery · parked December 8

Discord handles alerts. The owner has selected zero text categories. No Apple login, phone number, Automation permission or daemon change is needed now.

If a future video or other Messages feature warrants activation, first choose a specific use case and recipient. The proposed design is outgoing only.

1. At the Mac, use the intended interactive account and check whether Messages is already in personal use. Use a separate GUI user if needed to preserve personal conversations. In Messages sign in with Jarvis's own Apple Account. [Apple setup](https://support.apple.com/guide/messages/set-up-messages-ichte16154fb/mac)
2. A future installer should place a root-owned LaunchAgent in the intended GUI session. The system bot writes opaque event identifiers into a private spool. The helper reads only allowed events, looks up one fixed owner number from a separate protected setting, and passes text as arguments to a fixed script. The helper must reject arbitrary recipients, shell text, links and paths. A future video handoff needs a validated file, size limits and explicit confirmation for that item.
3. Approve Automation for the actual helper controlling Messages at the Mac screen. Keep Full Disk Access off. Validate with one owner-confirmed test. Never read chat.db.
4. Require a signed-in helper heartbeat. After a power cut the GUI must be signed in again. Keep Discord active, show a waiting state in health, expire stale entries, and deduplicate delivery. Apply 02:00–07:00 Eastern quiet hours and a rolling limit of ten per hour. A shutdown alert may miss the power-off deadline and should expire instead of arriving after a later reboot.

### Communication feedback
Teach a phrase with "when I say morning numbers, I mean desk report". Check `phrases` and remove mistakes with `forget phrase <n>`. Current phrases replace stale route examples at collection. Exact repeats bypass inference and similar messages use up to 40 examples. Chat selects up to three relevant lines of command help locally. This changes context only.

Teach one available report or one project route at a time. Task references, revisions and chained requests depend on conversation context and cannot become shortcuts. Both messages in a correction must qualify for learning. An inferred correction leaves explicit, voice and verified phrases intact. Teach the phrase again to replace it. If an action disappears, Jarvis routes the message again.

Voice, spelling, main example collection and model practice screen for restricted project aliases, including BTB, gym and spoken X three. This conservative filter can also exclude unrelated uses of these words. Collection rechecks retained examples and omits matching rows from the rebuilt main dataset. Original task records stay in place. Separate project learning settings remain independent.

Use `training accept T<n>` after verifying an answer, or `training withdraw T<n>`. Check `training` for held-out routes. Compare the installed helper using `bakeoff fast qwen3.5:4b` when idle. Require at least 20 held-out examples and 90% accuracy before considering a switch. No automatic fine-tuning or promotion.

### Owner feedback and storage review

In the owner channel or DM, `capabilities` checks setup files for images, voice and Gmail without opening credentials. `learning` reports the same local routing practice as the morning post. `memory audit` totals selected default hub directories (25,000 entries per section, model weights before Python environments, links excluded) and flags media unchanged for 90 days. It reports the media review separately from partial MLX counts and breaks down model directories versus other files. It never deletes files. The next successful knowledge refresh skips superseded tasks as direct sources while preserving history. Other historical documents may still mention them. Old media can still be needed. Preserve task history, training, phrases, review records, knowledge, practice reports and model files. Usage and health logs already rotate after 60 days.

After a fast bake-off, idle practice tries at most four familiar routes per rolling day, one per hour, with a 30-second deadline. It never runs the predicted command. Set BAKEOFF_BACKGROUND=off to stop background comparisons. Results are keyed by a hash of model tag, phrase and target, retained for 30 days as checks run. Repeated results measure familiar phrases only. Inferred corrections are labeled separately from explicit training labels. Similar merged work supplies up to two file lists for the same owner channel and project. Verify current files before relying on them. Local build summaries distinguish Git checks from agent-reported tests.

### Project Google connections

Use one personal connection for non-Bridges projects and a separate verified Bridges account. Each authorization stores its own refresh token. Existing Gmail-only users can repeat consent with --drive. Do not share token or client JSON. For Google's External Testing audience, explicitly add both email addresses as test users.

Use `google status` and `bridges google status` in an owner DM to verify live account profiles. Set BRIDGES_DRIVE_FOLDER_ID in the private bot environment to the ID from an approved administrative Drive folder URL and reload bot settings. Only put non-client material there. No fallback to personal credentials. `drive search <title>` lists up to ten owned Docs, Sheets and Slides; `drive ask 1 <question>` passes the selected file's first 12 KB (first tab for Sheets) to the configured local model. Prefix either command with bridges for that account. Numbered selections are scoped to the account, owner and channel for ten minutes. The bot has no Drive write or share command. No paid agent handoff or training collection through these commands. Google grants account-wide read access to the credential; the folder restriction is enforced by the bot. Treat host-level access to either account's credential files as privileged.

### X3 activation recovery

The updater saves the previous Python environment after staging passes. On activation failure it attempts to restore the clean previous checkout and environment. A failed restart gets one restart of the restored copy, checked for a stable process ID. This cannot verify Discord connectivity or undo live data changes. When a checkout changed concurrently or a restore fails, inspect the reported temporary directory before retrying. Interrupted updates still need manual inspection. The new updater takes effect on the next run after installation.

### Bridges Google for founders (Dec 8)

Founder status and weekly digests use only that channel’s task records plus published owner branches with the owner’s request hidden. The channel needs the `status` permission to receive the digest. Google access remains a separate opt-in.

In the Bridges founders' channel, founders can use `drive search <title>`, `drive ask <n> <question>`, `mail summary`, `mail reply <n>` and `mail draft to <address> about <topic>`. These always use the **Bridges** account. Drive only searches the approved `BRIDGES_DRIVE_FOLDER_ID` folder. Gmail only shows mail **you labeled `Jarvis-Founders`** in the Bridges Gmail (from the last 7 days). Drafts only, never send. The owner's personal account can't be reached from that channel. It's off until you add `"google"` to that channel's `commands` in `/Users/jarvis/.jarvis-channels.json`. Reply numbers belong to the founder who listed them.

### X3 operator checks

In the private X3 owner channel, check `schedule`, `pt raw`, `permissions` and `admin routines`. Compare a real open and occupied slot with the PT post. Try `pt post tomorrow` and `cancel` before a live posting. New PT or admin requests supersede earlier previews. The owner and server must match. Bookings persist in ~/hub/x3-pt-bookings.json. If the store is unreadable, resolve it from a verified backup before retrying. A private response failure does not reverse a saved booking. Check the schedule before reposting.

Only enable staff replies in channels restricted to authorized staff. Jarvis refuses public channels but cannot certify every custom role or member override. Check Discord's role view separately. Staff and admin model requests require installed loopback weights. Tasks marked training off are excluded from all example exports. Eligible structural admin patterns may guide X3 alone. Explicitly saved routines and the private admin audit are operational records, separate from training. X3_LEARNING=off disables automatic examples.

## Rewind Arcade checks

Run `retro checks` in HQ to check the Mac helper and shared dependencies before an agent run. An empty task worktree is normal. The first helper call links the main installation. Unit checks use `retro-test`, builds use `retro-test build`, and browser checks use `retro-test browser` (WebKit) or `retro-test firefox` (Firefox opt-in). The helper never downloads browsers. If the main installation needs dependencies or browsers, the owner can run `sudo bash /Users/jarvis/projects/server-hub/jarvis-retro/setup-retro-dev.sh` after updating Jarvis. It installs packages and Chromium, WebKit and Firefox, then runs unit and build checks.

## X3 availability and knowledge answers

In a private X3 staff channel, ask `Jarvis, which PT slots are open tomorrow?` or `Jarvis, list booked PT slots today`. The private X3 owner channel accepts the same questions. These specific lookups read the PT schedule directly and link to the booking post. Open times exclude slots that have started in Eastern time. Duplicate posts need a staff check. The bot still handles more detailed schedule questions through the existing local assistant.

In HQ, `ask` applies the same similarity threshold as chat context. It lists the passages the model cited and withholds answers with missing or out-of-range citation numbers. A valid passage number identifies a source for human review.

## Model and X3 acceptance checks

In the private X3 owner channel, run `x3 acceptance` and cross-check the displayed PT times with the linked originals. In HQ, run an `ask` question and then `models` to see which model answered. Use `bakeoff thinking` for the paired agent evaluation, then `bakeoff thinking fresh` after collecting new held-out tasks. If low thinking wins, `OLLAMA_AGENT_THINK=low` in the settings file turns it on for the local agent after `reload`; bake-offs ignore it. Review inferred routes with `phrases` and track the evaluation and fine-tuning counts with `training`. See the [model plan](../docs/MODEL_PLAN.md#owner-acceptance-on-the-mac) for scoring and timing details.

## Separate goals and recovery

In owner HQ, try “Keep working automatically on X3: improve booking checks; Retro: check saves offline; Bridges: plan only for navigation”. Review the project scopes and confirm once. Separate goals run independently with X3 first on ties. Ask “What’s blocked?” for a decision summary. “Catch me up” and “What did you fix?” also work in project channels with task access.

New approvals permit one delayed retry per goal for temporary Git fetch failures or a local planning agent reaching its usage limit. It waits at least 30 minutes and uses the same cycle, daily and paid attempt limits. Pending retries survive restarts. Permission problems, local changes, interrupted edits and failed deployments still need review.

## Combined local checks

Say “Test my local models” in HQ to run one sequential suite. Say “Stop model tests” to interrupt it. The suite uses the active agent for eight JavaScript and eight Python repair choices (including booking times, duplicates and permissions), the embedding model for twelve nearest-document questions, the vision model for eight generated numeric displays, and the router for 96 synthetic cases. Completed router scores are reused for the same revision and suite. Missing roles do not prevent independent checks. Each role can also compare up to three installed alternatives with `bakeoff coding`, `bakeoff embeddings` or `bakeoff vision` followed by tags.

No inbox attachments, private documents, paid calls, generated code execution or index writes are involved. Results include elapsed time, model revision and exact-match counts. Retrieval ties use the worst rank. The last report per role is stored in ~/hub/bakeoff and included in “Should we switch models?”. These are narrow checks. They cannot establish real screenshot comprehension, coding ability or a replacement decision by themselves.

## Model selection evidence

Ask “Should we switch models?” in HQ. The last owner comparison for each role is checked against the current assignments and installed digests. Results expire for advice after 30 days. Jarvis rechecks scores against current decision rules and flags damaged comparisons. Coding, vision and retrieval screens also expire when their test inputs change. The local v1 model-evidence.jsonl ledger stores scores and sample hashes without raw answers. Recommendations require stable revisions, no errors and a unique owner-case leader. The router needs 20 examples at 90% or better. The agent needs 10 at 80% or better plus all three independent research checks. These are screening thresholds, not proof of superiority. No automatic switch.

## Automatic local router checks

Ask “How are my models doing?” in HQ for the last six model revisions. The background queue runs at most one synthetic prompt per minute when idle. It covers the active fast model, BAKEOFF_FAST_MODELS and installed small candidates matching a watched revision. No tools, downloads, paid judge or automatic switch. Set MODEL_SCREEN=off, BAKEOFF_BACKGROUND=off or use local off to stop automatic screening. Three consecutive errors stop a candidate. Run `bakeoff screen [tag]` to finish a partial comparison, or retry a stopped one. Completed results are cached by model digest and suite signature. The v1 screen.json stores categories, latency and outcomes under ~/hub/bakeoff. p95 includes local model verification and loading time.

The 96 synthetic cases include project focus, typos, questions versus changes, task references, refusals, ordered requests and live reports. The screen checks project switches, read-only boundaries and the task ID on a second step. It separates classification misses from runtime errors. Manual reports include only the requested installed revisions and active router. A changed suite archives previous scores under screen-<suite>.json. This checks classification only. Live routing and the screen both clean up the router's next steps first (`router-normalize.js`, Dec 15): a step that repeats the main one is dropped, sub-steps of a single request in one project are dropped unless the message asks for several things, a complete list of steps from the model is used in its order, the owner's own "then", "after that" or "first … then" sets the order, refusals run nothing, a next step must be grounded in the owner's words (its request, action name or task ID), and task, undo and merge steps ignore the project. `bakeoff screen misses [tag]` re-asks that model's failed cases once, records why each failed (wrong intent or project, a clarifying question, an extra step, invalid JSON) and shows the most common reasons with the model's own answers. Review failures and use `bakeoff fast` for independent held-out owner evidence before changing models. Agent, vision and embedding performance require separate evaluation.

## Public model watch

Changing the watched families invalidates the daily cache. Failed scans label retained tags as cached. Automatic discovery requires a tag seen in the latest scan within seven days and a matching installed digest. Active and explicitly selected local models remain eligible offline.

Ask “Any new models?” in HQ. Once daily the briefing checks the newest Ollama library page, tag pages for three recent families and up to nine configured public families, plus the first 100 open Ollama PRs. Only public family names go into requests. Set MODEL_WATCH=off to disable or MODEL_WATCH_FAMILIES to a comma-separated list. The v1 watch.json snapshot in ~/hub/bakeoff tracks tag, short digest, maximum listed GB and possible roles. The first scan establishes a baseline. Later scans highlight new or changed local tags up to 38 GB. The full report also lists families where every measured local download exceeds this filter. Download size cannot guarantee runtime fit. HTML changes can interrupt discovery. Treat the size-based roles as search hints, and support proposals as speculative. Only the owner downloads or promotes models.

## Test evidence

The first startup after this upgrade rebuilds unversioned search vectors in the background. Until publication, legacy searches assume the previous default `nomic-embed-text`. Keep the old model installed. Later changes to `KB_EMBED_MODEL` stage all vectors separately, then publish the model and vectors together. Use `learn status` to compare the configured and published models. An interrupted rebuild leaves the old index intact. A regular `learn` also completes a pending migration. Retagging different weights under an unchanged name is outside this check.

In HQ, ask “How are my local answers doing?” or use `local results`. The seven-day summary separates explicit local-only questions from automatic project lookups and counts paid handoffs that reached an answer. These counts measure usage. Check correctness separately. Research checks installed model metadata before sending content, avoids duplicate tool requests and rechecks the cited line. A current citation alone cannot prove an answer. Cancelling a numbered lookup interrupts local research and prevents a paid retry.

“What should we do next?” ranks up to three recent outstanding tasks using failed checks, stopped work and pending reviews. In HQ add “on X3” to focus on one project. In Bridges founders and X3 owner channels this uses only the requester’s channel tasks. No model call, approval or change follows from this question.

New editable Retro goals include an offline WebKit check of the built home page and catalog at 1440×900 and 390×844. A manual plan can request “check the mobile layout”. The preview lists the check. “Skip phone” omits it. The check uses local build assets, measures overflow and control bounds, and opens the catalog with a click or tap. No images leave the machine. A phone viewport cannot establish real device behavior. Older approvals remain unchanged.

Ask “What will you work on next?” in HQ to see your approved autopilot queue, current blockers, rolling start limits and paid capacity. This read-only preview uses the scheduler's current ordering. Saved plans resume first. Projects with fewer cycles used come next. At equal cycle counts fresh work precedes retries and X3 leads ties. The preview covers your goals here, while daily limits are shared. The actual start depends on idle time, agent availability and other work.

Waiting goals link to the matching task with `details T…`. A manual handoff with only a patch check still needs independent project tests. Reviewer concerns and plans awaiting approval appear separately. Planners, builders and reviewers get regression reminders for matching goals in X3, Hub, Retro and isolated Mac Crease. These reminders use fixed examples and grant no additional permissions.

Autopilot records the Git commit and file tree around a repair. Repair credit requires changed files, passing checks and a clear review of the tested commit. A merged task also needs a matching branch revision. Older retests without these records remain in history. When the same failure category recurs in the same suite and approved goal, Jarvis can point the repair agent to up to two matching merged Git ranges. The agent must reproduce the issue independently. This uses task history without updating model weights.

For tasks with recorded revisions, Jarvis warns on push and merge preview when the tested revision differs or verification is incomplete. A push still publishes the requested branch for review. Confirm a task merge from the same account and channel that saw the preview.

Unit and browser runs require a passing count even when approved manually. The project report flags fewer passes or more skips than the previous verified merged task with a recorded count for the same suite. This calls for checking coverage, since a change in count alone cannot prove a regression. Referenced owner task excerpts stay within the project and conversation.

New editable autopilot approvals include a single three-second retry for a busy port or resource during local tests, including explicit SQLite lock errors. It repeats only the affected test command, compares available test counts and leaves locks and other processes alone. The retry never installs anything. Setup failures and timeouts take precedence over lock signals. Weekly results separate these recoveries from first passes. An unexplained failure needs inspection before a paid code repair. Approved browser installations must pass a second executable check.

If a required runtime, helper or test path is missing before planning, a newly approved editable goal can recheck twice while idle, first after 30 minutes and then after another two hours. Each attempt uses a daily start. Waiting for setup does not consume a paid call or work cycle. Permissions errors and wrong file types pause immediately. Existing goals retain their original limits through renewal.

## Brain operations

The morning report can catch up for 15 minutes after its configured Eastern time if Discord was unavailable and no attempt was recorded today. A started or failed post is never replayed automatically. Staff reminders, founder digests, backups and updates keep their original times. The HQ report includes a dashboard button and flags schedule problems and unavailable sections. Use `brain status` to check the last recorded attempts, overdue health polling and stalled index progress.

**Review** in the private HQ dashboard gathers recorded decisions with check evidence and a task details shortcut. Promised checks without results are flagged across priorities, project reports, agent context, the morning digest and publishing previews. A missing result is different from a failed run. Verify it before publishing.

The [private visual brain](../docs/JARVIS_MOBILE.md) is a full-screen 3D brain (WebGL, no outside libraries). Each project is a region of the cortex; the visual cortex holds published files, the cerebellum holds agent outcomes and the core is where you talk to Jarvis. Drag to turn it, pinch or scroll to zoom, tap a region to fly in and see its tasks, workers, files and memories as a small neuron network; tap one of those for details. Regions fire while work runs and flash when something changes. After one-time Mac setup any configured owner account can ask “Open my brain” in HQ, then pair a phone or computer. Tick “Remember this device” to skip pairing for seven days (`BRAIN_REMEMBER_DAYS`, up to 30; `BRAIN_REMEMBER=off` disables it); the listener then stays up and reopens after restarts, and Add to Home Screen opens it like an app. Lock forgets that device. “Close brain” ends all sessions and forgets every remembered device. The message bar answers simple status questions on the page. Anything else, typed or spoken, works like a message in HQ #general (Dec 16, `brain-relay.js`): it is posted there as “From the brain”, runs through the same handler as your own message, and Jarvis's replies show in the brain and in HQ. Approving, confirming, merging, pushing, retrying, updating, restarting, brain pairing and desk changes are held: the brain names the command to send in HQ (also checked in `tasks.handle` for plain-word approvals). If Discord can't be reached, the brain falls back to a read-only local answer. The mic shows a listening bar with the microphone's name, a level meter and a clock, and a list to switch microphones; every recording goes to the Mac, where audio quieter than about -50 dB counts as empty so Whisper can't invent words from a muted mic. The speaker button says “Voice on” when turned on, then reads answers aloud with Jarvis's voice. The standalone Mac console still works over loopback (read only).

**Organized brain** (Dec 16, `brain-agents.js`).
- **Agents region:** a roster of every agent, grouped:
  - builders: Claude Code and Codex;
  - local AI on Jarvis: router, researcher and planner;
  - research helpers, made by you or automatically;
  - specialist roles;
  - service agents: voice, autopilot and reviewer.

  Each agent shows where it lives (Jarvis, or the PA PC for Sixes and Crease builds), a health badge and the evidence behind it.
  - Badges: Healthy, Needs a look, Failing, Unproven or Idle.
  - Evidence: verified checks, first-try passes, your `local agent rate` ratings, the router screen score, voice checks and failures.
  - Health never comes from an agent's own description of its work.
- **Every project:** sections for Now (who is working, what waits on you), Artifacts, Work, Health (checks, failures), Agents and Timeline. Chips at the top jump to each section.
- **Artifacts** are grouped as Presentations, Documents, Videos, Images, Audio and Data. They come from:
  - files in `~/hub/brain-library/<project>/` (pptx, key, docx, xlsx, csv, json, pdf, md, txt, mp4, mov, mp3, images; HTML and SVG excluded);
  - files a finished build left in its outbox in the last 30 days, the same files `files T<n>` sends;
  - merged pull requests linked to GitHub.

  - Google Docs, Slides, Sheets and PDFs from a **Jarvis Brain** folder in epondboys@gmail.com's Drive, with one subfolder per project (Retro, X3, Hub, Sixes, Crease, Trading). Bridges files come only from the Bridges account's `BRIDGES_DRIVE_FOLDER_ID`. Names and links are refreshed every 10 minutes (`brain-drive.js`); contents are never copied. Set `BRAIN_DRIVE_FOLDER_ID` to use another folder. “Brain drive” in HQ checks it.
  The visual cortex lists all projects' artifacts together. Files download from the brain; they are never run as pages.

**Local project researcher**. In owner HQ, preview `use local research inkling-2-mini:26b-a5b-nvfp4`, then send `confirm use local research inkling-2-mini:26b-a5b-nvfp4` within five minutes. Run `local research check`. All three file checks must pass on that revision before project questions route there. `local research results` shows the last completed check. `use local research status` checks the installed revision. A changed revision requires fresh confirmation and a new check. On a runtime failure the main local agent gets the question. Existing citation checks and paid fallback rules still apply. Local-only questions stay local. To revert, preview and confirm `use local research off`. Chat, plans, repair practice and code review keep their assignments.

**Agent workplace** (Dec 16, `workplace.js`, `workplace-wiring.js`). The aim is more autonomy and less subscription use: Claude Code and Codex stay the builders, and Jarvis's own agents (the local model on this Mac) learn each job from what they did.
- Workplace counts distinct eligible tasks. Proposals below their minimum move to “Collecting lessons” until the evidence returns. Only grades matching the current lesson and reference count toward readiness. Older grades without a matching fingerprint require a fresh audit. A completed, explicitly owner-approved plan without a check suite can teach planning alone. While an exam is running, Workplace defers new audits and proposals. Use `exam status` for progress or the latest saved repair counts after a restart.
- **Where lessons come from:** finished tasks plus `~/hub/training/examples.jsonl`. Answers teach after explicit acceptance. Plans teach once approved. Builds teach once merged. Diagnoses come from repairs that passed, and reviews from the paid reviewer's verdicts.
- **Builder manager:** proposes one agent per job and project once there are enough lessons. The jobs are project questions, plans, diagnosing failed checks, code review and building. Build agents wait for your approval before their first audit. Approve it in Discord with `approve agent <id>`; the brain holds approvals for Discord. Decline it with `decline agent <id>`, and it isn't proposed again for 30 days.
- **Context manager:** gives each agent its two latest worked examples from its project, never the one being graded.
- **Auditor:** grades agents objectively where it can: the files a plan names against the files the merged build changed, and review verdicts against the paid reviewer. Otherwise the local model judges against the paid agent's answer.
- **Teacher:** Local project answers you explicitly accept may guide other questions on the same project. They never count toward proposals or audit scores. Held-out examples stay out of worked examples. Withdraw acceptance to remove an answer from future context.
- **Shadow mode:** approved agents are graded on each new task Claude and Codex finish (checked at most every 6 hours, when Jarvis is idle). Nothing they produce is used. The Auditor posts once when an agent passes at least 8 of 10 graded runs. Using its work live is a separate step.
- **Cost manager:** shows paid runs, minutes and subscription cost per job and project over 14 days.
- **Your own coding agents**. In owner HQ, send `create coding agent lobby for retro in src/lobby/` or `create coding agent checks for hub in jarvis-bot/build-practice.js`. Use a literal repository path, with a trailing slash for a folder. Check the path yourself. Registration does not open it. Then send `approve agent retro-code-lobby` to start shadow practice, even if there are no examples yet. Use `workplace` to see results and `pause agent retro-code-lobby` to pause. Each agent has its own score and mistake history. It uses the configured repair model, otherwise the main model. No new paid calls or weight changes.
- On idle rounds, Jarvis assigns each eligible merged exercise to the most specific approved matching path. An unavailable exercise can fall back to a broader agent. A project shares two build exercises and one follow-up per round. Manual audits are separate. Scoped agents only practice small edits from verified Claude or Codex work outside the held-out set. When a simple numeric or strict comparison differs, one retry can receive a counterexample from the verified fix. Jarvis retains the outcome only. First tries and coached recoveries are scored separately. The hidden correction grades the edit and repeated mistakes on distinct revisions can trigger targeted reminders. Bridges and X3 stay outside this shared learning space. Existing builders and reviewers keep live responsibilities.
- **Optional teaching**. After approving a custom coding agent, send `teach agent retro-code-lobby on` in owner HQ. Turn it off with `teach agent retro-code-lobby off`. On idle rounds, a missed simple comparison can ask Claude or Codex to choose a coaching drill from a short list. Only fixed mistake categories and drill descriptions go in the question. The teacher cannot submit code or change the score. Other edits, manual audits and agents without this opt-in use no paid teaching. Two teaching attempts total per rolling day count against the Autopilot limit and leave at least one slot for project work. Teachers alternate when available. BAKEOFF_BACKGROUND=off stops paid teaching.
- A successful retry can influence another exercise after two matching mistakes on different revisions by the same agent and model. The feedback and no-feedback attempts share the existing retry budget. `workplace` reports drills and later uses. Withdrawal removes the example from future guidance. Teaching changes practice prompts only. The teacher never grants live authority.
- **Specialist suggestions**. The idle sweep and `workplace propose` can suggest one file specialist per sweep when three different eligible merges have a replayable edit in that file. They inspect at most six historical exercises per sweep and skip files already covered by a custom agent. Proposals wait for approval. Declining suppresses the same file for 30 days. Approval starts local practice only.
- **File reconstruction**. For a scoped coding agent, Jarvis tries the first edit in a private in-memory copy of the historical file. It counts exact matches after normalizing line endings, once per merged revision and model tag. Files requiring additional changes, assisted attempts and retries are excluded. Alternative correct edits may differ. This does not run code, validate a build or grant permissions.
- **Blind drafts**. After approval, a shadow planning agent can privately pick up to five files for a new owner plan while it waits for approval. The idle loop tries one task at a time on the Mac, using just the request and filtered paths at the planned commit. Jarvis saves fingerprints on the task. Nobody sees the selections before implementation. `workplace` measures how many verified tasks had overlap, what fraction of picks matched and what fraction of changed files were found. It separates unavailable runs and abstentions. These numbers never count toward promotion. A changed base or a potentially truncated file list is excluded. Remote worker plans, Autopilot, held-out tasks, X3, Bridges and training opt-outs stay outside this trial. Pause the agent, use `local off` or disable background practice to stop new trials.
- **Audit attribution**. Non-builder audits use the current main model tag. A model change or a legacy unlabelled result requires fresh grades. Replacing weights under an unchanged tag is not detected. Builder practice retains its per-model breakdown. Judge agreement and file overlap are practice signals, not proof a change works.
- **Range checks**. Jarvis checks simple JavaScript and TypeScript returns with two limits on the same finite number joined by && or ||. It checks each original, verified and proposed limit, the spaces between them and both sides of the range. A teacher can choose a drill for mixing up “both” and “either”. `workplace` counts comparison retries that fix the missed cases and preserve the others separately from first attempts. No generated code runs.
- **JavaScript coding lab**. For eligible whole-file rehearsals Jarvis parses the verified file and the rebuilt copy with the local Node syntax checker. The source stays in memory and never executes. An invalid edit can use the existing retry and, when enabled, a teacher can select a syntax drill from a fixed list. Workplace reports parse successes and recoveries separately. Syntax alone earns no credit for correctness. Unavailable checks and unsupported files are excluded.
- **Comparison trials**. For supported single-line JavaScript and TypeScript returns, the local grader checks primitive sample inputs against the old and verified comparisons. It distinguishes missed changes from regressions in previously correct cases. No generated code runs. The Workplace tally counts unassisted first attempts on distinct merged revisions for the currently assigned repair model tag. Eight clean revisions flag a specialist for human consideration only. These narrow samples cannot prove general coding ability or authorize execution.
- **Builder practice** uses approved shadow agents only. For eligible merged work with a known prior revision and a small source replacement, Jarvis gives the local model the original request and a numbered excerpt from the earlier revision. The verified replacement stays hidden. Jarvis compares first attempts in memory. For simple JavaScript and TypeScript return statements comparing one variable with a nonnegative integer, it also checks equivalence for finite numeric inputs. Other alternatives can miss. One missed edit per builder audit can get one retry with a hint. Recoveries are reported separately and never raise first-attempt scores. No model output is executed, written to project files, or used for promotion. Other builds get proposal-only practice. `workplace` breaks out exact matches and `audit agent <id>` shows recent outcomes. No model weights change.
- **Recurring comparison mistakes** on two different merged revisions trigger a reminder for that project and local model tag. Boundary and strict comparison mistakes are counted separately. For JavaScript and TypeScript, Jarvis recognizes equivalent strict equality and inequality checks between one identifier and a simple string, boolean or null literal. Workplace groups first attempts by configured model tag. Old grades are unattributed. Regrading replaces the current task result, so this is neither a permanent history nor a controlled comparison. Jarvis excludes the current revision and derives the reminder from eligible audit results. Repeated audits of one revision cannot trigger it. Open Agents → Workplace → the builder to see first attempts, recoveries and results with reminders. These groups use different tasks and cannot prove improvement.
- **Paired edits** in Workplace compare the same exercise with and without reminders. When a tagged shadow builder uses a reminder and the audit still has its one follow-up, Jarvis spends it on a blind attempt without hints, even after a success. Only the original attempt counts toward the grade. Counts use one completed pair per model tag and eligible revision. Small samples and fixed order limit conclusions.
- **Commands:** `workplace`, `workplace propose`, `approve|decline|pause|resume|audit agent <id>`. The brain's Agents region shows the Workplace section.

**Brain mic pause** (Dec 16): the listening bar has a pause button. Paused time doesn't count toward the minute and never auto-sends. ▶ resumes, and the mic sends.

**Codex errors** (Dec 16): failures now show Codex's own error from its JSON events, for example a usage limit. Before, they only showed "Reading additional input from stdin…". With the real error, Jarvis recognises a limit and switches to Claude.

**File sweep** (Dec 16, `sweep.js`).
- **What it lists:**
  - work files on the FL PC and the PA PC: documents, decks, sheets, media, design files and archives;
  - git repos with work that isn't on GitHub;
  - Claude artifacts.
- **Organized** by project, using path words like lax, crease, retro, x3, trading, bridges and jarvis. Game installs are left out. Names that look personal, legal or financial are held back: they are listed by name only and never copied unless you say so.
- **Lists only.** Nothing is copied, moved or changed.
- **Where the lists come from:**
  - The FL PC list is made on that PC and saved in `~/hub/sweep/`.
  - The PA PC list comes from the worker's read-only `inventory` command, through “sweep pa” in HQ. The worker updates itself from GitHub main first.
- **Where to see it:** “Sweep” in HQ summarizes it, and the brain's Sweep view lists everything (where it is, repos to check, files to sort, each project, Claude, private-looking).
- **Next:** after you sort, Jarvis copies the work files into a tidy library on the Mac.

**Supabase** (`supabase-status.js`): “Supabase status” in HQ, and the Health section of Retro, show whether the rewind-arcade backend is running or paused (free projects pause after about a week without use). The check uses only the publishable key (`SUPABASE_RETRO_URL`, `SUPABASE_RETRO_KEY`); no Supabase account token is stored, so restoring is done in the Supabase dashboard. Jarvis posts in HQ when the state changes.

Try “What passed?”, “What failed?” and “What happened to T42?” in the console. Overview searches across the displayed HQ projects. A selected project narrows follow-ups to its visible tasks and timeline. Missing checks, stopped work and unverified merges appear separately from verified passes.

Type “Show my X3 dashboard” in HQ to start on a specific project. **What changed?** shows the latest 12 recorded HQ plan milestones over seven days, without interrupting a watch. The offline copy includes searchable timelines for all HQ projects and device read-aloud for visible results. Use text for X3 and Bridges.

For a hands-free request send a voice note in HQ saying “Show my mobile dashboard”, then tap **Open dashboard**. **Watch for 5 min** checks saved status every 15 seconds and updates the private card on changes. Each owner can watch one view. Tap **Stop watching**, refresh or select another project to end it. A restart clears watches.

In owner HQ, tap **Open dashboard** on the startup message or ask “Show my dashboard”. Only the launcher is public to the channel. Each tap checks owner access in the configured HQ channel. The private view covers owner plans recorded there and your HQ goals. It excludes activity from other channels, including founders and restricted X3 work. Each refresh reads saved state without starting agents, testing a deployment or changing approvals.

Pick a project to see up to four recent priorities (14 days), the latest recorded merge, goal state and seven-day check evidence when available. **Hear briefing** uses the Mac's `/usr/bin/say` and `/opt/homebrew/bin/ffmpeg` to return a private MP3 through Discord, with a text fallback. **Save copy** sends an offline HTML file for **all** HQ projects, starting on the selected view. Keep it private. See [phone usage](../docs/JARVIS_MOBILE.md).

See the [phone preview and design notes](../docs/JARVIS_MOBILE.md) for sample visuals and local voice controls. The preview is independent of the running bot.

On new editable goals the independent reviewer must explain how an added line advances the approved milestone. Jarvis verifies that the line exists in the patch. Pure deletions, unclear explanations and smaller test counts against the last comparable verified merge can require manual inspection. The reviewer still makes a judgment about the behavior.

Bridges founders and X3 owner builds parse changed JavaScript modules and Python before branch creation. Unsupported files are counted separately. Invalid syntax and malformed output share one local correction per build attempt. Runtime checks still require a project test run.

On a successful refresh, search, project cards and the playbook share one SQLite snapshot. Markdown exports remain available for reference and can be older. A refresh with cards disabled retires changed cards until regeneration. Owner look answers require acceptance of the exact answer. Withdrawing the latest acceptance retires the answer on refresh without reviving the previous version. Task history stays intact. Startup index contention gets idle retries after one, five and fifteen additional minutes. Updates cancel the wait.

In owner HQ ask “How is your brain doing?” for a read-only check of launchd services, health polling, search freshness, practice prerequisites, agent budget and scheduled jobs. A loaded nightly job normally sits idle between runs. A running process alone cannot prove a successful Discord delivery. An armed practice role still needs eligible examples and idle time. The update jobs show Ubuntu counts only when a fresh apt list and restart flag were available through the restricted reader and the other scans succeeded. The inventory stays partial until package names are available. Inspect pending updates separately. Search publication over 36 hours old is flagged for inspection.

Daily and weekly bot jobs use Eastern time. The single bot records the attempt under ~/hub/scheduled before dispatch. A restart in the same minute cannot repeat the job. Missed times are reported without replaying posts. Check the destination before acting on an unknown completion. A queued update still needs its updater result. No records exist for dates before this upgrade.

- Clearing the queue releases pending approvals, learning and restart requests. A queued retry keeps its previous worktree until the retry starts. Active work continues when the queue is cleared.
- `reset` immediately saves the cleared conversation for this channel. Late replies can still arrive in Discord. They cannot restore the cleared history. Tasks, training examples and the project index remain intact.
- Chat, routing and review check the configured model on the loopback server before sending context. If verification fails, check that the configured tag is installed locally.
- Search retries once if the published embedding model changes during a query. Empty project searches avoid model calls.
- An invalid plan practice start record pauses paid judging. Inspect ~/hub/bakeoff/practice-start before restoring a known valid timestamp. Damaged practice log rows are counted and skipped. Unexpected background stage failures pause that stage for 15 minutes in the current process.

### Command reliability

The Hub test suite checks command recognition and Discord dispatch on every PR and staged update. The morning briefing and `learning` also run 53 read-only routing checks. These exercise command parsers without calling agents or touching the machines.

When Jarvis learns an eligible correction, verify the suggested meaning using the ID in the reply. Exact repeats use phrase memory. Corrections remain test cases until replaced or forgotten. The local model practices up to four phrases a day when idle. `BAKEOFF_BACKGROUND=off` disables practice. Only hashes and outcomes enter practice history. Held-out routes stay in `bakeoff fast`, separate from practice. A challenger losing any previously passing held-out case gets no recommendation. Recheck older advice with a new fast bake-off.

The full model exam adds 96 synthetic cases across projects and separately scores verified owner corrections outside the holdout. No answers or examples are included in these requests. Private project content stays outside the common benchmark. A warning identifies losses against the current model. No model weights or roles change.

### Checking the result

With health checks enabled, a confirmed PA restart starts a read-only watch at dispatch. Jarvis checks every two minutes for a new Windows boot timestamp, desktop sign-in, SSH and agent availability. It posts to HQ when verified or reports missing evidence after 20 minutes. The watch survives bot updates. Older workers without a boot timestamp cannot prove a restart. Jarvis never repeats the restart automatically.

Owner chat checks explicit project names before starting model-routed work. A simple read-only lookup can use the named project and original question. Conflicting plans stop for clarification. Project answers expire after 15 minutes and must come from the same speaker and channel. A generic refusal prevents new work. Use the specific cancellation command for already queued work.

### Decision checks

Task details and weekly project reports show whether ranked suggestions and the original first four candidates overlap lines changed by a reviewed, merged repair. This measures location accuracy only. It cannot establish that a suggestion caused a fix. Missing evidence, opted-out tasks and changed merge revisions are excluded. Weekly totals count a revision once per period.

For Hub and Retro repairs Jarvis checks which current candidate files were touched by up to two distinct reviewed, merged repairs for the same goal, channel and failure. It prioritizes those paths and includes different files before repeating a location in the same file. History supplies clues only. No patches are copied and no model outputs are applied. Missing history leaves the ordinary repair flow available.

For owner Hub and Retro autopilot unit failures, the repair agent can receive up to four examples of changed comparison behavior or unverified condition locations from the failed commit. It must reproduce the defect and run the existing checks. After independent review and merge, an approved shadow builder can practice identifying which of multiple comparisons was restored. One unambiguous restoration is required. Only the grade is retained. Model choices cannot edit the branch or guide live work.

The owner brain’s Agents section shows the latest completed repair exam with usable cases. It compares first attempts only when the model tag, recorded weight digest, ordered prompts, originals and grading version match. Tags can point to different weights over time. The local history keeps up to 60 model results with counts and a fingerprint, without source text or model answers.

Use `exam lab` in owner HQ to compare the local brain with the configured repair specialist (or add a local model tag). Each solves 12 synthetic JavaScript integer rules with one retry per miss. The grader accepts equivalent solutions. It builds a tiny temporary project from trusted templates and parsed comparison operators and numbers, then checks all 321 integers from -32 through 288. The retry receives one counterexample for a valid but incorrect rule. Raw model code never runs. `exam status` reports progress. The report separates first passes, results after retry and incomplete answers. This narrow exercise grants no project access or review authority.

Use `exam fixed` in owner HQ for 15 stable JavaScript decisions. Add an installed local tag to have two models review each other. With `exam fixed coder` Jarvis looks for a single other installed coding tag by name and asks you to choose if several match. Both models must have distinct local digests. Follow with `exam status` during the run. The report records model digests and fixed suite version. No downloads, switches or promotions.

Locate scores the initial line choice. Repair scores the final line and operator. Reviewed counts exact repairs the reviewer accepted. Review-pair requires accepting the corrected example and rejecting the broken one in separate calls. A solo run uses the same model twice. These synthetic decisions complement the changing repository exam. Keep independent review for real changes.

### Optional local repair specialist

In owner HQ, send `use local repair muse-glimmer-1.5:30b`. Check the model and digest, then repeat with `confirm` in front within five minutes. Use `use local repair status` to check or `use local repair off` and confirm to disable the role. A confirmed choice in ~/hub/repair-role.json takes precedence over OLLAMA_REPAIR_MODEL, including after restart. Confirmation rechecks the digest. Replacing a tag later requires a fresh preview before the specialist can use the new revision. The role uses the existing loopback server. No download or model switch occurs on update.

Approved shadow builders use the specialist for eligible blind edit and repair-choice exercises. In eligible owner Hub and Retro Autopilot repairs with two to four verified comparison differences, one request can recommend a numbered comparison for investigation. Only that number reaches the paid builder. Timing out, an unavailable model, heat, or an invalid response leaves the usual repair path intact. The specialist cannot write files, run tools, approve or replace independent review. `local off` disables live hints. Project results compare the selected line with the first suggestion on the same reviewed, merged repairs. Overlap does not prove correctness or causation.

In owner HQ, `exam review <model>` compares one installed reviewer at 260 and 4096 tokens on up to ten identical clean and mutated patch pairs. Omit the tag for the main brain. Both request thinking off. Missing or truncated verdicts earn no credit. Compare the overall score with pairs completed at both limits. A higher score can come from finishing more answers. The report separates explicit clears on planted bugs, concerns elsewhere, missing locations and unavailable verdicts. A concern on an original patch may still be valid. Check gains, losses and elapsed time before changing a role. The comparison leaves normal settings and the baseline cache untouched.

Use `exam repairs` in owner HQ to try up to 15 planted bugs with the configured agent. Add an installed model tag to compare both on the same bugs. After a miss Jarvis checks the reply against the broken excerpt. It distinguishes wrong length, unchanged code, multiple edits and a missed single replacement. The model gets one retry with numbered source and returns one line in JSON. The hidden reference is used only for scoring. The after-retry time includes both attempts. Scores from the earlier retry format are kept separate. No agent is promoted.

The repository exam runs the original module tests and confirms they catch a planted edit in a disposable copy with a temporary home and limited environment. It grades model replies in memory against that tested original. A diff must target the named file with one matching hunk. Alternative fixes can miss, so compare these scores only with exams using the same grading method. This applies to the repo and repodiff suites only.

In owner HQ, run `exam research inkling-2-mini:26b-a5b-nvfp4` to compare an installed candidate with the configured agent, or `exam research` for the agent alone. Each model gets six pairs of simulated lookups, up to 24 local calls at 4096 tokens each. Lookup scores source selection. Cited requires the correct source and answer. Research requires both the supported answer and an honest unknown when evidence disappears. Check unsupported claims, incomplete replies and token limits before comparing scores. No project documents or web searches are involved. This test never assigns roles.

In owner HQ, use `exam judgment` for the configured agent or `exam judgment <tag>` to compare it with another installed model. The same cases run in the full exam. Each of 12 pairs changes a deciding fact, covering recovery, deployment, test evidence, access, project switches and approval boundaries. Both answers and evidence citations must match. The report highlights false approvals and unsupported success claims. Treat any such failure as a reason to investigate before increasing permissions. These synthetic decisions execute no actions and do not test the full live assistant.

Full exams also score review pairs. Credit requires identifying the planted change at its exact line and clearing the original patch. Incomplete pairs earn no credit. A merged patch may contain real issues and a mutation can be harmless, so inspect misses before drawing conclusions. Older review scores used a looser measure. Discord exams save separate reports under `~/hub/bakeoff`.

### Recovering stalled work

For a browser timeout, reproduce the individual spec and inspect the earliest failed assertion. A full run still needs its own passing evidence. The Retro helper gets up to 45 minutes per automated browser suite and 10 minutes for each unit or build step. Preserve explicit owner exclusions.

Use the Sweep view for existing project artifacts before asking an agent to read private chat history. The PA inventory refresh runs the worker updater first. Listing a file does not copy its contents. For agent development, check Workplace first. An approved shadow builder proposes an implementation and regression check against a past verified change. Only the judge sees the reference for that task. The exercise cannot edit files, run the proposed code or qualify a builder for promotion.

### Machine maintenance

Use `recovery check` after a restart and `software updates` for remaining offers. A new boot does
not prove installation. PA recovery checks the new boot, desktop, SSH startup, runner, tool
versions and Windows restart signal for up to 20 minutes. It never retries a restart.
PA also reports the 7-Zip executable version when available. After an unknown install result,
compare that reading with the approved version before considering a retry.

FL pushes health every 10 minutes and updates every six hours. Readings older than 12 hours
are excluded from recommendations. Check the scheduled JarvisHealthPush task if readings stop.
The PC BIOS version and date are inventory only. Verify firmware with the hardware maker.
The Mac check covers Apple updates and Ollama. The desk helper reads cached apt lists.
An incomplete or refused scan needs follow-up even if there are no urgent offers.

A confirmed PA install saves its exact target before dispatch. After two minutes, Jarvis
checks when idle. It reads the installed app version or the matching Windows Update ID,
revision and KB. Missing evidence gets up to three read-only checks, five minutes apart,
with a 90-minute deadline. Jarvis reports to HQ and blocks duplicate requests for the
same target during verification. It never retries an installation or triggers a reboot.

A scheduled update scan that finds PA busy leaves a 12-hour reminder to scan only PA
when idle. An unavailable worker is retried at most every 15 minutes in that window.
Manual scans are snapshots. Scheduled alerts count as delivered only after Discord accepts them.

### Nightly checks and fresh measurements

In owner HQ, `exam baseline` runs repository repairs with one retry plus up to 30 new paired reviews on the current agent. Use `exam status` for progress. Each fresh comparison shares one set of review patches. The saved baseline in `exam status` and the owner dashboard shows pairs correct, bugs located, faulty changes cleared, false alarms and incomplete pairs. A pair passes only when the model clears the original and locates the planted bug. Cached reviews do not enter the saved baseline. Repository cases drift as main changes. Use `exam fixed` for a stable comparison.

The Mac checks the installed commit at 04:15 Eastern in a temporary clone with a separate home and no inherited credentials. At 04:35 it asks 18 fixed questions against the server-hub knowledge index. Each needs the exact answer and a citation to commands or current settings. This new question set starts a separate series. A score below 16 or a failed run alerts HQ. Misses distinguish unverified answers, wrong citations and answer mismatches. One local socket failure can retry while idle. The answer must still pass on the first scored response. Command questions use the indexed command guide alongside semantic results and current model roles come from the running settings. Success stays quiet. Scores live in ~/hub/scheduled/selfcheck-score.json and quiz-score.json. The scheduler waits up to nine minutes for idle and cool conditions. Interrupted attempts are not replayed. Set HUB_SELF_TEST=off or HUB_KNOWLEDGE_CHECK=off to disable either.

### Shadow practice for a single test file

For example, use `create coding agent lifecycle for trading in control-center/test/paper-lifecycle.test.js`. Review and approve the proposed agent separately. Only an exact `.test.js` or `.spec.js` path under test/ or tests/ qualifies. Folder agents cannot access these exercises. Practice needs a verified merged Claude or Codex lesson with a small replacement in that file. The agent sees the old excerpt and attempts the correction in memory. A match measures reconstruction only. It never executes a generated test, changes the desk or grants broker access.

In the paired Jarvis dashboard, select Trading → Now → Open remote trading desk. Desk status, Paper report and Research status read through Jarvis from that panel. Research scheduling details require Trading Desk 0.4.168 or newer. Changes stay in HQ or the local desk. The paper desk opens in a separate tab. Keep Tailscale on and pair each device with the desk independently. The link reuses the Discord desk address and passes no Jarvis session or broker credentials.

### Security Station and desk approvals

In owner HQ, send `security station` to check your standing goals. The record made at confirmation binds the goal, project, owner, channel, expiry ceiling, review rules, browser setup and draft permissions. A change or missing record stops automatic work. Reissue and confirm any older goals you still want. Use `pause autopilot` to stop standing goals. This detects accidental changes within Autopilot. It cannot protect against a writer replacing both the approval and the state, or stop unrelated scheduled services.

Desk update, restart, stop and start share one pending confirmation. A newer preview supersedes the previous one. Use `cancel desk` before confirmation to discard it. Pause and resume still act immediately on simulated entries and clear pending desk confirmations. Verify status after a restart. The Brain offers read-only queries and a separate paired dashboard link.

The station also checks scheduled job names, PA maintenance operations, updater modes, remote desk actions and scheduled project reports. Read-only checks cannot request installs or desk controls through those adapters. Private project reports are withheld if the configured channel and its privacy cannot be verified. X3 owner reports have no HQ fallback. The staff destination must be in the same server as the configured X3 owner channel. Privacy here checks the default role, so review individual member and role access separately. The station keeps the last 50 blocked route labels and times locally. This covers the listed dispatch paths only.

An older tradingserver helper can reject the package inventory. With Desk 0.4.176 or later, Jarvis then checks the restart flag and Ubuntu's cached login summary over the existing status connection. Counts older than 24 hours stay unknown. A partial report cannot verify individual packages. Use `apt list --upgradable` on tradingserver to check its local list. No need to run the SSH setup again for these readings.

### Personal library and project navigation

**Brain Home** is the dashboard directory. Machines, Trading, Agents and Library are one tap away even when the phone panel is folded. The number on Machines counts hosts needing attention. Trading opens the project panel with the desk link and checks first. The remote desk still opens separately and may require pairing. Use **Home** to return from a dashboard or file browser.

Type or say “open machines”, “show me the trading desk” or “go home” inside the Brain. For X3 and Bridges use text, such as “open X3 dashboard”. These shortcuts navigate the current session without asking an agent to run a command. Use Explore for the file sweep when available.

Project colors stay fixed through activity changes. X3 is red, Bridges purple, Bridges test pink, Hub cyan, Trading green, Retro orange, Sixes yellow and Crease blue. Read the status beside each name for failures or active work. On a phone, tap **Projects & details** to see the whole list, including regions on the far side of the brain.

Open **Personal library** in Explore or select the Library region. Search by project, title, type or task ID. Within a project, **Browse files & links** opens its own catalog. Back returns from a local file to your search. Zooming out to the limit in a project or file view returns Home. The project panel previews up to four items so long lists leave room for active work and health.

The personal view combines published project files, recent build outputs, Drive links, recent merged pull requests and a local index summary. It lists up to 100 distinct eligible Markdown and text filenames per project, refreshed at most once per minute. Ask Jarvis about a document by project and title. The catalog groups titles by purpose. Type at least three characters, then choose **Search inside documents** to match up to eight words within the same indexed passage. This uses only the existing local index and displays up to 25 matching catalog titles per project. Private markers are filtered. Unindexed files, Drive contents and company indexes are outside this search. Save drafts before refreshing when the dashboard reports a new version. Reopen the catalog to refresh its listing.

Bridges and Bridges TEST stay in their own project views. Personal Drive ingestion skips their folders. General knowledge search excludes their project indexes. Explicit company searches remain available within the existing access rules. The owner dashboard can still access both workspaces. This is a filtered view on shared infrastructure. Keep company material out of personal folders and do not rely on filenames to classify private content.

With a compatible desk, **Research status** reports recent timestamp counts separately for simulated order books and minute bars. A recent source timestamp alone cannot establish live Nasdaq access or authorize a trade. Desk 0.4.171 adds seven observed trading dates of scheduled attempts and counts the checks where both timestamps were recent. Missed intervals over ten minutes are counted between observations on the same date.

Workplace compares an agent's last two groups of five current grades when available for the same model and task type. Coding windows exclude assisted edits and count distinct revisions. These are different tasks and only a description of practice. Approval thresholds and permissions stay unchanged.

### Local task review and feedback

In owner HQ, `reviewer T89` checks the saved Hub branch against its recorded
base. The reviewer can read changes to tasks, discord-bot, local-agent and
knowledge, plus the brain-runtime, brain-jobs, security-station, autopilot
and reviewer test files. Other files count as omissions. A partial review
cannot return clear. The 24,000-byte limit applies across selected diffs.

Check the commit in the reply against the work you tested. A corrected PR
can have a newer tip than the original local task. Rate only the matching
review using the run ID and choices in its reply. The next knowledge refresh
indexes owner feedback. A rating never promotes a model or approves a merge.

For Discord regression tests, require a new response for each alias.
Check scheduled-job fields for forbidden dates and states separately from
legitimate timestamps in block history. Check the entire reply for private
fixture data. Keep the test home disposable.
