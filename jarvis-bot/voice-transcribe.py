"""Transcribe one attachment or short dashboard question from stdin.

`--serve` keeps the Whisper model loaded for the voice agent (voice-worker.js): one JSON request per line on stdin
({"id", "audio": base64, "limit": seconds}), one JSON answer per line on stdout ({"id", "text"} or {"id", "error"}).
"""
import base64
import json
import os
from pathlib import Path
import subprocess
import sys

import mlx_whisper
import numpy as np

model = Path.home() / "hub/mlx/models/whisper-small"
MAX_AUDIO = 12 * 1024 * 1024


def decode(audio, limit):
    if not audio or len(audio) > MAX_AUDIO:
        raise ValueError("Attachment too large.")
    pcm = subprocess.run(
        ["ffmpeg", "-nostdin", "-loglevel", "error", "-protocol_whitelist", "pipe",
         "-i", "pipe:0", "-t", str(limit + 1), "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1"],
        input=audio, capture_output=True, check=True, timeout=30,
    ).stdout
    if not pcm or len(pcm) > limit * 16000 * 2:
        raise ValueError("Invalid voice note duration.")
    return np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0


def hear(samples):
    # Dec 16: a muted microphone sends silence, and Whisper can invent words ("Thank you.") from silence. Brain
    # requests can start work, so audio whose loudest 20 ms is below about -50 dB counts as empty.
    frames = samples[: len(samples) // 320 * 320].reshape(-1, 320)
    if not len(frames) or float(np.sqrt((frames ** 2).mean(axis=1)).max()) < 0.003:
        return ""
    # The prompt teaches Whisper the name it hears most ("Java's voice check" was "Jarvis voice check").
    result = mlx_whisper.transcribe(samples, path_or_hf_repo=str(model), verbose=None, fp16=True,
                                    initial_prompt="Jarvis,")
    return result["text"]


def limit_of(value, default):
    return value if isinstance(value, int) and 1 <= value <= 300 else default


def private_stdout(mode="w"):
    # Answers go to a private copy of stdout; anything a library prints lands on stderr instead.
    proto = os.fdopen(os.dup(1), mode, **({"buffering": 1} if mode == "w" else {}))
    os.dup2(2, 1)
    sys.stdout = sys.stderr
    return proto


def serve():
    proto = private_stdout()
    warm = (np.random.default_rng(0).standard_normal(16000) * 0.05).astype(np.float32)
    mlx_whisper.transcribe(warm, path_or_hf_repo=str(model), verbose=None, fp16=True)  # loads and caches the model
    print(json.dumps({"ready": True}), file=proto)
    for line in sys.stdin.buffer:
        request = {}
        try:
            request = json.loads(line)
            text = hear(decode(base64.b64decode(request["audio"], validate=True), limit_of(request.get("limit"), 300)))
            answer = {"id": request.get("id"), "text": text}
        except Exception as error:  # one bad request must not stop the worker
            answer = {"id": request.get("id") if isinstance(request, dict) else None, "error": str(error)[:200]}
        print(json.dumps(answer), file=proto)


def main():
    if not model.is_dir():
        sys.exit("Install the pinned local voice model first.")
    args = sys.argv[1:]
    if args == ["--serve"]:
        return serve()
    if args == ["--short"]:
        limit = 16
    elif len(args) == 2 and args[0] == "--limit" and args[1].isdigit() and 1 <= int(args[1]) <= 300:
        limit = int(args[1])
    else:
        limit = 300
    audio = sys.stdin.buffer.read(MAX_AUDIO + 1)
    proto = private_stdout()
    try:
        samples = decode(audio, limit)
    except ValueError as error:
        sys.exit(str(error))
    print(json.dumps({"text": hear(samples)}), file=proto)


if __name__ == "__main__":
    main()
