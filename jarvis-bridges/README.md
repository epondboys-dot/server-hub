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

1. In Discord enable **User Settings → Advanced → Developer Mode**. The Bridges server's Jarvis channel ID is already filled in as `1578452626884796651`. Verify that channel is private to the founders, owners and bot. The X3 Jarvis channel ID is also filled in as `1578453267330113736`. Verify that channel is private to the designated owners and bot. Copy the private Jarvis owner channel ID from its context menu.
2. If the bot is missing from a server, open the Discord Developer Portal → Applications → the existing Jarvis application → OAuth2 → URL Generator. Select **bot** and leave guild permissions empty. Open the generated URL, select the intended server and authorize. The inviting account needs Manage Server. Under Bot, keep Message Content Intent enabled for plain messages. In the target channel's permissions, deny View Channel to @everyone and allow the Jarvis bot **View Channel** and **Send Messages**. Grant the intended humans access separately. Deny the bot View Channel in other categories and unsynced channels it could otherwise inherit from @everyone. Check effective permissions. Jarvis needs no Administrator, Manage Messages or server-wide read grant. [Discord permissions](https://docs.discord.com/developers/topics/permissions)
3. In Termius on the Mac, create the settings file once, then edit it. Replace the owner placeholder with the private Jarvis owner channel ID. If editing an older copy, use the Bridges and X3 IDs from step 1. Leave `training` off for both profiles. If the file already exists the first command preserves it.

```sh
sudo -H -u jarvis sh -c 'umask 077; test -e "$HOME/.jarvis-channels.json" || cp /opt/jarvis-bot/jarvis-channels.example.json "$HOME/.jarvis-channels.json"'
sudo nano /Users/jarvis/.jarvis-channels.json
sudo chown jarvis:staff /Users/jarvis/.jarvis-channels.json
sudo chmod 600 /Users/jarvis/.jarvis-channels.json
sudo launchctl kickstart -k system/com.pondboys.jarvis-bot
```

4. In the Bridges channel have a founder send `look bridges What does the app do?`, then `health`. Expect a project answer and a one-line refusal respectively. A founder DM receives no reply. Test that X3 ignores a staff account. Alerts and daily posts go to the owner channel or owner DM.
5. Use `plan bridges <request>`, `revise T<n> <change>`, `go T<n>`, then `push T<n>`. Only the original requester may act on their task, including retry or cancel. Everyone admitted to the channel can see its status. The channel runner gives the local model a bounded snapshot of committed project source and relevant project documents. Approved edits become a review branch. No project code or tests execute on the shared bot account. Review the diff and run checks before a founder merges on GitHub. A read-only deploy key allows local work. A project-scoped write-enabled deploy key is required for branch publishing.

## How agent work reaches the app (Nov 27)

Agent finishes a Bridges task -> Jarvis pushes it to branch `jarvis/T<n>` on the nonprofit repo and posts a review link ->
a founder reviews and merges on GitHub -> Base44 syncs main into the live app. Jarvis never pushes main: his code only
pushes jarvis/T<n>, and a root-owned pre-push hook in the clone refuses anything else. Apply for GitHub for Nonprofits
(free Team plan for verified 501(c)(3)s) to also lock main on GitHub itself (required review before merge).
