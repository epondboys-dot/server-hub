# Jarvis on a phone

## Neural map and project artifacts

Select a region to zoom in, then tap its file or worker shortcut. Pinch or use + and −, drag to pan, and tap Overview to reset. The project tabs are keyboard accessible. The active region filters files, workers, unresolved checks, saved helpers, recommendations and history. Ask “X3 tutorials” or “Hub workers” in the question box. Bridges links to its separate TEST region and the configured Base44 editor preview when BRIDGES_TEST_APP_ID is valid. Opening Base44 requires your own login. The dashboard cannot edit or deploy it.

Pulses represent tracked processes sampled every 15 seconds. Reduced motion disables them. Brief work can fall between samples. The standalone reader has no live worker feed. Failed and unverified refer to visible unmerged task evidence. Neither monitors production uptime. Newly drafted local agents show as building during the HQ draft call. Automatic helpers are assembled synchronously and appear as built.

To publish a file, put a reviewed, non-sensitive copy in `/Users/jarvis/hub/brain-library/<project>/` on the Mac, readable by jarvis. Use x3, hub, retro, trading, bridges, bridges-test, sixes or crease. For example, with a reviewed file in your Mac account, run

```sh
sudo install -d -o jarvis -g staff -m 700 /Users/jarvis/hub/brain-library /Users/jarvis/hub/brain-library/x3
sudo install -o jarvis -g staff -m 600 "$HOME/Tutorial.mp4" /Users/jarvis/hub/brain-library/x3/Tutorial.mp4
```

Only publish files intended for all paired HQ tabs. No client, athlete, staff, credential or other sensitive material. Contents are not automatically redacted. Use simple names with letters, numbers, spaces, underscores or dashes. The first 100 directory entries are considered, excluding links and subdirectories. MP4 and WebM up to 128 MiB load in full before playback. PNG, JPG, WebP, TXT, Markdown and downloadable PDF files are limited to 8 MiB. Remove a file from this folder to unpublish it. Already loaded or downloaded copies can remain on devices. Lock clears the viewer. No automatic import from chats or project folders.

## Private brain on your devices

After updating, connect your devices and the Mac mini to your private Tailscale network. Your Tailscale access policy must let your devices reach TCP 8443 on Jarvis and nothing else should: `jarvis-ollama/tailscale-policy.hujson` has the grant (owner devices to `tag:hub` on `tcp:8443`). If the page times out on your phone while SSH to Jarvis works, that grant is missing. Use signed-in user devices so [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) can supply an identity. When the bot is idle run once on the Mac mini

```sh
sudo bash /opt/jarvis-bot/setup-brain.sh
```

This configures persistent private HTTPS on port 8443 to forward to 127.0.0.1:47831, writes BRAIN_HOST and restarts the bot. Follow Tailscale's HTTPS prompt if required. Never enable Funnel. Keep the Mac limited to trusted users and reserve this loopback port for Jarvis. The proxy persists when the dashboard is closed. Treat a setup failure after Serve starts as a partial install.

The brain is a full-screen 3D view: drag to turn it, pinch or scroll to zoom, tap a region (a project, **Library** at the back, **Agents** in the cerebellum) to fly in, and tap a glowing node for a task, worker, file or memory. Double-tap or **‹** zooms back out. Ask Jarvis in the bar at the bottom; the camera dives into the core while it thinks, and the regions it mentions light up. Tap the mic to ask out loud: a red bar shows a live level meter and a clock, the core fires as you speak, and it sends when you pause for about two seconds, tap the mic again, or reach one minute. "You said" shows the words Jarvis heard. If nothing usable came through it says why (no sound, no words, too long, or X3/Bridges, which stay text-only). The speaker button reads answers aloud.

1. From any configured owner account in HQ, type or say **Open my brain**. Open the returned link in Safari or a desktop browser. Keep that tab open. Leave **Remember this device** ticked to skip pairing on this device for a week, then use Share › **Add to Home Screen** to open Jarvis like an app (pair once more inside the Home Screen app; it keeps its own storage).
2. Tap **Get pairing code**. Copy the displayed command to the same HQ from the same owner account within two minutes. Only approve codes you see on your own screen. Return to that tab. Repeat for each device.
3. Tap a project for HQ milestones, outstanding decisions and tests. The agent panel compares two 14-day periods. Ask **How are my agents improving?** in HQ for details. The browser has no command or approval route. Text and voice status questions work as described below.
4. **Lock** clears this tab and forgets this device. **Close brain** in HQ disconnects all devices and forgets every remembered one. Each session lasts at most 30 minutes; a remembered device quietly starts a new one. Without remembered devices the bot closes the listener one hour after opening or on restart, so ask again to reopen it; with one, it stays up until the last device expires and reopens after restarts. A disconnected or sleeping screen can retain previously displayed information until refreshed.

To remove access, send **Close brain**, run `sudo tailscale serve --https=8443 off` on the Mac, remove BRAIN_HOST from the bot settings and restart the idle bot. Use the Tailscale app binary in /Applications/Tailscale.app/Contents/MacOS if the CLI isn't on PATH.

## Optional Mac console

For a live view on the Mac mini, run the following in an interactive Terminal on that Mac after installing the update.

```sh
sudo -H -u jarvis /opt/homebrew/opt/node@24/bin/node /opt/jarvis-bot/local-console.js
```

1. Open the printed 127.0.0.1 address in a browser **on that Mac**. Paste the private session code into the page. Keep it out of screenshots, chat and logs. The code works until the process closes.
2. Choose a project or ask “What needs my attention?”, “What changed for Hub?” or “Checks for Retro”. Try “What failed?”, “What passed?” or “What happened to T42?” in Overview for all projects. Follow-ups stay on the selected project. Answers cover visible HQ task cards and recent milestones. Older work may require Discord details. The page never forwards commands to an agent.
3. **Record question** takes up to 15 seconds of audio. Stop, review the local Whisper transcript and tap **Ask**. Use text for X3 and Bridges. **Read aloud** uses a local English browser voice if available. Voice requires the existing voice tools and browser microphone permission. Neither is needed for typing.
4. **Lock** clears the view and the in-memory browser code. End the session with Ctrl+C in Terminal to invalidate the code. The foreground process stops after 30 minutes. No service starts at install or boot.

This page refreshes saved HQ records every 15 seconds while visible. The time shown is the read time, not a heartbeat from Discord or the agents. The first configured owner and explicit JARVIS_CHANNEL_ID determine scope. An account change requires a new session. The page has no approval, deployment or training endpoint. If the Mac is headless, use Discord on your phone. The local address cannot be opened directly on the phone. No port forwarding or public endpoint is needed.

## Using HQ from Discord

Tap **Review** for the first outstanding decision per project, or up to four from a selected project. The private response reads current HQ records without interrupting a watch. Check the evidence and use the suggested details request in HQ for the full task. Review never starts, approves or publishes work. A missing planned check and a patch-only check do not establish that behavior was tested.

Type “Show my X3 dashboard” or “Open dashboard for Retro” in HQ to start on one project. Tap **What changed?** for a separate private timeline without stopping a watch. The overview combines all HQ projects. Project views narrow the list to one. Each shows at most 12 dated milestones in the last seven days, newest first. These are timestamps from current plan records, so retries can replace earlier times and deleted or dismissed plans are absent. A recorded merge alone cannot confirm deployment.

In the offline HTML copy you can filter each timeline by task number, project or event. **Read updates** speaks only visible events using a local English voice if available. The filter runs on the device. **Save copy** includes the timelines for every HQ project even when you start on one project. Keep the file private.

In HQ you can also send a voice note saying “Jarvis, show my mobile dashboard”. A matching local transcript offers the same button without storing a training example. Other voice requests still need transcript review. Project voice restrictions still apply.

Tap **Watch for 5 min** on the overview or a project to check saved records every 15 seconds. Changes edit the same private message. The timestamp marks the latest displayed snapshot. Closing Discord may leave the watch running until its deadline. **Stop watching**, **Refresh** or switching projects ends it early. Only one watch runs per owner. After a bot restart or failed edit, refresh manually. The offline copy never follows a watch.

Tap **Open dashboard** on the HQ startup message or ask “Show my dashboard”. Choose a project and tap **Refresh** to read the latest saved state. The dashboard counts projects needing attention, including paused goals with no open branch. A merge alone does not establish deployment. Only HQ owners can open the view. It contains HQ plan status and personal goal states, with no prompts, raw logs or records from other channels.

**Hear briefing** returns a short text summary and, when local speech tools work, an MP3. **Save copy** returns an HTML snapshot of every HQ project. Both travel through Discord as private replies. Treat downloaded files as private. The copy has no live connection. In a browser it flags snapshots older than 15 minutes. Without scripts it shows a dated summary. For up-to-date results use Discord.

## Testing with sample data

Open [the single-file preview](jarvis-mobile.html) in a browser. It uses sample projects, a browser-reported local English voice when available and an optional 15-second microphone test. The waveform responds to microphone input. Speech animation is illustrative. No commands, uploads, transcripts, network requests or persistent audio storage. Some browsers restrict microphone or voice access for local files.

## What to borrow

The [December 4 video](https://www.youtube.com/watch?v=UJz7Ud94hL0) was reviewed through the creator's chapter list, automatic English captions and sampled storyboard images. The original stream was unavailable. These observations describe the demo. They do not benchmark the Mac.

- [1m 51s](https://youtu.be/UJz7Ud94hL0?t=111) shows a visual map of accessible material. On a small screen, start with decisions, work in progress, evidence and blockers. A map can follow if it helps trace dependencies.
- [2m 46s](https://youtu.be/UJz7Ud94hL0?t=166) separates model selection from the interface. Show the active model and route. Keep permanent switches behind owner confirmation and existing tests. A 9B demonstration alone cannot establish a better production model.
- [4m 35s](https://youtu.be/UJz7Ud94hL0?t=275) separates speech output from reasoning. Start with an installed device voice. Measure time to first audible response and interruption behavior before adding another runtime.
- [9m 30s](https://youtu.be/UJz7Ud94hL0?t=570) and [11m 30s](https://youtu.be/UJz7Ud94hL0?t=690) illustrate file retrieval and a calendar tool. Show the source and time of each result, then offer a short spoken summary. External integrations can require a network even with local inference.
- [13m 05s](https://youtu.be/UJz7Ud94hL0?t=785) shows a multi-step browser task. Show queued, checking, repairing, waiting for owner and verified states from actual task events. Never derive a successful operation from narration alone.

## Suggested rollout

1. Verify the Discord dashboard against a known HQ task on the phone. Check its revision, check results and age, then compare the spoken summary and the offline copy. Keep Discord as the primary command and notification surface.
2. Test on the Mac over loopback or use private pairing above. On the iPhone, localhost refers to the phone. Keep Ollama, agent tools, secrets and the local model APIs inaccessible.
3. Test iPhone Safari [microphone permissions](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) and [local speech voices](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService). Use push-to-talk, explicit stop and a transcript preview. Reuse MLX Whisper only after authenticated transport, size and duration limits, cancellation and retention tests. Existing Discord voice handling excludes Bridges and X3 content. Resolve project-specific voice policy before accepting either.
4. Start with spoken read-only requests. Route through shared authorization and task services. Keep approval in the originating authorized channel. Require duplicate-request protection, revocation, stale-view warnings and wrong-project tests before enabling writes. Never give browser code agent credentials or a direct Ollama endpoint.
5. Done Dec 16 (owner's choice): brain messages, typed or spoken, run through the HQ handler as the owner who opened the brain and are posted in HQ for the record. Approvals, confirmations, merges, pushes, retries, updates, restarts, brain pairing and desk changes are held for Discord, at the relay and again in `tasks.handle`. One brain request runs at a time; replies after about 70 seconds post in HQ only. The browser still has no agent credentials or Ollama endpoint.
