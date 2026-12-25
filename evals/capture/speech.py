"""Generate synthetic voices locally. Inputs are fixed, never real recordings."""
import json
from pathlib import Path
import subprocess
import sys
import wave

from piper import PiperVoice, SynthesisConfig

voices = Path(sys.argv[1])
out = Path(".local/capture")
out.mkdir(exist_ok=True, parents=True)
for lang, rows in json.loads(Path(__file__).with_name("lines.json").read_text()).items():
    for i, (name, text) in enumerate(rows):
        dest = out / f"{lang}{i}"
        voice = PiperVoice.load(voices / (name + ".onnx"))
        with wave.open(str(dest) + ".wav", "wb") as file:
            voice.synthesize_wav(text, file, SynthesisConfig(noise_scale=0, noise_w_scale=0))
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(dest) + ".wav",
                        "-ar", "16000", "-ac", "1", "-f", "s16le", str(dest) + ".pcm"], check=True)
        print(dest, flush=True)
