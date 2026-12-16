"""Speak one short reply from stdin with the pinned local Kokoro model. Writes 16-bit mono WAV to stdout, nothing else.

`--serve` keeps the model loaded for the voice agent (voice-worker.js): one JSON request per line on stdin
({"id", "text", "voice"}), one JSON answer per line on stdout ({"id", "wav": base64} or {"id", "error"}).
"""
import base64
import io
import json
import os
from pathlib import Path
import sys
import wave

import numpy as np
from kokoro_mlx import KokoroTTS

VOICES = {
    "bm_george", "bm_lewis", "bm_daniel", "bm_fable", "bf_emma", "bf_isabella", "bf_alice", "bf_lily",
    "am_michael", "am_adam", "am_eric", "am_liam", "am_onyx", "af_heart", "af_bella", "af_nicole", "af_sarah", "af_sky",
}
model = Path.home() / "hub/mlx/models/kokoro-82m"


def installed(voice):
    return voice in VOICES and (model / "voices" / f"{voice}.safetensors").is_file()


def render(tts, text, voice):
    if not installed(voice):
        raise ValueError("Install the pinned local speech model first.")
    if not text.strip() or len(text) > 2000:
        raise ValueError("Invalid text.")
    result = tts.generate(text, voice=voice, speed=1.0)
    audio = np.clip(np.asarray(result.audio, dtype=np.float32), -1.0, 1.0)
    if audio.size == 0:
        raise ValueError("No audio.")
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(int(result.sample_rate))
        w.writeframes((audio * 32767).astype("<i2").tobytes())
    return out.getvalue()


def private_stdout(mode="w"):
    # Answers go to a private copy of stdout; anything a library prints lands on stderr instead.
    proto = os.fdopen(os.dup(1), mode, **({"buffering": 1} if mode == "w" else {}))
    os.dup2(2, 1)
    sys.stdout = sys.stderr
    return proto


def serve():
    proto = private_stdout()
    tts = KokoroTTS.from_pretrained(model)
    render(tts, "Ready.", "bm_george")  # first generation loads the rest
    print(json.dumps({"ready": True}), file=proto)
    for line in sys.stdin.buffer:
        request = {}
        try:
            request = json.loads(line)
            wav = render(tts, str(request.get("text", "")), str(request.get("voice", "")))
            answer = {"id": request.get("id"), "wav": base64.b64encode(wav).decode()}
        except Exception as error:  # one bad request must not stop the worker
            answer = {"id": request.get("id") if isinstance(request, dict) else None, "error": str(error)[:200]}
        print(json.dumps(answer), file=proto)


def main():
    if sys.argv[1:] == ["--serve"]:
        return serve()
    voice = sys.argv[1] if len(sys.argv) == 2 else ""
    if not installed(voice):
        sys.exit("Install the pinned local speech model first.")
    text = sys.stdin.read(2001)
    if not text.strip() or len(text) > 2000:
        sys.exit("Invalid text.")
    proto = private_stdout("wb")
    try:
        wav = render(KokoroTTS.from_pretrained(model), text, voice)
    except ValueError as error:
        sys.exit(str(error))
    proto.write(wav)
    proto.flush()


if __name__ == "__main__":
    main()
