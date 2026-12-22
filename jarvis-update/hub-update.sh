#!/bin/bash
# Hub updater for Jarvis (runs as root, installed by jarvis-bot/install.sh to /usr/local/libexec/pondboys/).
# launchd starts it when the Jarvis bot drops a request into /Users/jarvis/hub/update/queue/ (the bot only does that
# when no agent job is running), and every night at 04:20 as a fallback in case the bot itself is down.
# Requests (one word each): hub    newest server-hub main -> Jarvis bot, knowledge, learn job, X3 bot
#                           tools  upgrade Claude Code, Codex, Ollama and Node 24 (Homebrew, as the admin account)
#                           desk   newest ai-daytrading-bot main -> tradingserver (owner confirms in Discord first)
#                           repairclaude / repaircodex   reinstall a broken Claude Code / Codex (owner confirms first)
# Code only ever comes from GitHub main through Jarvis's read-only clones. Every step checks itself and rolls back:
# if the bot does not stay up on new code, the previous copy goes back. Results: /usr/local/var/pondboys/update-result.txt
stage() {
  phase=$1
  { echo "id $run_id"; echo "started $started"; echo "step $phase"; } > "$PROGRESS.tmp" &&
    chmod 644 "$PROGRESS.tmp" && mv "$PROGRESS.tmp" "$PROGRESS"
}
publish_result() {
  { echo "id $run_id"; echo "ok $ok"; printf '%s\n' "${report[@]}"; } > "$RESULT.tmp" &&
    chmod 644 "$RESULT.tmp" && mv "$RESULT.tmp" "$RESULT" && rm -f "$PROGRESS"
}
interrupted() {
  trap '' TERM
  ok=0
  report+=("FAILED: updater received a stop signal during $phase. Check the installed version and the update log before retrying.")
  publish_result
  exit 143
}

# Only accept the top-level TAP summary. Ignore indented subtests and diagnostics.
hub_test_passes() {
  awk '
    {sub(/\r$/, "")}
    /^# (tests|pass|fail|cancelled|skipped|todo) / {
      if (NF!=3 || $3 !~ /^[0-9]+$/ || seen[$2]++) bad=1
      n[$2]=$3+0
    }
    /^not ok / {bad=1}
    END {
      if (bad || !seen["tests"] || !seen["pass"] || !seen["fail"] || !seen["cancelled"] ||
        !seen["skipped"] || !seen["todo"] || n["pass"]<=0 || n["fail"] || n["cancelled"] ||
        n["tests"]!=n["pass"]+n["skipped"]+n["todo"]) exit 1
      print n["pass"]
    }'
}

run_x3_tests() {
  local dir=$1 python=$2 home=$3 counts ran skipped expected passed
  counts=$(as_j "cd '$dir' && env -i HOME='$home' PATH='/usr/bin:/bin:/opt/homebrew/bin' '$python' -B -m unittest discover -s tests -q" 2>&1 |
    awk '
      {sub(/\r$/, "")}
      /^Ran [0-9]+ tests? in / {runs++; n=$2; waiting=1; next}
      /^FAILED/ {bad=1}
      waiting && NF {
        waiting=0
        if ($0 !~ /^OK( \((skipped=[0-9]+(, expected failures=[0-9]+)?|expected failures=[0-9]+)\))?$/) next
        ok++
        if (split($0,a,"skipped=")>1) s=a[2]+0
        if (split($0,a,"expected failures=")>1) e=a[2]+0
      }
      END {
        if (bad || runs!=1 || ok!=1 || n<=s+e || n>2147483647) exit 1
        printf "%d %d %d\n",n,s,e
      }') || return 1
  read -r ran skipped expected <<< "$counts"
  passed=$((ran-skipped-expected))
  note "X3 tests passed ($passed passed of $ran, $skipped skipped, $expected expected failures)."
}

test_x3_candidate() {
  local repo=$1 revision=$2 candidate=$3
  if ! as_j "git init -q '$candidate/code' && cd '$candidate/code' &&
    git fetch -q --no-tags '$repo' refs/remotes/origin/main && git checkout -q --detach '$revision' &&
    test -f requirements.txt && test -f run_bot.py &&
    '$repo/.venv/bin/python' -m venv '$candidate/env' &&
    '$candidate/env/bin/python' -m pip install -q -r requirements.txt"; then
    bad "X3 staging or package install failed at ${revision:0:7}. Live checkout unchanged."
    return 1
  fi
  run_x3_tests "$candidate/code" "$candidate/env/bin/python" "$candidate" ||
    { bad "X3 tests failed or empty at ${revision:0:7}. Live checkout unchanged."; return 1; }
  if ! as_j "cd '$candidate/code' && test \"\$(git rev-parse HEAD)\" = '$revision' && git diff --quiet HEAD --"; then
    bad "X3 candidate changed during testing. Restart skipped."
    return 1
  fi
}

running_x3_pid() {
  launchctl print system/com.pondboys.x3-bot 2>/dev/null |
    awk '$1=="state" && $2=="=" && !s {s=$3} $1=="pid" && $2=="=" && !p {p=$3}
         END {if(s=="running" && p ~ /^[1-9][0-9]*$/) print p; else exit 1}'
}

restart_x3_checked() {
  local before pid after
  before=$(running_x3_pid || true)
  launchctl kickstart -k system/com.pondboys.x3-bot || return 1
  sleep 5
  pid=$(running_x3_pid) || return 1
  sleep 15
  after=$(running_x3_pid || true)
  [ "$pid" != "$before" ] && [ "$after" = "$pid" ]
}

restore_x3() {
  local repo=$1 revision=$2 current=$3 candidate=$4 restart=$5
  # Restore only the exact clean checkout we just activated. No hard reset or clean.
  if ! as_j "cd '$repo' && test \"\$(git branch --show-current)\" = main &&
    test \"\$(git rev-parse HEAD)\" = '$revision' &&
    changes=\$(git status --porcelain) && test -z \"\$changes\" &&
    test -x '$candidate/previous/bin/python' && test ! -e '$candidate/failed-env' &&
    git reset --keep '$current' && test \"\$(git rev-parse HEAD)\" = '$current' &&
    mv .venv '$candidate/failed-env' && (mv '$candidate/previous' .venv || { mv '$candidate/failed-env' .venv; exit 1; })"; then
    bad "X3 automatic restore stopped. Inspect main, local changes and environment backup in $candidate before retrying."
    return 1
  fi
  if [ "$restart" = yes ] && ! restart_x3_checked; then
    bad "X3 restored to ${current:0:7} but startup could not be verified. Check the service log. Recovery files in $candidate."
    return 1
  fi
  rm -rf "$candidate"
  note "X3 restored previous checkout ${current:0:7} and Python environment. Restart checked: $restart."
}

update_x3() {
  local repo="$JH/projects/x3-discord-admin-ai" revision installed candidate current
  if ! as_j "cd '$repo' && test \"\$(git branch --show-current)\" = main && changes=\$(git status --porcelain) && test -z \"\$changes\" && GIT_TERMINAL_PROMPT=0 git fetch -q origin && git merge-base --is-ancestor HEAD origin/main"; then
    bad "X3 sync failed. Check main, local changes and Git access."
    return 1
  fi
  revision=$(g -C "$repo" rev-parse origin/main) || { bad "X3 revision unavailable"; return 1; }
  current=$(g -C "$repo" rev-parse HEAD) || { bad "X3 current revision unavailable"; return 1; }
  [[ "$revision" =~ ^[0-9a-f]{40}$ && "$current" =~ ^[0-9a-f]{40}$ ]] || { bad "Invalid X3 revision"; return 1; }
  installed=$(cat "$OUTD/x3-version" 2>/dev/null || true)
  if [ "$revision" = "$installed" ] && [ "$revision" = "$current" ]; then return 0; fi
  candidate=$(mktemp -d /tmp/x3candidate.XXXXXX) || { bad "X3 staging directory unavailable"; return 1; }
  if ! chown "$J":staff "$candidate" || ! test_x3_candidate "$repo" "$revision" "$candidate"; then
    rm -rf "$candidate"
    bad "X3 preflight stopped before deployment."
    return 1
  fi
  if ! as_j "cd '$repo' && test -d .venv && test ! -L .venv && test ! -e '$candidate/previous' &&
    cp -Rp .venv '$candidate/previous' && test -x '$candidate/previous/bin/python'"; then
    rm -rf "$candidate"
    bad "X3 environment backup failed. Live checkout unchanged."
    return 1
  fi
  if ! as_j "cd '$repo' && test \"\$(git branch --show-current)\" = main &&
    test \"\$(git rev-parse HEAD)\" = '$current' && test \"\$(git rev-parse origin/main)\" = '$revision' &&
    changes=\$(git status --porcelain) && test -z \"\$changes\" &&
    git merge --ff-only -q '$revision' && test \"\$(git rev-parse HEAD)\" = '$revision' &&
    .venv/bin/python -m pip install -q -r requirements.txt && .venv/bin/python -m pip check" ||
    ! run_x3_tests "$repo" "$repo/.venv/bin/python" "$JH" ||
    ! as_j "cd '$repo' && test \"\$(git rev-parse HEAD)\" = '$revision' && git diff --quiet HEAD --"; then
    bad "X3 activation failed at ${revision:0:7}. Restart skipped."
    restore_x3 "$repo" "$revision" "$current" "$candidate" no
    return 1
  fi
  if ! restart_x3_checked; then
    bad "X3 process did not stay up on ${revision:0:7}. Check the X3 service log."
    restore_x3 "$repo" "$revision" "$current" "$candidate" yes
    return 1
  fi
  rm -rf "$candidate"
  echo "$revision" > "$OUTD/x3-version.tmp" && mv "$OUTD/x3-version.tmp" "$OUTD/x3-version" ||
    { bad "X3 restarted but version recording failed"; return 1; }
  note "X3 bot updated to ${revision:0:7} and restarted."
}

# How the new bot's run ended: launchd's exit code or signal, plus the bot's own "Jarvis exiting:" line if it wrote one.
# Args: label, bot log, log size in bytes before the install. Only the first exit after the new bot came online counts
# (the old bot logs its own stop during the install). Call before restarting the service, which resets launchd's record.
bot_last_exit() {
  local how said
  how=$(launchctl print "system/$1" 2>/dev/null | awk -F' = ' '
    {sub(/^[ \t]+/, "", $1)}
    $1=="last exit code" && c=="" {c=$2}
    $1=="last terminating signal" && s=="" {s=$2}
    END {o=""; if (c!="") o="exit code " c; if (s!="") o=o (o?", ":"") "signal " s; print o}')
  said=$(bot_exit_said "$2" "$3")
  echo "Last bot exit: launchd reports ${how:-no exit}; the bot logged ${said:-no reason (a system kill such as low memory leaves none)}."
}
# The new bot's own "Jarvis exiting:" reason (bot log, log size before the install), or nothing.
bot_exit_said() {
  tail -c +$(( ${2:-0} + 1 )) "$1" 2>/dev/null |
    awk '/ Jarvis online as / {up=1; next} up && /Jarvis exiting: / {sub(/.*Jarvis exiting: /, ""); print; exit}' |
    tr -cd 'A-Za-z0-9 ()._:-' | cut -c1-120
}

# Sourcing exposes helpers for isolated shell regression tests.
if [ "${BASH_SOURCE[0]}" != "$0" ]; then return 0; fi
set -uo pipefail
J=jarvis; JH=/Users/$J; Q=$JH/hub/update/queue
LIB=/usr/local/libexec/pondboys; CONF=$LIB/updater.conf
OUTD=/usr/local/var/pondboys; RESULT=$OUTD/update-result.txt
APP=/opt/jarvis-bot; LABEL=com.pondboys.jarvis-bot; NODE=/opt/homebrew/opt/node@24/bin/node
ADMIN_USER=""; TRADING_HOST=100.111.197.47
[ -f "$CONF" ] && . "$CONF"
mkdir -p "$OUTD"; exec >>/Library/Logs/hub-update.log 2>&1
echo; echo "=== $(date '+%F %T') hub-update"

PROGRESS=$OUTD/update-progress.txt
started=$(date +%s); run_id=$started$(printf '%06d' "$$")
phase=; report=(); ok=1

# Watchdog (Dec 2): a run that hangs (`claude --version` as root waited 33 hours) blocks every later update.
# After 45 minutes, stop this run and its children and say so; the next request or the 04:20 run starts fresh.
# Order matters: signal this run first (it acts once the stuck child dies), then its whole process group (launchd
# starts the job as a group leader), else just its children; the watchdog itself is in that group and goes last.
( sleep 2700; echo "=== $(date '+%F %T') watchdog: this update ran 45 minutes; stopping it"; kill -TERM $$ 2>/dev/null; kill -TERM -- -$$ 2>/dev/null || pkill -TERM -P $$ 2>/dev/null ) &
WATCHDOG=$!; trap 'kill $WATCHDOG 2>/dev/null' EXIT


# The job's own state and pid are the FIRST "state =" / "pid =" lines; later ones belong to nested sections.
bot_running() { launchctl print "system/$LABEL" 2>/dev/null | awk '$1=="state" && $2=="=" && !s {s=$3} $1=="pid" && $2=="=" && !p {p=$3} END{ if (s=="running") print p }'; }
# Stop-then-start can race on macOS ("Bootstrap failed: 5"): retry, then fall back to kickstart.
restart_bot() {
  launchctl bootout "system/$LABEL" 2>/dev/null
  # Wait until launchd has really let go (up to 10 s) instead of a fixed 3 s; same steps as install.sh restart_job.
  for i in $(seq 1 10); do launchctl print "system/$LABEL" >/dev/null 2>&1 || break; sleep 1; done
  for i in 1 2 3; do launchctl bootstrap system "/Library/LaunchDaemons/$LABEL.plist" 2>/dev/null && break; sleep 5; done
  launchctl kickstart -k "system/$LABEL" 2>/dev/null || true
}

# Read and clear the queue (only plain files, only lowercase words).
modes=""
if [ -d "$Q" ]; then
  for f in "$Q"/*; do [ -f "$f" ] && [ ! -L "$f" ] || continue; modes="$modes $(head -c 60 "$f" | tr -c 'a-z\n' ' ')"; rm -f "$f"; done
fi
# Kill switch (owner confirmed in Discord, Dec 3): the bot has already switched off tradingserver and the PA PC; Jarvis
# goes last (the bot posts its final message before asking). Nothing else in the queue runs. Someone presses the power button to bring Jarvis back.
if [[ " $modes " == *" poweroff "* ]]; then
  # Immediately and in the foreground: launchd ends a job's leftover background processes when it exits.
  echo "kill switch: shutting Jarvis down now"
  /sbin/shutdown -h now "Jarvis kill switch: the owner confirmed a full hub shutdown."
  exit 0
fi
if [ -z "${modes// /}" ]; then
  # Nightly fallback: only act if the bot is not running (otherwise the bot schedules updates itself).
  [ -n "$(bot_running)" ] && { echo "bot running; nothing queued"; exit 0; }
  modes="hub"; FALLBACK=1; echo "bot is not running: trying a hub update to bring it back"
fi
echo "requested:$modes"

note() { echo "$*"; report+=("$*"); }
bad() { echo "FAILED: $*"; report+=("FAILED: $*"); ok=0; }
# Dec 16: git as jarvis under this root daemon cannot write jarvis's login keychain, so every fetch printed
# "fatal: failed to store: -61" (270 lines by Dec 16) although the fetch worked; repair agents read this log.
# Only that exact line is dropped; exit codes and every other message are unchanged.
as_j() { sudo -u "$J" -H bash -lc "$1" 2> >(grep -v '^fatal: failed to store: -61$' >&2); }
g() { git -c safe.directory='*' "$@"; }

update_hub() {
  local SRC=$JH/projects/server-hub
  [ -d "$SRC/.git" ] || as_j "git clone -q https://github.com/epondboys-dot/server-hub.git '$SRC'" || { bad "can't clone server-hub"; return; }
  as_j "cd '$SRC' && GIT_TERMINAL_PROMPT=0 git fetch -q origin && git checkout -q main && git merge --ff-only -q origin/main" || { bad "can't update the server-hub copy from GitHub"; return; }
  local NEW; NEW=$(g -C "$SRC" rev-parse origin/main); local OLD; OLD=$(cat "$APP/VERSION" 2>/dev/null || echo none)
  if [ "$NEW" = "$OLD" ]; then note "Jarvis code already current (${NEW:0:7})."; else
    local BAD; BAD=$(cat "$OUTD/bad-hub-version" 2>/dev/null || true)
    if [ "$NEW" = "$BAD" ]; then bad "${NEW:0:7} failed before and was rolled back; waiting for a newer commit"; return; fi
    local ST; ST=$(mktemp -d /tmp/hubsrc.XXXXXX)
    g clone -q --no-hardlinks "file://$SRC" "$ST/sh" && g -C "$ST/sh" checkout -q "$NEW" || { bad "can't stage ${NEW:0:7}"; rm -rf "$ST"; return; }
    for f in "$ST"/sh/jarvis-bot/*.js; do "$NODE" --check "$f" || { bad "syntax error in $(basename "$f") at ${NEW:0:7}; nothing installed"; rm -rf "$ST"; return; }; done
    bash -n "$ST/sh/jarvis-bot/install.sh" && bash -n "$ST/sh/jarvis-update/hub-update.sh" || { bad "installer syntax error at ${NEW:0:7}; nothing installed"; rm -rf "$ST"; return; }
    # Owner, Dec 3: run Jarvis's tests on the new code before installing it, as jarvis with a throwaway home, 10 min max.
    # A failing test stops the update (nothing installed). Not marked bad, so a flaky test can simply be retried.
    if [ ! -d "$ST/sh/jarvis-bot/test" ]; then
      bad "missing Jarvis test directory at ${NEW:0:7}; nothing installed"; rm -rf "$ST"; return
    else
      stage tests
      local TH; TH=$(mktemp -d /tmp/hubtest-home.XXXXXX) || { bad "cannot create test home"; rm -rf "$ST"; return; }
      # Tests own their copy. Keep the verified installer tree private to root.
      if ! chown "$J":staff "$TH" || ! (tar -C "$ST" -cf - sh | sudo -u "$J" tar -C "$TH" -xf -); then
        bad "cannot prepare isolated test copy"; rm -rf "$TH" "$ST"; return
      fi
      local tout; tout=$(cd "$TH/sh/jarvis-bot" && sudo -u "$J" env HOME="$TH" PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/bin:/bin" perl -e 'alarm 600; exec @ARGV' "$NODE" --test --test-reporter=tap 2>&1)
      local trc=$?; rm -rf "$TH"
      if [ $trc -ne 0 ]; then
        local failed; failed=$(printf '%s\n' "$tout" | grep -E '^not ok' | sed -E 's/^not ok [0-9]+ - //' | head -5 | tr '\n' ';' | cut -c1-300)
        bad "tests fail at ${NEW:0:7} (${failed:-exit $trc}); nothing installed, Jarvis stays on ${OLD:0:7}"; rm -rf "$ST"; return
      fi
      local passed
      if ! passed=$(printf '%s\n' "$tout" | hub_test_passes); then
        bad "empty or inconsistent Jarvis test report at ${NEW:0:7}; nothing installed"; rm -rf "$ST"; return
      fi
      note "Tests passed on ${NEW:0:7} ($passed tests)."
      stage hub
    fi
    if [ -d "$APP" ]; then
      local BACKUP; BACKUP=$(mktemp -d /opt/jarvis-rollback.XXXXXX) || { bad "cannot prepare rollback directory"; rm -rf "$ST"; return; }
      if ! cp -Rp "$APP" "$BACKUP/app"; then
        bad "cannot create rollback copy; nothing installed"; rm -rf "$BACKUP" "$ST"; return
      fi
      if ! rm -rf "$APP.prev" || ! mv "$BACKUP/app" "$APP.prev"; then
        bad "cannot place rollback copy; nothing installed"; rm -rf "$ST"; return
      fi
      rmdir "$BACKUP"
    fi
    local BOTLOG=$JH/Library/Logs/jarvis-bot.log LOGSIZE; LOGSIZE=$(wc -c < "$BOTLOG" 2>/dev/null | tr -d ' ') || LOGSIZE=0
    if HUB_UPDATER=1 HUB_VERSION="$NEW" bash "$ST/sh/jarvis-bot/install.sh"; then
      sleep 20; local p1; p1=$(bot_running); sleep 25; local p2; p2=$(bot_running)
      # Dec 15 (owner): setup-brain.sh restarted the bot during this check and a good update was rolled back.
      # A bot that was asked to stop (it logged SIGTERM) and is running again gets one more 45 s check; a crash still rolls back.
      if [ -n "$p2" ] && [ "$p1" != "$p2" ] && [ "$(bot_exit_said "$BOTLOG" "$LOGSIZE")" = "received SIGTERM" ]; then
        note "Something restarted the bot during the check (it logged received SIGTERM); checking the restarted bot."
        sleep 45; local p3; p3=$(bot_running)
        if [ -n "$p3" ] && [ "$p3" = "$p2" ]; then p1=$p2; fi
      fi
      if [ -n "$p1" ] && [ "$p1" = "$p2" ]; then
        note "Jarvis updated ${OLD:0:7} -> ${NEW:0:7}:"; while read -r l; do note "  - $l"; done < <(g -C "$SRC" log --format='%s' "${OLD}..${NEW}" 2>/dev/null | head -8 | cut -c1-120)
        rm -f "$OUTD/bad-hub-version"
      else
        bad "the bot did not stay up on ${NEW:0:7}; restoring the previous version"
        note "$(bot_last_exit "$LABEL" "$BOTLOG" "$LOGSIZE")"
        if [ -d "$APP.prev" ]; then rm -rf "$APP"; mv "$APP.prev" "$APP"; fi
        echo "$NEW" > "$OUTD/bad-hub-version"
        restart_bot
      fi
    else
      bad "installer stopped at ${NEW:0:7}; restoring the previous version"
      if [ -d "$APP.prev" ]; then rm -rf "$APP"; mv "$APP.prev" "$APP"; fi
      echo "$NEW" > "$OUTD/bad-hub-version"
      restart_bot
    fi
    rm -rf "$ST"
  fi
  # X3 bot: newer code -> refresh its packages and restart it (only if it is installed).
  local X=$JH/projects/x3-discord-admin-ai
  if [ -f /Library/LaunchDaemons/com.pondboys.x3-bot.plist ] && [ -d "$X/.git" ]; then
    update_x3
  fi
  # This updater itself (atomic swap; the running copy finishes on the old file).
  if [ -f "$SRC/jarvis-update/hub-update.sh" ] && bash -n "$SRC/jarvis-update/hub-update.sh"; then
    cp "$SRC/jarvis-update/hub-update.sh" "$LIB/.hub-update.new" && chmod 755 "$LIB/.hub-update.new" && chown root:wheel "$LIB/.hub-update.new" && mv "$LIB/.hub-update.new" "$LIB/hub-update.sh"
  fi
}

update_tools() {
  [ -n "$ADMIN_USER" ] || { bad "tools: no admin account recorded (rerun jarvis-bot/install.sh once with sudo)"; return; }
  local B=/opt/homebrew/bin/brew
  sudo -u "$ADMIN_USER" -H "$B" update -q >/dev/null 2>&1
  local changed=()
  for p in claude-code codex ollama node@24; do
    for kind in --formula --cask; do
      sudo -u "$ADMIN_USER" -H "$B" list $kind "$p" >/dev/null 2>&1 || continue
      if sudo -u "$ADMIN_USER" -H "$B" outdated $kind -q "$p" 2>/dev/null | grep -q .; then
        sudo -u "$ADMIN_USER" -H "$B" upgrade $kind -q "$p" >/dev/null 2>&1 && changed+=("$p") || bad "upgrading $p"
      fi
    done
  done
  # As the admin account and with a 20 s limit: run as root, `claude --version` can wait forever (Dec 1).
  local cv xv
  cv=$(sudo -u "$ADMIN_USER" -H perl -e 'alarm 20; exec @ARGV' /opt/homebrew/bin/claude --version 2>/dev/null | head -1 | awk '{print $1}')
  xv=$(sudo -u "$ADMIN_USER" -H perl -e 'alarm 20; exec @ARGV' /opt/homebrew/bin/codex --version 2>/dev/null | awk '{print $NF}')
  local v; v="Claude Code ${cv:-?}, Codex ${xv:-?}"
  if [ ${#changed[@]} -gt 0 ]; then note "Tools upgraded: ${changed[*]} ($v)."; else note "Tools already current ($v)."; fi
  [[ " ${changed[*]} " == *" node@24 "* ]] && launchctl kickstart -k "system/$LABEL"
}

update_desk() {
  [ -n "$ADMIN_USER" ] || { bad "desk: no admin account recorded"; return; }
  local R=$JH/projects/ai-daytrading-bot
  as_j "cd '$R' && GIT_TERMINAL_PROMPT=0 git fetch -q origin && git checkout -q main && git merge --ff-only -q origin/main" || { bad "can't update the trading-bot copy from GitHub"; return; }
  local BUN=/tmp/desk-update.bundle; rm -f "$BUN"
  g -C "$R" bundle create "$BUN" main >/dev/null 2>&1 || { bad "can't bundle the desk code"; return; }
  chown "$ADMIN_USER" "$BUN"
  sudo -u "$ADMIN_USER" -H scp -q -o BatchMode=yes "$BUN" "epondboys@$TRADING_HOST:/tmp/desk-update.bundle" || { bad "can't reach tradingserver"; return; }
  # Recheck after transfer. A hold could have opened since HQ confirmation.
  if ! sudo -u "$J" -H "$NODE" -e 'require("/opt/jarvis-bot/desk").restartBlocker({DESK_SSH_HOST:process.argv[1]}).then(reason=>{if(reason)process.exitCode=1})' "$TRADING_HOST"; then
    bad "Desk update withheld. Check account and study activity in HQ and request a fresh preview when idle."
    return
  fi
  local out
  out=$(sudo -u "$ADMIN_USER" -H ssh -o BatchMode=yes "epondboys@$TRADING_HOST" 'bash -s' <<'EOS'
set -u; export XDG_RUNTIME_DIR=/run/user/$(id -u)
R=~/trading-bot; RT=~/trading-desk-runtime
[ -e "$RT/HARD_OFF.json" ] && { echo "REFUSED: hard-off is latched; nothing changed. Only you clear it, at tradingserver."; exit 3; }
cd "$R" || exit 9
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "REFUSED: tradingserver has local code changes; nothing changed."; exit 4; }
OLD=$(git rev-parse HEAD)
git fetch -q /tmp/desk-update.bundle main:refs/jarvis/incoming && git merge --ff-only -q refs/jarvis/incoming || { echo "REFUSED: not a fast-forward from what tradingserver runs; nothing changed."; exit 5; }
NEW=$(git rev-parse HEAD); rm -f /tmp/desk-update.bundle
[ "$OLD" = "$NEW" ] && { echo "Desk already current ($(git log -1 --format='%h %s' | cut -c1-90))."; exit 0; }
if ! git diff --quiet "$OLD" "$NEW" -- package.json package-lock.json; then npm ci --omit=dev --no-audit --no-fund --loglevel=error || { git reset -q --hard "$OLD"; echo "ROLLED BACK: npm install failed"; exit 6; }; fi
for f in $(git diff --name-only "$OLD" "$NEW" -- '*.js'); do [ -f "$f" ] && { node --check "$f" || { git reset -q --hard "$OLD"; echo "ROLLED BACK: syntax error in $f"; exit 6; }; }; done
systemctl --user restart trading-desk.service; sleep 20
if systemctl --user is-active -q trading-desk.service; then
  systemctl --user restart trading-desk-gateway.service 2>/dev/null
  echo "Desk updated $(git rev-parse --short "$OLD") -> $(git rev-parse --short "$NEW"), version $(node -p "require('./control-center/package.json').version" 2>/dev/null): $(git log -1 --format=%s | cut -c1-90)"
else
  git reset -q --hard "$OLD"; systemctl --user restart trading-desk.service
  echo "ROLLED BACK: the desk did not stay up on the new code; it is back on $(git rev-parse --short "$OLD")."; exit 7
fi
EOS
)
  local rc=$?; rm -f "$BUN"
  if [ $rc -eq 0 ]; then note "$out"; else bad "$out"; fi
}

# Owner, Dec 3: `repair claude` / `repair codex` from Discord (confirmed there). The Dec 1-2 hangs were fixed by a
# reinstall from the admin account; this does the same, picking the install type from where the program links to,
# then checks it answers for the jarvis user within 20 s.
repair_agent() {
  local name=$1 bin=/opt/homebrew/bin/$1
  [ -n "$ADMIN_USER" ] || { bad "repair $name: no admin account recorded (rerun jarvis-bot/install.sh once with sudo)"; return; }
  local real; real=$(perl -MCwd -e 'print Cwd::abs_path(shift)' "$bin" 2>/dev/null)
  local B=/opt/homebrew/bin/brew cmd=()
  if [[ "$real" =~ /Caskroom/([^/]+)/ ]]; then cmd=("$B" reinstall --cask "${BASH_REMATCH[1]}")
  elif [[ "$real" =~ /Cellar/([^/]+)/ ]]; then cmd=("$B" reinstall "${BASH_REMATCH[1]}")
  elif [[ "$real" =~ node_modules/(@[^/]+/[^/]+|[^@/][^/]*)/ ]]; then cmd=(/opt/homebrew/bin/npm install -g "${BASH_REMATCH[1]}")
  elif [ "$name" = claude ]; then cmd=("$B" install --cask claude-code)
  else cmd=("$B" install --cask codex); fi
  echo "repair $name: ${cmd[*]}"
  if ! sudo -u "$ADMIN_USER" -H perl -e 'alarm 900; exec @ARGV' "${cmd[@]}" >/dev/null 2>&1; then bad "repair $name: '${cmd[*]}' failed (see /Library/Logs/hub-update.log)"; return; fi
  local v; v=$(sudo -u "$J" -H perl -e 'alarm 20; exec @ARGV' "$bin" --version 2>/dev/null | head -1)
  if [ -n "$v" ]; then note "Repaired $name: reinstalled and answering ($v)."; else bad "repair $name: reinstalled, but it still doesn't answer within 20 s"; fi
}

# Hub first (Dec 2): it installs fixes to this updater and to Jarvis, so a slow or stuck tools/desk step can't hold them back.
phase=setup
trap interrupted TERM
for m in $(echo "$modes" | tr ' ' '\n' | awk 'NF && !seen[$0]++' | awk '$0=="hub"{print; next} {rest=rest $0 "\n"} END{printf "%s", rest}'); do
  case "$m" in
    hub) stage hub; update_hub ;;
    tools) stage tools; update_tools ;;
    desk) stage desk; update_desk ;;
    repairclaude) stage repair; repair_agent claude ;;
    repaircodex) stage repair; repair_agent codex ;;
    *) echo "ignored request '$m'" ;;
  esac
done
if [ -n "${FALLBACK:-}" ] && [ -z "$(bot_running)" ]; then
  stage recovery
  restart_bot; sleep 15
  if [ -n "$(bot_running)" ]; then note "Jarvis was down overnight; restarted him."; else bad "Jarvis is down and would not restart; see ~jarvis/Library/Logs/jarvis-bot.log"; fi
fi
publish_result || { echo "FAILED: could not publish the update result"; exit 1; }
trap - TERM
# Wake the bot so it posts the result (if it is up and the hub update didn't already restart it).
echo "done ok=$ok"
