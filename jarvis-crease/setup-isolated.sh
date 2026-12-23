#!/bin/bash
# Run as jarvis after the owner installs Python 3.12 and FFmpeg.
set -euo pipefail
[[ "$(id -un)" == jarvis && "$HOME" == /Users/jarvis ]] || exit 1
export PATH=/opt/homebrew/bin:/usr/bin:/bin
umask 077
[[ $# == 0 || ( $# == 1 && $1 == --separate ) ]] || { echo "Usage: setup-isolated.sh [--separate]" >&2; exit 2; }
command -v ffmpeg >/dev/null
base="$HOME/projects/the-crease"
url=https://github.com/epondboys-dot/the-crease.git
mkdir -p "$HOME/projects" "$HOME/bin"
if [[ ! -e "$base" ]]; then
  git clone --branch master "$url" "$base"
fi
cd "$base"
origin=$(git remote get-url origin)
case "$origin" in
  "$url"|"${url%.git}"|git@github.com:epondboys-dot/the-crease.git) ;;
  *) echo 'Check Crease origin before continuing.' >&2; exit 1 ;;
esac
if [[ ${1:-} == --separate ]]; then
  # Keep editable installs tied to the exact clean source used for checks.
  # Leave an older helper and its environment usable until all checks pass.
  mkdir -p "$HOME/.local/share/jarvis-crease"
  base=$(mktemp -d "$HOME/.local/share/jarvis-crease/master.XXXXXXXX")
  echo "Separate Crease workspace $base"
  git clone --single-branch --branch master "$origin" "$base"
  cd "$base"
fi
[[ "$(git branch --show-current)" == master && -z "$(git status --porcelain)" ]] || {
  echo 'Existing checkout needs review. Use --separate to keep it intact.' >&2; exit 1;
}
git fetch origin refs/heads/master:refs/remotes/origin/master
[[ "$(git rev-parse HEAD)" == "$(git rev-parse origin/master)" ]] || {
  echo 'Review differences against origin/master before setup.' >&2; exit 1;
}
/opt/homebrew/opt/python@3.12/bin/python3.12 -m venv .venv
.venv/bin/python -m pip install -e '.[dev,vision]'
tmp=$(mktemp "$HOME/bin/crease-check.XXXXXX")
trap 'rm -f "$tmp"' EXIT
printf '#!/bin/bash\npy=%q\n' "$base/.venv/bin/python" > "$tmp"
cat >> "$tmp" <<'SH'
set -euo pipefail
export PATH=/opt/homebrew/bin:/usr/bin:/bin PYTHONPATH="$PWD/src" PYTHONDONTWRITEBYTECODE=1
[[ -d src/the_crease && -d tests && -f pyproject.toml ]]
case "${1:-}" in
  test) exec "$py" -m pytest tests -q --disable-warnings --color=no -o addopts= ;;
  lint) exec "$py" -m ruff check . ;;
  types) exec "$py" -m mypy src ;;
  *) exit 2 ;;
esac
SH
chmod 700 "$tmp"
for mode in lint types test; do "$tmp" "$mode"; done
mv "$tmp" "$HOME/bin/crease-isolated-check"
echo "Crease helper ready"
