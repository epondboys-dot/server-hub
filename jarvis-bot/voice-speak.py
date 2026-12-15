"""Speak one short reply from stdin with the pinned local Kokoro model. Writes 16-bit mono WAV to stdout, nothing else."""
import io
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
voice = sys.argv[1] if len(sys.argv) == 2 else ""
if voice not in VOICES or not (model / "voices" / f"{voice}.safetensors").is_file():
    sys.exit("Install the pinned local speech model first.")
text = sys.stdin.read(2001)
if not text.strip() or len(text) > 2000:
    sys.exit("Invalid text.")
tts = KokoroTTS.from_pretrained(model)
result = tts.generate(text, voice=voice, speed=1.0)
audio = np.clip(np.asarray(result.audio, dtype=np.float32), -1.0, 1.0)
if audio.size == 0:
    sys.exit("No audio.")
out = io.BytesIO()
with wave.open(out, "wb") as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(int(result.sample_rate))
    w.writeframes((audio * 32767).astype("<i2").tobytes())
sys.stdout.buffer.write(out.getvalue())
