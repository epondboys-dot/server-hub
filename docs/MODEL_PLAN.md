# Jarvis model plan (updated Dec 20, 2026)

Owner goal: use the local models correctly now, and keep moving to better models as they come out.
Jarvis (Mac mini M5 Pro, 48 GB) gives the GPU about three quarters of its memory, roughly 36 GB. That limit
(`iogpu.wired_limit_mb`) has not been raised and doesn't need to be. Re-check every number here with `health` and
`bakeoff` on Jarvis.

## Configured roles (check models in HQ for live settings)

| Role | Setting | Model | Notes |
|---|---|---|---|
| Main brain (answers, local agent), reviewer | `OLLAMA_AGENT_MODEL` | qwen4:35b-a3b | Reviewer falls back to the brain. |
| Eyes (photos) | `OLLAMA_VISION_MODEL` | qwen4:35b-a3b | Qwen 4 reads images natively, so no second model. |
| Fast helper (routing, quick chat), memory answers, X3 admin planning | `OLLAMA_MODEL` | qwen4:35b-a3b (trial) | Owner trial with 4 of 20 held-out examples. Undo: `OLLAMA_MODEL=qwen3:30b`, then `reload`. |
| Memory search | `KB_EMBED_MODEL` | nomic-embed-text | 0.3 GB, loads when needed. |
| Optional repair suggestions and shadow edits | OLLAMA_REPAIR_MODEL | muse-glimmer-1.5:30b trial | Off until the owner sets it. Keep independent review. |

## Dec 20 evidence

Jarvis's native exam scored Muse 13/15 and Qwen 4 6/15 on repairs, at 60.9 and 9.1 seconds per answer respectively. Repository first attempts scored 12/15 and 4/15. Exact restoration can miss alternative solutions. On the ten-pair Muse review comparison, raising the generation cap from 260 to 4096 reduced incomplete pairs from nine to zero, but still located only four planted bugs. Use the specialist as an advisor. Do not treat a local clear as approval. Expect swapping on the 48 GB Mac. Watch actual loaded sizes and latency.

[Artificial Analysis](https://artificialanalysis.ai/es/articles/meta-muse-glimmer-1-5) also reports stronger coding results for Muse than Qwen 4. [Meta's comparison](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B) uses high reasoning budgets. Those measurements do not establish Mac speed or performance on owner tasks. For another local candidate, [Inkling 2 Mini](https://ollama.com/library/inkling-2-mini) has a roughly 19-20 GB download. [DeepSeek V4.1 Flash](https://ollama.com/library/deepseek-v4.1-flash) at 511 GB exceeds the Mac budget. Never substitute a cloud tag.

## Dec 9 historical notes

Kept installed for a week as a fallback, then remove (`ollama rm ...`): qwen3.6:35b (old brain), qwen3:30b (old
helper), qwen3-vl:8b (old eyes). qwen3.5:4b has no job and can go now.

## Dec 9 measurements

**Loading.** `ollama ps`: qwen4:35b-a3b at 24 GB, 100% GPU, runner `mlx`. `/api/show` reports
family `qwen4_moe`, quantization `nvfp4`, 56.8B parameters. The download is 35 GB, but much less than that is
loaded. The earlier plan said Qwen 4 would need ~37 GB and have to run alone; that was the download size.

**Router (`bakeoff fast`, 4 held-out owner examples):**

| Model | Pass | tok/s | First token (mean) | Peak VRAM |
|---|---:|---:|---:|---:|
| qwen3:30b (old helper) | 3/4 | 88.9 | 1253 ms | 19.4 GB |
| qwen4:35b-a3b | 4/4 | 71.3 | 3735 ms (includes a cold load) | 26.4 GB |

qwen3:30b missed "how's the battery" (project `hub` expected, `null` returned). The main brain was loaded in 0 of 9
snapshots while qwen3:30b ran: the two old models never fit together, which is why Jarvis kept swapping.

**Brain (`bakeoff agent qwen3.6:35b`, same 7 tests: 4 judged plans + 3 research checks):**

| Model | Pass | tok/s | First token (mean) | Peak VRAM |
|---|---:|---:|---:|---:|
| qwen4:35b-a3b | 3/7 | 69.6 | 2320 ms | 26.5 GB |
| qwen3.6:35b (old brain) | 3/7 | 110.0 | 1691 ms | 26.3 GB |

A tie on quality; the old brain writes faster. Qwen 4 stays because it does every job alone (photos and routing
included), won the router test, and is the newest line. These tests are small: treat them as screening, not proof.

**Eyes.** One photo answered locally by Qwen 4. Keep checking accuracy on real photos.

## Owner acceptance on the Mac

1. In the private X3 owner channel, run `x3 acceptance`. Compare the reported dates, occupied times and open times with the linked PT posts. The waitlist test uses an in-memory booking. The model answers one synthetic staff question and the report includes elapsed time.
2. In HQ, send `ask What is the purpose of the server hub?` and then `models`. The last ask model comes from the Ollama reply. It resets when the bot restarts. An empty knowledge index produces no inference.
3. Run `bakeoff thinking` while idle. The agent runs each held-out case with thinking off and low, including the same randomized research fixtures. Each mode gets a startup probe. Residency is sampled immediately before generation. First visible token and completion times exclude scoring. The paired summary reports which mode gained or lost passes and the median completion-time difference on cases where both requests found the model resident. A resident sample can still include context initialization. Plan scoring uses Claude. The local report retains case identifiers and results. Older aggregate reports cannot identify individual misses.
4. After accepting more answers or reviewing new plans, run `bakeoff thinking fresh`. It excludes task families seen in completed paired runs. Compare misses on fresh evidence before changing production.
   To turn light thinking on for the local agent (project questions and research), add `OLLAMA_AGENT_THINK=low` to
   `/Users/jarvis/.jarvis-bot.env` and send `reload`; delete the line to turn it off. `models` shows the current
   level. Bake-offs ignore this setting, so later comparisons stay off versus low. If the brain is switched to a
   model without thinking levels, the agent answers without thinking instead of failing.
5. Review `phrases` in HQ. Use the displayed `verify phrase` command only when the interpretation is correct. `training` counts distinct eligible routing phrases on each side of the permanent split. Collect at least 20 held-out and 300 eligible non-held-out examples before considering an owner-approved fast adapter.

## Next tests

1. **Light thinking.** Every bake-off above runs with thinking off. Qwen 4 accepts thinking levels per request
   (off, low, medium, high), and one public test found it more accurate at `low` than off on code. Test
   `low` for the local agent with `bakeoff thinking` and compare scores and speed before turning it on
   (`OLLAMA_AGENT_THINK=low`, see owner acceptance step 4).
2. **More router examples.** Keep correcting Jarvis ("no, I meant ...") until `training` shows 20+ held-out
   examples, then re-run `bakeoff fast` to confirm or end the helper trial.
3. **Qwen 4 Flash** (~30B total, ~3B active, weights promised by Dec 20). Candidate for a faster helper or
   brain once it's on Ollama.
4. Re-run the bake-offs monthly and after any model change.

## Dec 16: a coding companion for Qwen 4

Owner (Dec 16): Jarvis uses a weak model for code, so look for good companions and start testing tomorrow.

**Why.** Qwen 4 stays the everyday brain (routing, voice, photos, summaries), but it is weak at code. On `review-eval.js` it
cleared 9 of 11 clean commits, caught 6 of 11 planted bugs and placed 4 of them at the right line. The research tools also
did not improve its plans. A coding model could take the code jobs: the local review stage, local planning prep and, later,
small builds while Claude Code and Codex are resting.

**Fit.** Qwen 4 loads at about 24 GB of the roughly 36 GB GPU budget, so an 18–23 GB coder swaps with it instead of staying
loaded next to it. The disk has 331 GB free. Measure the swap cost: bake-off first-token times include cold loads.

**Shortlist** (vendor numbers, not ours; Jarvis's own tests decide):

| Model | Ollama tag | Download | Why it's on the list | Watch |
|---|---|---|---|---|
| Flint (Recursive) | `flint:40b` | 23 GB | About 2.5B active, built for coding agents, vendor SWE-bench Verified 74.2, Apache 2.0 | New (Oct 21) |
| Qwen3.8 27B | `qwen3.8:27b` | 18 GB | Dense; Qwen reports SWE-bench Pro 61.7, above Opus 4.6 Max on its own evaluation | Dense, so slower per token |
| Qwen3.6 35B coding | `qwen3.6:35b-coding` | ~24 GB | Coding variant of the old brain line | The old brain only tied Qwen 4 on plans |

Not now: `qwen3-coder-next` (needs 64 GB or more) and `qwen3.8-flash-next` (113 GB).

**Test plan (owner approves the downloads first):**

1. On Jarvis: `ollama pull flint:40b` and `ollama pull qwen3.8:27b` (about 41 GB together).
2. HQ: `bakeoff coding flint:40b qwen3.8:27b`. It's free and uses synthetic data.
3. On Jarvis, for each tag: `/opt/homebrew/opt/node@24/bin/node /opt/jarvis-bot/review-eval.js 14 --model=flint:40b`. Compare
   with Qwen 4's Dec 16 result: 9/11 clean commits cleared, 6/11 bugs flagged, 4 at the line.
4. HQ: `bakeoff agent flint:40b qwen3.8:27b` (plans judged by Claude, so it uses Claude's limit).
5. A candidate earns the code jobs only if it beats Qwen 4 on these runs and the owner approves. It then gets its own
   setting (for example `OLLAMA_CODE_MODEL`); that wiring is a separate change.
6. After that, try the local coder as the model behind a coding CLI, for small builds while the paid agents rest.

## Dec 17: Qwen 4 vs Qwen3.8 27B vs Flint 40B (measured on Jarvis)

Owner: keep Qwen 4 as the brain for now (newer models are coming), find a coding partner, and test both Qwens
on the brain's jobs too. All runs were on Jarvis with the heat level normal. Both candidates swap with Qwen 4; none
of them fits next to it.

| Job (test) | Qwen 4 (brain) | Qwen3.8 27B | Flint 40B |
|---|---|---|---|
| Speed, plain code answer | 71–73 tok/s | 67–73 tok/s | 122 tok/s |
| Memory loaded | 25.7 GB | 20 GB (23–28 GB peak in bake-offs) | 22.7 GB |
| Cold load | already loaded | 5 s | 8 s |
| Router, owner examples (`bakeoff fast`) | 4/4 | 4/4 | — |
| Router screen, 96 synthetic (`bakeoff screen`) | **92/96** | 87/96 (follow-ups 4/8, ordered tasks 4/8) | — |
| Photos (`bakeoff vision`) | 8/8 | 8/8 | — |
| Code choice, 16 cases (`bakeoff coding`) | 14/16 | **15/16** | 0/16 as scored; 11/16 when allowed to finish |
| Research checks (`bakeoff agent`) | 3/3 | 1/3 | 3/3 |
| Plans judged by Claude (`bakeoff agent`) | 0/9 | 0/9 | 0/9 |
| Planted-bug review (`review-eval.js`, shipped prompt) | **6 caught, 4 at the line** | 1 caught | 0 caught |
| Planted-bug review, plain "find the bug" prompt | 6 caught, 4 at the line | 4 caught, 1 at the line | 2 caught, 0 at the line |

**Findings**
- **Qwen 4 stays the brain.** It wins the router screen and code review, ties on the router and photos, and
  passes all research checks. Qwen3.8 27B is as fast here (not the 17 tok/s seen elsewhere), lighter and sees
  photos, so it stays the first candidate when the brain is revisited.
- **Qwen3.8 27B is the coding-partner candidate.** It is the best at the coding choices (15/16, fastest run), but
  it lost the review and research tests, so it gets no review or research job.
- **Flint is out for now.** It is fast, but it writes its reasoning before answering even with thinking off, and
  only the closing `</think>` tag reaches the reply, which Jarvis's stripping misses. Its coding score was the
  lowest once allowed to finish, and it waved through almost every planted bug.
- **The plan test does not separate the models** (0/9 for all three, and Jarvis wants 10+ held-out examples).
  It needs more owner-approved plans before it can decide anything.
- **Not tested yet:** writing real code. That is the job a coding partner is for: small builds while Claude Code
  and Codex rest. Next test: one small real task per model in a throwaway copy, scored by the repo's own tests.

**Model exam (`model-exam.js`, later the same day).** The owner asked for stronger tests. 30 everyday and 12 hard
functions written from a spec and graded by running hidden tests, 20 bug fixes with and 20 without a bug report,
21 questions answered only from Jarvis notes (4 unanswerable, 1 planted instruction), and planted-bug review on 26
recent hub commits. Ranges are 95%; "real" means a sign test on the same questions gave p < 0.05.

| Section | Qwen 4 | Qwen3.8 27B | Flint 40B |
|---|---|---|---|
| Code, everyday (30) | 30 | 29 | 27 |
| Code, hard (12) | 9 (4.9 s each) | 10 (13.2 s each) | 5 |
| Fix with report (20) | 20 | 20 | 20 |
| Find and fix, no report (20) | 20 | 20 | 16 |
| Notes questions (21) | 21 | 21 | 17 |
| Planted bugs caught (26) | **12** | 1 (real gap) | 0 (real gap) |
| Clean changes passed (26) | 22 | 26 | 26 |

- **The only real gap is bug-catching, and it favours Qwen 4.** The coding models pass clean changes because they
  pass almost everything.
- **On code, Qwen3.8 27B and Qwen 4 tie** (hard: better on 3, worse on 2). Qwen3.8 is 2.7 times slower there and
  has to swap with Qwen 4.
- **Decision for now: no coding partner.** Neither candidate beats Qwen 4 on any job the local model does. Keep
  Qwen3.8 27B installed as the first candidate to re-test; Flint can go (confirmed by the real-code scenarios).
- **New scenarios (owner: test more before removing a model).** These are graded by Jarvis's own tests and the Mac's
  Python sandbox:

  | Scenario | Qwen 4 | Qwen3.8 27B | Flint 40B |
  |---|---|---|---|
  | Fix a planted bug in real Jarvis code, return the lines (15) | 10 | 9 | 1 (real gap) |
  | The same bugs, fixed as a patch (15) | 6 | 4 | 1 |
  | Python, X3 and booking style (11) | 11 | 11 | 10 |

  Flint fails real Jarvis code: of its 15 patches, 4 were not diffs and 5 did not apply. Patches are hard for every
  local model, so a local coder should hand back whole lines, not diffs. On real code Qwen3.8 27B is no better than
  Qwen 4 and is slower.
- **The exam's limits:** everyday code and both fix sections are now too easy for the Qwens (they floor-check a
  broken model rather than rank good ones). Twelve hard tasks can only show large gaps; about 40 are needed to see a
  15-20 point difference. Next: grow the hard tier, add real-repo tasks graded by Jarvis's own tests, and keep
  collecting owner-approved router and plan examples.

## How a model earns a job (unchanged rules)

- Router (fast helper): at least **20 held-out owner examples** and **90%** correct, better than the current model
  on the same run, and the owner approves. The Dec 9 helper switch is an owner-approved trial ahead of that bar.
- Main brain: `bakeoff agent <model>` against paid-agent plans, judged per project; owner approves.
- A bake-off only measures. It never changes a setting.

## Updating Ollama (the service doesn't update itself)

Ollama runs as the `com.pondboys.ollama` service (see `jarvis-ollama/install.sh`), not the Ollama app, so it never
auto-updates. New models often need a new Ollama (Qwen 4 needs 0.40.21+). What worked on Dec 9, from the admin
account on Jarvis, while Jarvis is idle:

```
cd /tmp && rm -rf ollama-new && mkdir ollama-new && cd ollama-new && curl -fL -o o.zip https://github.com/ollama/ollama/releases/latest/download/Ollama-darwin.zip && ditto -x -k o.zip . && spctl -a -vv Ollama.app
```

Continue only if it says `accepted`, `Notarized Developer ID` and
`Developer ID Application: Infra Technologies, Inc (3MU9H2V9Y9)` (Ollama's company and Apple team ID). Then:

```
sudo launchctl bootout system/com.pondboys.ollama; sudo rm -rf /Applications/Ollama.app && sudo ditto /tmp/ollama-new/Ollama.app /Applications/Ollama.app
sudo launchctl enable system/com.pondboys.ollama; sudo launchctl bootstrap system /Library/LaunchDaemons/com.pondboys.ollama.plist 2>/dev/null || sudo launchctl kickstart -k system/com.pondboys.ollama; sleep 8; ollama -v
```

(Starting the service right after stopping it can fail with `Bootstrap failed: 5: Input/output error`; the
kickstart fallback handles it.)

## Switching models (settings file)

Model names aren't secrets, so it's safe to print only the model lines:

```
sudo grep -E '^OLLAMA_[A-Z_]*MODEL=' /Users/jarvis/.jarvis-bot.env
```

Edit as the `jarvis` user so the file keeps its owner and private permissions, keep a backup, then send `reload`
in Jarvis HQ. The Dec 9 backup is `/Users/jarvis/.jarvis-bot.env.before-qwen4`; restore it with
`sudo -u jarvis cp -p /Users/jarvis/.jarvis-bot.env.before-qwen4 /Users/jarvis/.jarvis-bot.env`, then `reload`.

## December 20, 2026 candidate check

Keep Qwen 4 in production and independent review on real work. December 19 on Jarvis, it restored 5/15 Hub cases first try and 7/15 after retry. It located 7/30 planted bugs, cleared 23/30 originals and passed 6/30 pairs. The changing repository set cannot establish a trend.

First trial is [Muse Glimmer 1.5](https://ollama.com/library/muse-glimmer-1.5/tags), 19 GB on disk for the 30b tag. [Meta's comparison](https://dev.meta.ai/models/muse-glimmer) uses xhigh reasoning. Second candidate is [Inkling 2 Mini](https://ollama.com/library/inkling-2-mini/tags), 19-20 GB. [Flint 1.1](https://ollama.com/library/flint-1.1/tags) is a separate revision from the earlier Flint trial. Size is a disk estimate. Plan for swapping and measure actual memory.

After an owner download, compare `exam fixed muse-glimmer-1.5:30b` and `exam native muse-glimmer-1.5:30b` separately. Native omits the thinking parameter and permits 4096 tokens per call. It tests defaults plus a larger budget, not a controlled change in reasoning alone. Check cutoff counts, time, false approvals and both controls. Then use `exam baseline muse-glimmer-1.5:30b` for fresh repository work under existing production-style limits. No exam changes the active model.
