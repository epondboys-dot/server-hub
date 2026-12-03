#!/bin/bash
# Owner runs this as jarvis after installing Homebrew ffmpeg.
set -euo pipefail
[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 && "$(id -un)" == jarvis ]]
command -v ffmpeg >/dev/null
umask 077
root="$HOME/hub/mlx"
mkdir -p "$root/models"
python3 -m venv "$root/voice"
"$root/voice/bin/python" -m pip install mlx-whisper huggingface-hub
"$root/voice/bin/hf" download mlx-community/whisper-small-mlx --revision 45f3915923c7a79a5a5b5a7d909d39aeb0e5630e --local-dir "$root/models/whisper-small"
"$root/voice/bin/python" -m pip freeze > "$root/voice/requirements-installed.txt"
