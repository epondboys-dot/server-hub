#!/bin/bash
# Run on Jarvis after updating, while the bot is idle.
set -euo pipefail
[[ "$(id -u)" == 0 && "$(uname -s)" == Darwin ]] || { echo 'Run on the Mac mini with sudo.'; exit 1; }
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
# This script restarts Jarvis at the end; during an update that restart made the updater roll back (Dec 15).
if launchctl print system/com.pondboys.hub-update 2>/dev/null | awk '$1=="state" && $2=="=" {print $3; exit}' | grep -qx running; then
  echo 'An update is running. Wait for its result in HQ, then run this again.'; exit 1
fi
ts=$(command -v tailscale || true)
[[ -n "$ts" ]] || ts=/Applications/Tailscale.app/Contents/MacOS/Tailscale
[[ -x "$ts" ]] || { echo 'Tailscale CLI unavailable.'; exit 1; }
node=/opt/homebrew/opt/node@24/bin/node
[[ -f /opt/jarvis-bot/brain-access.js && -x "$node" ]] || { echo 'Update Jarvis first.'; exit 1; }
domain=$("$ts" status --json | "$node" -e '
  const s=JSON.parse(require("fs").readFileSync(0,"utf8"));
  const host=s.Self.DNSName.replace(/\.$/,"");
  if(s.BackendState!=="Running"||!require("/opt/jarvis-bot/brain-access").validHost(host))process.exit(1);
  console.log(host);')
"$ts" serve status --json | "$node" -e '
  const c=JSON.parse(require("fs").readFileSync(0,"utf8"))||{};
  const key=process.argv[1]+":8443";
  if(Object.values(c.AllowFunnel||{}).some(Boolean) ||
     (c.TCP?.["8443"]||c.Web?.[key]) && c.Web?.[key]?.Handlers?.["/"]?.Proxy!=="http://127.0.0.1:47831"){
    console.error("Existing Funnel or port 8443 configuration needs review. Nothing changed.");process.exit(1);
  }' "$domain"
if /usr/sbin/lsof -nP -iTCP:47831 -sTCP:LISTEN >/dev/null 2>&1; then
  echo 'Local port in use. Close the brain in HQ and check port 47831.'; exit 1
fi
"$ts" serve --bg --https=8443 http://127.0.0.1:47831
sudo -H -u jarvis "$node" -e '
  const fs=require("fs"),file="/Users/jarvis/.jarvis-bot.env";
  const s=fs.lstatSync(file);
  if(!s.isFile()||s.uid!==process.getuid()||(s.mode&0o077))process.exit(1);
  const old=fs.readFileSync(file,"utf8").replace(/^\s*BRAIN_HOST\s*=.*$/gm,"");
  const tmp=file+"."+require("crypto").randomUUID();
  fs.writeFileSync(tmp,old.trimEnd()+"\nBRAIN_HOST="+process.argv[1]+"\n",{mode:0o600,flag:"wx"});
  fs.renameSync(tmp,file);' "$domain"
launchctl kickstart -k system/com.pondboys.jarvis-bot
echo 'After Jarvis returns, ask “Open my brain” in owner HQ.'
echo 'Your Tailscale access policy must allow your devices to reach this Mac on tcp:8443 (see jarvis-ollama/tailscale-policy.hujson).'
