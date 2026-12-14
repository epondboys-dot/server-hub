"""Transcribe one attachment or short dashboard question from stdin."""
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
limit = 16 if sys.argv[1:] == ["--short"] else 300
pcm = subprocess.run(
    ["ffmpeg", "-nostdin", "-loglevel", "error", "-protocol_whitelist", "pipe",
     "-i", "pipe:0", "-t", str(limit + 1), "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1"],
    input=audio, capture_output=True, check=True, timeout=30,
).stdout
if not pcm or len(pcm) > limit * 16000 * 2:
    sys.exit("Invalid voice note duration.")
samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
result = mlx_whisper.transcribe(samples, path_or_hf_repo=str(model), verbose=None, fp16=True)
print(json.dumps({"text": result["text"]}))
