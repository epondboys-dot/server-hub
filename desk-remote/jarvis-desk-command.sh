#!/bin/bash
# tradingserver: the ONLY things Jarvis's desk key can run (owner decisions 12 and 13).
# Installed as an SSH forced command, so whatever Jarvis asks for, this script decides:
#   status   read-only summary          report   read-only open positions, P&L, orders, recent fills
#   health   read-only machine readings (temperature, disk, memory, load)
#   updates  read-only: what apt would upgrade (security fixes flagged) and whether a restart is waiting (Dec 17)
#   pause    paper entries off          resume   paper entries on
#   stop     full Stop (keeps running)  start    start the desk service   restart  restart the desk service
#   poweroff kill switch (Dec 3): stop the desk service cleanly, then switch tradingserver off. Needs the one-time
#            sudo rule from setup-desk-remote.sh (only `systemctl poweroff`, nothing else).
# Never: clear hard-off, reset, change limits or keys, real money. Hard-off blocks start/restart.
# Every request is logged to ~/trading-desk-runtime/jarvis-commands.log.
set -u
REPO="$HOME/trading-bot"
RUNTIME="$HOME/trading-desk-runtime"
LOG="$RUNTIME/jarvis-commands.log"
export WORKBENCH_RUNTIME_DIR="$RUNTIME" PATH="/usr/bin:/bin:/usr/local/bin" XDG_RUNTIME_DIR="/run/user/$(id -u)"
REQ="${SSH_ORIGINAL_COMMAND:-}"
log() { printf '%s %s\n' "$(date -Is)" "$*" >> "$LOG" 2>/dev/null || true; }
desk() { node linux/desk-linux.js "$1" --runtime "$RUNTIME" 2>&1 | grep -v -i 'ExperimentalWarning\|trace-warnings'; return "${PIPESTATUS[0]}"; }
hardoff() { [ -e "$RUNTIME/HARD_OFF.json" ]; }
log "request: ${REQ:-<none>}"
cd "$REPO" || { echo "desk code not found"; exit 1; }
case "$REQ" in
  status)  desk summary ;;
  report)  desk report ;;
  pause)   desk pause ;;
  resume)  desk resume ;;
  stop)    desk stop-trading ;;
  start|restart)
    if hardoff; then log "refused: hard-off latched"; echo "REFUSED: hard-off is latched. Only the owner clears it, at tradingserver."; exit 3; fi
    systemctl --user "$REQ" trading-desk.service; rc=$?
    sleep 12; desk summary; log "$REQ exit $rc"; exit $rc ;;
  poweroff)
    log "kill switch: stopping the desk service, then powering off"
    systemctl --user stop trading-desk.service 2>/dev/null; sleep 3
    if sudo -n /usr/bin/systemctl poweroff 2>/dev/null; then echo "tradingserver: desk stopped, powering off now."; exit 0; fi
    echo "tradingserver: desk stopped, but it can't power itself off yet (the one-time sudo rule is missing: rerun setup-desk-remote.sh)."; exit 5 ;;
  updates)  # read-only (Dec 17, software updates scout): apt's own lists, nothing installed or refreshed
    printf 'OS %s\n' "$(. /etc/os-release 2>/dev/null; echo "${PRETTY_NAME:-Linux}")"
    if [ -f /var/run/reboot-required ]; then echo "REBOOT-REQUIRED yes"; else echo "REBOOT-REQUIRED no"; fi
    packages=$(LC_ALL=C apt list --upgradable 2>/dev/null) || exit 1
    printf '%s\n' "$packages" | awk 'BEGIN {n=0} !/^Listing/ && NF {if (++n<=300) print} END {if (n<=300) print "APT-COMPLETE " n}' ;;
  health)  # read-only machine readings (Nov 29): temperatures, disk, memory, load, uptime, desk service state
    t=$(for z in /sys/class/thermal/thermal_zone*/temp /sys/class/hwmon/hwmon*/temp*_input; do [ -r "$z" ] && cat "$z"; done 2>/dev/null | sort -n | tail -1)
    d=$(df -Pk / | awk 'NR==2{print $4, $2}'); m=$(awk '/MemAvailable/{a=$2}/MemTotal/{t=$2}END{print a, t}' /proc/meminfo)
    # Keep output valid JSON when a service is inactive or systemd is unavailable.
    checked() { if "$@" >/dev/null 2>&1; then echo true; else echo false; fi; }
    enabled() { [ "$("$@" 2>/dev/null)" = enabled ] && echo true || echo false; }
    service=$(systemctl --user is-active trading-desk.service 2>/dev/null)
    case "$service" in active|inactive|failed|activating|deactivating) ;; *) service=unknown ;; esac
    linger=$(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null)
    printf '@@health {"machine":"tradingserver","cpuTemp":%s,"diskFreeKB":%s,"diskSizeKB":%s,"memFreeKB":%s,"memTotalKB":%s,"load":%s,"uptimeHours":%s,"desk":"%s","cores":%s,"bootSeconds":%s,"deskEnabled":%s,"gatewayActive":%s,"gatewayEnabled":%s,"linger":%s,"tailscaleActive":%s,"tailscaleEnabled":%s}\n' \
      "$( [ -n "$t" ] && awk -v v="$t" 'BEGIN{printf "%.1f", v/1000}' || echo null)" ${d:-null null} ${m:-null null} \
      "$(cut -d' ' -f1 /proc/loadavg)" "$(awk '{printf "%.1f", $1/3600}' /proc/uptime)" \
      "$service" "$(nproc)" "$(awk 'BEGIN {v="null"} /^btime [0-9]+$/ {v=$2} END {print v}' /proc/stat)" \
      "$(enabled systemctl --user is-enabled trading-desk.service)" \
      "$(checked systemctl --user is-active trading-desk-gateway.service)" \
      "$(enabled systemctl --user is-enabled trading-desk-gateway.service)" \
      "$(checked test "$linger" = yes)" "$(checked systemctl is-active tailscaled)" \
      "$(enabled systemctl is-enabled tailscaled)" ;;
  *)
    log "refused: not allowed"; echo "REFUSED: this key can only run status, report, health, updates, pause, resume, stop, start or restart."; exit 2 ;;
esac
