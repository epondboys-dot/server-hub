# Notes for coding agents in server-hub

- **Voice work:** this covers the brain mic and speaker, Discord voice notes and spoken replies, Whisper and Kokoro, `voice-agent.js`, `voice-worker.js` and `brain-relay.js`. Follow the voice engineer playbook in [.claude/agents/voice-engineer.md](.claude/agents/voice-engineer.md). Claude Code can also run it as the `voice-engineer` subagent. It lists:
  - the privacy rules (X3 and Bridges stay text-only),
  - the commands a brain request may never run (approvals stay in Discord),
  - how to test voice without a microphone.
