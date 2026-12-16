#!/bin/bash
# Owner runs this as jarvis after installing Homebrew ffmpeg.
set -euo pipefail
[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 && "$(id -un)" == jarvis ]]
export PATH="/opt/homebrew/opt/python@3.12/libexec/bin:/opt/homebrew/bin:/usr/bin:/bin"
command -v ffmpeg >/dev/null || { echo 'Install ffmpeg from the admin account with brew install ffmpeg.' >&2; exit 1; }
python3 -c 'import sys, platform; sys.exit(0 if sys.version_info >= (3,11) and platform.machine()=="arm64" else 1)' || {
  echo 'Install native Python from the admin account with brew install python@3.12.' >&2
  exit 1
}
umask 077
root="$HOME/hub/mlx"
mkdir -p "$root/models"
python3 -m venv "$root/voice"
# Dec 16: the voice agent may rerun this to repair voice. Reinstall the exact versions that worked before when known.
if [[ -s "$root/voice/requirements-installed.txt" ]]; then
  "$root/voice/bin/python" -m pip install --quiet -r "$root/voice/requirements-installed.txt"
else
  "$root/voice/bin/python" -m pip install mlx-whisper huggingface-hub
fi
"$root/voice/bin/hf" download mlx-community/whisper-small-mlx --revision 45f3915923c7a79a5a5b5a7d909d39aeb0e5630e --local-dir "$root/models/whisper-small"
"$root/voice/bin/python" -m pip freeze > "$root/voice/requirements-installed.txt"
