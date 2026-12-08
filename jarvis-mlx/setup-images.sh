#!/bin/bash
# Admin launches once. All packages, files and model downloads belong to jarvis.
set -euo pipefail
[[ $(uname -s) == Darwin && $(uname -m) == arm64 && $(id -u) == 0 ]]
sudo -H -u jarvis /bin/bash <<'INSTALL'
set -euo pipefail
umask 077
export PATH="/opt/homebrew/bin:/usr/bin:/bin"
root="$HOME/hub/mlx/images"
mkdir -p "$root"
cd "$root"
python3 -c 'import sys; assert sys.version_info >= (3,11)'
python3 -m venv venv
venv/bin/python -m pip install 'mflux==0.24.0' huggingface-hub
venv/bin/hf download mflux-community/flux-1-schnell-mflux-q4 --revision df1dada0a0e25bb8df6e1f7e4664959bf9ab86ce --local-dir schnell-q4
venv/bin/python -m pip freeze > installed.txt
export HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 HF_HUB_DISABLE_TELEMETRY=1
/usr/bin/time -l venv/bin/mflux-generate --model "$root/schnell-q4" --base-model schnell --width 768 --height 768 --steps 4 --prompt "A blue ceramic cup on a wooden table" --output "$root/check.png"
test -s "$root/check.png"
touch ready
INSTALL
