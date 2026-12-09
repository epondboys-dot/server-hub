# Bridges to Brilliance on Jarvis (development copy, code only)

Plan ("Bridges guardrails" in the hub plan, Nov 23): the live BridgeMetric app and every client record stay on Base44 (and the
site on Hostinger) until Bridges has technical and security help. Jarvis holds the code only, in a GitHub repo the nonprofit
controls, for AI coding work, review and sample-data testing.

1. Nonprofit GitHub: sign in to GitHub as the Bridges account (bridges.to.brilliance01@gmail.com), create a free
   organization for Bridges, and invite your own GitHub account as a member. Bridges owns it; people can come and go.
2. Base44 (app owner, Builder plan or higher): open the app, Code tab, GitHub, connect, pick the Bridges organization.
   Base44 creates a private repo with the app's code. No client data or secrets are exported.
   Base44 keeps GitHub main and the live app in sync both ways: anything merged to main goes live.
3. On Jarvis: `sudo bash setup-bridges.sh key`, add the printed key to the repo as a project-scoped deploy key
   (Settings > Deploy keys, tick "Allow write access"; first enable deploy keys in the org: Settings > Member privileges > Deploy keys), then `sudo bash setup-bridges.sh clone <org>/<repo>`.
4. Discord: "what's in the bridges app?", "plan bridges ...". Agent edits stay on task branches. The bot's publish command pushes those branches for founder review.

Rules agents get for this project: code only, never run against the live Base44 backend, made-up sample data only, no new
tracking or data collection, scoring kept separate from AI explanations, plain calm wording for neurodivergent users.

## Where Bridges is heading: its own AI power, then its own segment (owner, Dec 8 2026)

Today Bridges' Jarvis runs inside the owner's hub. The founders' channel uses the local model only. Agent work on the
Bridges app (Claude Code, including the Base44 TEST copy) runs on the owner's subscriptions and starts only when the owner
sends it. That is the testing phase, not the end state.

**The goal:** once each function is tested and proven, Bridges takes over its own portion of the server.

1. **Prove it.** Every Bridges capability first runs on sample data, with a record of what worked and what didn't: the
   founders' channel, the review queue and Monday digest, and agent work on the TEST copy. The owner reviews that record
   before anything moves to the next step.
2. **Bridges' own AI power.** Bridges' Jarvis will be able to choose, for each task, between the local model and paid AI
   APIs on **accounts Bridges owns and pays for** (the nonprofit's own API keys, never the owner's personal keys or
   subscriptions). The rules for choosing:
   - the local model first for routine work; a paid API only when the task needs it (harder reasoning, code changes,
     quality-critical wording);
   - spending limits the founders set (a monthly budget and a per-task cap), with Jarvis stopping at the limit rather than
     going over;
   - every paid call logged with its model and cost, visible to the founders;
   - Bridges' keys kept only in Bridges' own settings, never readable by the owner's other projects, and the reverse.
   Whatever model is picked, the Bridges rules don't change: sample data only, scoring kept separate from AI explanations,
   and new output compared against the current output before any user-facing feature switches.
3. **Handover.** Bridges runs its segment of the server itself: its own settings and keys, its own channel rules, and
   founders handling day-to-day decisions (who has access, who can approve work, the budget). The owner keeps the
   hub-level duties (the machine, network, security walls and updates) until Bridges moves to its own hardware or
   hosting, if it ever does. The data walls stay as they are: Bridges never sees the owner's other projects, and the
   owner's projects never use Bridges data or keys.

**Before the handover starts:** the founders agree to it in writing; Bridges creates its own API accounts; the founders
agree on spending caps; there is a named contact for problems; and a backup and restore of the Bridges segment has been
tested. Moving the app and website off Base44/Hostinger to local hosting is a separate plan with its own checks.

## Bridges' own learning space (owner, Dec 8 2026)

Jarvis can learn from the founders' work, but it's kept **separate**. Bridges examples (founders' requests to the
agents, the plans and answers, what was approved or merged) go to `~/hub/training/segments/bridges/` (mode 600, on the
Mac only, secrets masked). They are never mixed into Jarvis's own training file, the router bake-off, or any fine-tune
of Jarvis's own model; Jarvis's other projects never read them. If Bridges takes over its segment (see above), this
folder goes with it. The Bridges rules still apply to everything in it: sample data only, never real client records.
Turn it off with `BRIDGES_LEARNING=off` in the settings file. Tell the founders before relying on it.
X3 has its own space the same way (`segments/x3`, `X3_LEARNING=off`).

## Founders' remote access (when they need it)

The four founders work on the code through the nonprofit's GitHub organization from their own computers; that needs
nothing on Jarvis. If a founder also needs to work *on Jarvis* (for example to use the local AI for Bridges tests):

1. Tailscale: apply `jarvis-ollama/tailscale-policy.hujson` (owner-only servers and desk page; already safe to apply now),
   then add the founder's Tailscale login to `group:bridges` and invite them to the tailnet.
2. On Jarvis: `sudo bash add-founder.sh <name> "<Full Name>"`. It makes every home folder private, creates a standard
   account `btb-<name>` in the `bridges` group with its own copy of the Bridges code, and allows SSH only for the admin
   and that group. Founders never see Jarvis's other projects, the trading desk, settings files or keys.
3. They connect with `ssh btb-<name>@jarvis` over Tailscale and push with their own GitHub accounts.

## Discord channel setup

Merge the channel-rules PR, then send `update` in Jarvis's private owner channel to install the code and example registry. The example includes the four founders and the two designated owner accounts. Keep founders out of `OWNER_DISCORD_ID`. Owner DMs and the owner channel retain the existing administrative commands.

1. In Discord enable **User Settings → Advanced → Developer Mode**. The Bridges server's Jarvis channel ID is already filled in as `1578452626884796651`. Verify that channel is private to the founders, owners and bot. The X3 Jarvis channel ID is also filled in as `1578453267330113736`. Verify that channel is private to the designated owners and bot. The main Jarvis owner channel is `1573433447760928810`.
2. If the bot is missing from a server, open the Discord Developer Portal → Applications → the existing Jarvis application → OAuth2 → URL Generator. Select **bot** and leave guild permissions empty. Open the generated URL, select the intended server and authorize. The inviting account needs Manage Server. Under Bot, keep Message Content Intent enabled for plain messages. In the target channel's permissions, deny View Channel to @everyone and allow the Jarvis bot **View Channel** and **Send Messages**. Grant the intended humans access separately. Deny the bot View Channel in other categories and unsynced channels it could otherwise inherit from @everyone. Check effective permissions. Jarvis needs no Administrator, Manage Messages or server-wide read grant. [Discord permissions](https://docs.discord.com/developers/topics/permissions)
3. In Termius on the Mac, copy the completed registry. All three channel IDs are filled in. If you already have a registry, verify its three IDs against step 1. Leave `training` off for both profiles. If the file already exists the first command preserves it.

```sh
sudo -H -u jarvis sh -c 'umask 077; test -e "$HOME/.jarvis-channels.json" || cp /opt/jarvis-bot/jarvis-channels.example.json "$HOME/.jarvis-channels.json"'
sudo nano /Users/jarvis/.jarvis-channels.json
sudo chown jarvis:staff /Users/jarvis/.jarvis-channels.json
sudo chmod 600 /Users/jarvis/.jarvis-channels.json
sudo launchctl kickstart -k system/com.pondboys.jarvis-bot
```

4. In the Bridges channel have a founder send `look bridges What does the app do?`, then `health`. Expect a project answer and a one-line refusal respectively. A founder DM receives no reply. Test that X3 ignores a staff account. Alerts and daily posts go to the owner channel or owner DM.
5. Use `plan bridges <request>`, `revise T<n> <change>`, `go T<n>`, then `push T<n>`. Only the original requester may act on their task, including retry or cancel. Everyone admitted to the channel can see its status. The channel runner gives the local model a bounded snapshot of committed project source and relevant project documents. Approved edits become a review branch. No project code or tests execute on the shared bot account. Review the diff and run checks before a founder merges on GitHub. A read-only deploy key allows local work. A project-scoped write-enabled deploy key is required for branch publishing.

Since Dec 9 (first live founder test), founders can also talk plainly: "I want to plan changes to ..." or "change the
word X on the home screen to red" starts a plan (read-only until `go`), and "send an email to x@y.com saying ..." saves a
Bridges Gmail draft (never sent). Plans search the code for words named in the request. Files over 20 KB are shown to
the model only as read-only excerpts, so an edit that needs one is refused in the channel and goes to an owner-run agent.

## How agent work reaches the app (Nov 27)

Agent finishes a Bridges task -> Jarvis pushes it to branch `jarvis/T<n>` on the nonprofit repo and posts a review link ->
a founder reviews and merges on GitHub -> Base44 syncs main into the live app. Jarvis never pushes main: his code only
pushes jarvis/T<n>, and a root-owned pre-push hook in the clone refuses anything else. Apply for GitHub for Nonprofits
(free Team plan for verified 501(c)(3)s) to also lock main on GitHub itself (required review before merge).
