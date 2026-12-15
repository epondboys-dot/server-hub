#!/bin/bash
# Run as jarvis after the owner installs Python 3.12 and FFmpeg.
set -euo pipefail
[[ "$(id -un)" == jarvis && "$HOME" == /Users/jarvis ]] || exit 1
export PATH=/opt/homebrew/bin:/usr/bin:/bin
command -v ffmpeg >/dev/null
base="$HOME/projects/the-crease"
url=https://github.com/epondboys-dot/the-crease.git
mkdir -p "$HOME/projects" "$HOME/bin"
if [[ ! -e "$base" ]]; then
  git clone --branch master "$url" "$base"
fi
cd "$base"
case "$(git remote get-url origin)" in
  "$url"|"${url%.git}"|git@github.com:epondboys-dot/the-crease.git) ;;
  *) echo 'Check Crease origin before continuing.' >&2; exit 1 ;;
esac
[[ "$(git branch --show-current)" == master && -z "$(git status --porcelain)" ]] || {
  echo 'Existing checkout needs review. Leave PA and unfinished branches intact.' >&2; exit 1;
}
git fetch origin refs/heads/master:refs/remotes/origin/master
[[ "$(git rev-parse HEAD)" == "$(git rev-parse origin/master)" ]] || {
  echo 'Review differences against origin/master before setup.' >&2; exit 1;
}
/opt/homebrew/opt/python@3.12/bin/python3.12 -m venv .venv
.venv/bin/python -m pip install -e '.[dev,vision]'
tmp=$(mktemp "$HOME/bin/crease-check.XXXXXX")
trap 'rm -f "$tmp"' EXIT
cat > "$tmp" <<'SH'
#!/bin/bash
set -euo pipefail
export PATH=/opt/homebrew/bin:/usr/bin:/bin PYTHONPATH="$PWD/src" PYTHONDONTWRITEBYTECODE=1
py=/Users/jarvis/projects/the-crease/.venv/bin/python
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
