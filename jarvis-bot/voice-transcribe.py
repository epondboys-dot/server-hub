"""Transcribe one Discord attachment supplied on stdin using installed local weights."""
import json
from pathlib import Path
import subprocess
import sys

import mlx_whisper
import numpy as np

model = Path.home() / "hub/mlx/models/whisper-small"
if not model.is_dir():
    sys.exit("Install the pinned local voice model first.")
audio = sys.stdin.buffer.read(12 * 1024 * 1024 + 1)
if len(audio) > 12 * 1024 * 1024:
    sys.exit("Attachment too large.")
# Decode up to one sample beyond five minutes to detect overlong notes.
pcm = subprocess.run(
    ["ffmpeg", "-nostdin", "-loglevel", "error", "-protocol_whitelist", "pipe",
     "-i", "pipe:0", "-t", "301", "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1"],
    input=audio, capture_output=True, check=True, timeout=30,
).stdout
if not pcm or len(pcm) > 300 * 16000 * 2:
    sys.exit("Voice notes must be between zero and five minutes.")
samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
result = mlx_whisper.transcribe(samples, path_or_hf_repo=str(model), verbose=None, fp16=True)
print(json.dumps({"text": result["text"]}))
