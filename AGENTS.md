# Notes for coding agents in server-hub

- **Tests never touch real state:** every test file loads `test/isolate-home.js` first (enforced by `test/isolation.test.js`). When running tests on the Mac mini, still run them from a copy with `HOME` set to a temporary folder. On Dec 16 a run there replaced Jarvis's task records.
- **Mission:** read [MISSION.md](MISSION.md) first. It is the owner's goal for Jarvis, the rules autonomy never trades away and the known gaps. Work should move one of those gaps forward or serve what the owner asked for.
- **Jarvis knows its own commands from [docs/COMMANDS.md](docs/COMMANDS.md):** it is generated from the bot's help text and each module's opening comment, and the knowledge base learns from it. After changing either, run `node jarvis-bot/commands-doc.js` and commit the doc (`test/commands-doc.test.js` fails until you do).

- **Voice work:** this covers the brain mic and speaker, Discord voice notes and spoken replies, Whisper and Kokoro, `voice-agent.js`, `voice-worker.js` and `brain-relay.js`. Follow the voice engineer playbook in [.claude/agents/voice-engineer.md](.claude/agents/voice-engineer.md). Claude Code can also run it as the `voice-engineer` subagent. It lists:
  - the privacy rules (X3 and Bridges stay text-only),
  - the commands a brain request may never run (approvals stay in Discord),
  - how to test voice without a microphone.
