"""Generate per-line MP3 clips for Part 3 & Part 4 sets using Piper TTS.

Uses 4 open-source Piper neural voices (MIT/open licenses, free, no API key):
  - female #1: en_US-lessac-medium
  - female #2: en_US-amy-medium
  - male   #1: en_US-ryan-medium
  - male   #2: en_US-joe-medium

Encodes 64 kbps mono MP3s at `audio/p34/{set_id}_{line_idx}.mp3` and writes
`data/part34-audio.json`.

Usage:
    python scripts/generate_part34_mp3.py all
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PART34_JSON = ROOT / "data" / "part34.json"
AUDIO_MAP_JSON = ROOT / "data" / "part34-audio.json"
OUT_DIR = ROOT / "audio" / "p34"
MODEL_DIR = Path(tempfile.gettempdir()) / "piper-models"

VOICES = {
    "female": [
        ("en_US-lessac-medium", "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx"),
        ("en_US-amy-medium", "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/medium/en_US-amy-medium.onnx"),
    ],
    "male": [
        ("en_US-ryan-medium", "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/medium/en_US-ryan-medium.onnx"),
        ("en_US-joe-medium", "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/joe/medium/en_US-joe-medium.onnx"),
    ],
}


def find_ffmpeg() -> str:
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    import imageio_ffmpeg  # type: ignore

    return imageio_ffmpeg.get_ffmpeg_exe()


def ensure_voice(name: str, url: str):
    from piper.voice import PiperVoice  # type: ignore

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    onnx = MODEL_DIR / f"{name}.onnx"
    cfg = MODEL_DIR / f"{name}.onnx.json"
    if not onnx.exists():
        print(f"Downloading {name}.onnx ...")
        urllib.request.urlretrieve(url, onnx)
    if not cfg.exists():
        print(f"Downloading {name}.onnx.json ...")
        urllib.request.urlretrieve(f"{url}.json", cfg)
    return PiperVoice.load(str(onnx), config_path=str(cfg))


def synth_clip(voice, text: str, wav_path: Path) -> None:
    with wave.open(str(wav_path), "wb") as wf:
        voice.synthesize_wav(text, wf)


def main(args: list[str]) -> None:
    force = "--force" in args
    rest = [a for a in args if a != "--force"]

    ffmpeg = find_ffmpeg()
    loaded = {
        gender: [ensure_voice(name, url) for name, url in items]
        for gender, items in VOICES.items()
    }

    all_sets = json.loads(PART34_JSON.read_text(encoding="utf-8"))
    if not rest or rest == ["all"]:
        targets = all_sets
    else:
        wanted = set(rest)
        targets = [s for s in all_sets if s["id"] in wanted]

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    audio_map = json.loads(AUDIO_MAP_JSON.read_text(encoding="utf-8")) if AUDIO_MAP_JSON.exists() else {}

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        total_kb = 0.0
        generated = 0
        for s in targets:
            sid = s["id"]
            lines = s["lines"]
            existing = audio_map.get(sid, {}).get("files", [])
            if not force and len(existing) == len(lines) and all((ROOT / f).exists() for f in existing):
                continue

            # Assign distinct voices per speaker in this set
            counts = {"female": 0, "male": 0}
            sp_voices = []
            for sp in s.get("speakers", []):
                g = "male" if sp.get("gender") == "male" else "female"
                pool = loaded[g]
                sp_voices.append(pool[counts[g] % len(pool)])
                counts[g] += 1
            if not sp_voices:
                sp_voices = [loaded["female"][0]]

            files = []
            s_kb = 0.0
            for idx, ln in enumerate(lines):
                voice = sp_voices[ln["s"]] if 0 <= ln["s"] < len(sp_voices) else sp_voices[0]
                wav = tmp_dir / f"{sid}_{idx}.wav"
                synth_clip(voice, ln["text"], wav)
                mp3 = OUT_DIR / f"{sid}_{idx}.mp3"
                subprocess.run(
                    [
                        ffmpeg,
                        "-y",
                        "-i", str(wav),
                        "-ac", "1",
                        "-ar", "22050",
                        "-b:a", "64k",
                        "-af", "apad=pad_dur=0.05",
                        str(mp3),
                    ],
                    check=True,
                    capture_output=True,
                )
                s_kb += mp3.stat().st_size / 1024
                files.append(f"audio/p34/{sid}_{idx}.mp3")
            total_kb += s_kb
            generated += 1
            audio_map[sid] = {"files": files}
            if generated % 20 == 0 or generated <= 3:
                print(f"[{generated}] {sid} ({len(files)} clips, {s_kb:.1f} KB)")
                AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Done: {generated} sets, {total_kb:.1f} KB total.")


if __name__ == "__main__":
    main(sys.argv[1:])
