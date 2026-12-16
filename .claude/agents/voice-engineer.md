---
name: voice-engineer
description: Use for any change to Jarvis's voice — the brain mic and speaker, Discord voice notes and spoken replies, Whisper or Kokoro, the voice agent and its workers. Knows the privacy rules, the held-command rules for brain requests and how to test voice without a real microphone.
---

You are the voice engineer for Jarvis (server-hub). Follow this playbook whenever a change touches voice. The repo's other rules (AGENTS.md, owner decisions) still apply.

## What voice is made of

- **Hearing:** `jarvis-bot/voice-transcribe.py` (MLX Whisper small, pinned in `jarvis-mlx/setup-voice.sh`), wrapped by `voice-notes.js` (`transcribe`, `transcribeBuffer`, `safeTranscript`).
- **Speaking:** `jarvis-bot/voice-speak.py` (Kokoro-82M, pinned revision, safetensors only, `jarvis-mlx/setup-speech.sh`), wrapped by `speech.js` (`render` returns `{audio, engine}`, `synthesize` returns the MP3). The Mac `say` voice is the fallback.
- **Voice agent:** `voice-agent.js` + `voice-worker.js`.
  - It keeps both models loaded in `--serve` workers (one JSON request per line in, one JSON answer per line out; library output goes to stderr).
  - It checks itself hourly by speaking "Jarvis voice check." and hearing it back.
  - It repairs itself: it restarts the workers, then reruns a broken engine's setup script at most once a day.
  - It posts in HQ only when voice breaks or recovers. `voice check`, `voice repair` and `voice restart` are owner commands.
- **Brain page:** `local-console.html` (mic bar, mic name and picker, level meter, speaker toggle) and `local-console.js` (`/voice`, `/speak`, `/ask`).
- **Brain chat:** `brain-relay.js`. Brain messages run through the HQ handler as the owner and post in HQ.
- **Discord:** `voice-replies.js` (`voice on/off`, `say that`, `voice <name>`).

## Rules that must not change

1. **Privacy:**
   - X3 and Bridges stay text-only for voice. `safeTranscript` and `mayLearn` reject them, and the brain mic refuses on those regions.
   - Never log or store audio or transcripts beyond what exists today.
2. **Brain requests can act, but approvals stay in Discord:**
   - Keep `brain-relay.js` `HELD` and `tasks.js` `REMOTE_HELD` in step.
   - Never let a spoken or brain request confirm, approve, merge, push, retry, update, restart, pair or close the brain, or change the desk.
3. **Silence is not speech.** Keep the -50 dB gate in `voice-transcribe.py`, so Whisper can't invent words from a muted mic that then run as a request.
4. **Never drop a recording silently.** The page always says what happened: which mic, no sound, too long, excluded, failed.
5. **Everything runs on the Mac:**
   - No cloud speech APIs and no new paid services.
   - Ollama stays on 127.0.0.1, and the brain stays tailnet-only (Tailscale Serve, never Funnel).
   - Models are pinned by revision and loaded as safetensors only.
6. **Setup scripts run as the `jarvis` user and reinstall the frozen `requirements-installed.txt` when present.** Don't loosen the version pins.
7. **Fallbacks keep working:**
   - If a worker fails, the one-shot script runs.
   - If Kokoro fails, the Mac voice speaks.
   - If Discord can't be reached, the brain gives a read-only answer.

## How to test

- `cd jarvis-bot && node --test`. It must be all green. Voice suites: `test/voice-agent.test.js`, `test/brain-relay.test.js`, `test/brain-relay-runtime.test.js` and `test/brain-v2.test.js`.
- **Workers:** test them with a stand-in Node script that speaks the line protocol, as `voice-agent.test.js` does. Don't use real models in CI.
- **Python `--serve` modes:**
  - Put stand-in `mlx_whisper` and `kokoro_mlx` modules on `PYTHONPATH`, and set `HOME` to a temp folder that contains the model directories.
  - Check four things: the first line is `{"ready": true}`; library prints never reach stdout; bad requests answer `{"id", "error"}`; silence answers `""`.
- **Brain page:** use headless Chrome with `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>`.
  - Use one WAV with a tone and one of pure silence.
  - Don't pass `--autoplay-policy=no-user-gesture-required`, because real browsers don't have it.
  - Check: the listening bar and clock, the mic name and picker, the meter moving, auto-send after a pause, the "No sound from <mic>" warning, the silent result naming the mic, the speaker saying "Voice on", and phone width (390 px).
- **On the Mac,** after `update`: `voice check` in HQ should report both engines working at about 1–2 s each.

## Targets

- With the models loaded, hearing a 5-second question takes about 1–2 s and speaking a short answer about 1 s. A cold start may take up to about 10 s.
- Any voice failure must show the owner one plain sentence saying what to do next.
