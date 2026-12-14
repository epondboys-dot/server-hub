# Jarvis on a phone

Open [the single-file preview](jarvis-mobile.html) in a browser. It uses sample projects, a browser-reported local English voice when available and an optional 15-second microphone test. The waveform responds to microphone input. Speech animation is illustrative. No commands, uploads, transcripts, network requests or persistent audio storage. Some browsers restrict microphone or voice access for local files.

## What to borrow

The [December 4 video](https://www.youtube.com/watch?v=UJz7Ud94hL0) was reviewed through the creator's chapter list, automatic English captions and sampled storyboard images. The original stream was unavailable. These observations describe the demo. They do not benchmark the Mac.

- [1m 51s](https://youtu.be/UJz7Ud94hL0?t=111) shows a visual map of accessible material. On a small screen, start with decisions, work in progress, evidence and blockers. A map can follow if it helps trace dependencies.
- [2m 46s](https://youtu.be/UJz7Ud94hL0?t=166) separates model selection from the interface. Show the active model and route. Keep permanent switches behind owner confirmation and existing tests. A 9B demonstration alone cannot establish a better production model.
- [4m 35s](https://youtu.be/UJz7Ud94hL0?t=275) separates speech output from reasoning. Start with an installed device voice. Measure time to first audible response and interruption behavior before adding another runtime.
- [9m 30s](https://youtu.be/UJz7Ud94hL0?t=570) and [11m 30s](https://youtu.be/UJz7Ud94hL0?t=690) illustrate file retrieval and a calendar tool. Show the source and time of each result, then offer a short spoken summary. External integrations can require a network even with local inference.
- [13m 05s](https://youtu.be/UJz7Ud94hL0?t=785) shows a multi-step browser task. Show queued, checking, repairing, waiting for owner and verified states from actual task events. Never derive a successful operation from narration alone.

## Suggested rollout

1. Keep Discord as the primary command and notification surface. Build a read-only owner projection of HQ job status, pending decisions, reviewed revision, suite and age. Use the same evidence rules. Keep founder, staff, client and athlete content out. Reject unrecognized sessions, avoid raw task logs and disable caching.
2. Test on the Mac over loopback. On the iPhone, localhost refers to the phone. Remote access requires a separate owner decision. One candidate is [private Tailscale Serve](https://tailscale.com/kb/1312/serve) with owner-only access controls, separate app authentication and an HTTPS origin. Keep Ollama, agent tools, secrets and the local model APIs inaccessible. No public Funnel or port forwarding. No networking changes are included here.
3. Test iPhone Safari [microphone permissions](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) and [local speech voices](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService). Use push-to-talk, explicit stop and a transcript preview. Reuse MLX Whisper only after authenticated transport, size and duration limits, cancellation and retention tests. Existing Discord voice handling excludes Bridges and X3 content. Resolve project-specific voice policy before accepting either.
4. Start with spoken read-only requests. Route through shared authorization and task services. Keep approval in the originating authorized channel. Require duplicate-request protection, revocation, stale-view warnings and wrong-project tests before enabling writes. Never give browser code agent credentials or a direct Ollama endpoint.
