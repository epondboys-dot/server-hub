# Jarvis model plan (Dec 9, 2026)

Owner goal: use the local models correctly now, and keep moving to better models as they come out.
Jarvis (Mac mini M5 Pro, 48 GB) can give the GPU roughly three quarters of its memory, about 36 GB, unless the
limit is raised. Every number below should be re-checked with `recovery check`, `health` and `bakeoff` on Jarvis.

## Today's roles (from `recovery check`, Dec 9)

| Role | Model | Size loaded | Notes |
|---|---|---|---|
| Main brain (answers, local agent), reviewer | qwen3.6:35b (35B MoE, ~3B active) | ~23 GB | Still the usual pick for 32-48 GB Macs. Keep. |
| Fast helper (routing, quick chat) | qwen3:30b | ~19 GB | Router practice 3/4 (Dec 9 bake-off). |
| Eyes (photos) | qwen3-vl:8b | ~6 GB | Loads when needed. |
| Memory search | nomic-embed-text | 0.3 GB | Loads when needed. |
| No job | qwen3.5:4b | 4 GB | Lost the Dec 9 bake-off 1/4 vs 3/4, slower. **Remove.** |

## The real problem: the two big models don't fit together

Main brain (~23 GB) + fast helper (~19 GB) = ~42 GB, more than the ~36 GB the GPU gets. The Dec 9 bake-off showed the
main brain resident in 0 of 8 snapshots while the helper ran: Jarvis swaps them. Each swap costs load time on the
first reply after switching between quick chat and real work.

Two ways to fix it (test both, pick by numbers):

1. **Smaller fast helper that fits next to the main brain.** A dense 8B or 14B model (~5-9 GB) plus the main brain
   (~23 GB) stays under ~36 GB, so both stay loaded. Candidates: `qwen3:8b`, `qwen3:14b` (both good at structured
   JSON / tool calls; the router uses a JSON schema).
2. **No separate helper: the main brain also routes.** qwen3.6:35b is a mixture-of-experts model (only ~3B active), so
   it is fast. One model resident, no swaps. Test with `bakeoff fast qwen3.6:35b`.

Do not raise the GPU memory limit (`iogpu.wired_limit_mb`) to squeeze both big models in without a test: macOS,
backups, Discord and the agents need the rest.

## How a model earns a job (unchanged rules)

- Router (fast helper): at least **20 held-out owner examples** and **90%** correct, better than the current model on
  the same run, and the owner approves. Today there are 4 of 20. Every "no, I meant ..." correction adds one.
- Main brain: `bakeoff agent <model>` against paid-agent plans, judged per project; owner approves.
- A bake-off only measures. It never changes `OLLAMA_MODEL` / `OLLAMA_FAST_MODEL`.

## Next models to watch

- **Qwen4-35B-A3B** (open weights since Dec 3, 2026, Apache 2.0, natively multimodal, 1M context). Ollama's 4-bit build
  is ~37 GB, so on Jarvis it would have to run alone (no helper, no vision model loaded) and is a trial, not a drop-in.
  If it beats qwen3.6:35b in `bakeoff agent` it could replace both the main brain and the eyes. Wait for a smaller
  quantization or test it only when Jarvis is idle.
- **Qwen 4 Flash** (~30B total, ~3B active): weights promised by Dec 20, 2026. Candidate for the fast helper or main
  brain once it's on Ollama.
- Re-run the router bake-off monthly and after any model change (already the rule in jarvis-bot/README.md).

## Owner steps, in order

1. `ollama rm qwen3.5:4b` on Jarvis (frees 4 GB).
2. Keep correcting Jarvis when he misreads you until `training` shows 20+ held-out examples.
3. When idle: `ollama pull qwen3:8b`, `ollama pull qwen3:14b`, then `bakeoff fast qwen3:8b`, `bakeoff fast qwen3:14b`,
   `bakeoff fast qwen3.6:35b`. Compare against qwen3:30b on the same run; look at pass rate, first-token time and
   whether the main brain stays resident.
4. Switch `OLLAMA_FAST_MODEL` only when a candidate wins on 20+ examples; remove the losers.
5. Qwen 4: trial `qwen4:35b-a3b` with `bakeoff agent` on an idle evening; decide after the scores.
