#!/bin/bash
# Dec 15: Jarvis's speaking voice, Kokoro-82M (Apache-2.0) on MLX, fully local. Run once on the Mac mini from the admin
# account after `update`:  sudo -H -u jarvis bash /Users/jarvis/projects/server-hub/jarvis-mlx/setup-speech.sh
# Until this runs, spoken replies use the Mac's built-in British voice.
set -euo pipefail
[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 && "$(id -un)" == jarvis ]] || {
  echo 'Run on the Mac mini as jarvis: sudo -H -u jarvis bash /Users/jarvis/projects/server-hub/jarvis-mlx/setup-speech.sh' >&2; exit 1; }
export PATH="/opt/homebrew/opt/python@3.12/libexec/bin:/opt/homebrew/bin:/usr/bin:/bin"
command -v ffmpeg >/dev/null || { echo 'Install ffmpeg from the admin account with brew install ffmpeg.' >&2; exit 1; }
python3 -c 'import sys, platform; sys.exit(0 if (3,10) <= sys.version_info[:2] <= (3,12) and platform.machine()=="arm64" else 1)' || {
  echo 'Install native Python 3.12 from the admin account with brew install python@3.12.' >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
umask 077
root="$HOME/hub/mlx"
mkdir -p "$root/models"
python3 -m venv "$root/speech"
"$root/speech/bin/python" -m pip install --quiet --upgrade pip
# Dec 16: the voice agent may rerun this to repair voice. Reinstall the exact versions that worked before when known.
if [[ -s "$root/speech/requirements-installed.txt" ]]; then
  "$root/speech/bin/python" -m pip install --quiet -r "$root/speech/requirements-installed.txt"
else
  "$root/speech/bin/python" -m pip install --quiet 'kokoro-mlx==0.1.4' 'huggingface-hub>=1.0'
fi
# The English pronunciation step uses spaCy's small English model.
"$root/speech/bin/python" -m spacy download en_core_web_sm >/dev/null
# Pinned revision; weights and voices as safetensors only (no pickle files).
"$root/speech/bin/python" - "$root/models/kokoro-82m" <<'PY'
import sys
from huggingface_hub import snapshot_download
snapshot_download("mlx-community/Kokoro-82M-bf16", revision="a71e4d38b236d968966a2002c4c895dbd12b1c3c",
                  local_dir=sys.argv[1], allow_patterns=["config.json", "kokoro-v1_0.safetensors", "voices/*.safetensors"])
PY
"$root/speech/bin/python" -m pip freeze > "$root/speech/requirements-installed.txt"
test_wav="$root/speech/voice-test.wav"
printf 'Jarvis voice ready.' | HF_HUB_OFFLINE=1 "$root/speech/bin/python" "$here/../jarvis-bot/voice-speak.py" bm_george > "$test_wav"
size=$(wc -c < "$test_wav" | tr -d ' ')
rm -f "$test_wav"
[ "$size" -gt 10000 ] || { echo 'The voice test produced no audio. Send this output to Claude.' >&2; exit 1; }
echo 'Voice installed. In HQ: "voice on" for spoken replies, "say that" to hear the last answer, "voice george" (or lewis, daniel, emma) to change voices.'
