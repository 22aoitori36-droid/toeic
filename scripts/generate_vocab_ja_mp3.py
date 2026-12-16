"""Generate Japanese meaning MP3 clips for vocab listening using Kokoro ONNX.

Uses Kokoro-82M ONNX (Apache 2.0 license, free & redistributable, no API key)
with Japanese voice `jf_alpha` and `misaki` Japanese G2P, plus ffmpeg (via
imageio-ffmpeg or system PATH) to encode 48 kbps mono MP3s and write
`data/vocab-audio.json`.

Usage:
    python scripts/generate_vocab_ja_mp3.py 10
    python scripts/generate_vocab_ja_mp3.py v001 v002 v003
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VOCAB_JSON = ROOT / "data" / "vocab.json"
AUDIO_MAP_JSON = ROOT / "data" / "vocab-audio.json"
OUT_DIR = ROOT / "audio" / "ja"
MODEL_DIR = Path(tempfile.gettempdir()) / "kokoro-models"

MODEL_URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx"
VOICES_URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin"
VOICE_NAME = "jf_alpha"


def find_ffmpeg() -> str:
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    import imageio_ffmpeg  # type: ignore

    return imageio_ffmpeg.get_ffmpeg_exe()


def ensure_models() -> tuple[Path, Path]:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    onnx = MODEL_DIR / "kokoro-v1.0.onnx"
    voices = MODEL_DIR / "voices-v1.0.bin"
    if not onnx.exists():
        print("Downloading kokoro-v1.0.onnx ...")
        urllib.request.urlretrieve(MODEL_URL, onnx)
    if not voices.exists():
        print("Downloading voices-v1.0.bin ...")
        urllib.request.urlretrieve(VOICES_URL, voices)
    return onnx, voices


def clean_ja(text: str) -> str:
    s = str(text or "")
    s = re.sub(r"[〜~]", "", s)
    s = re.sub(r"[／/;；]", "、", s)
    s = re.sub(r"[()（）]", "", s)
    return s.strip()


def main(args: list[str]) -> None:
    import soundfile as sf  # type: ignore
    from kokoro_onnx import Kokoro  # type: ignore

    ffmpeg = find_ffmpeg()
    onnx, voices = ensure_models()
    kokoro = Kokoro(str(onnx), str(voices))

    all_words = json.loads(VOCAB_JSON.read_text(encoding="utf-8"))
    if not args:
        targets = all_words[:10]
    elif len(args) == 1 and args[0].isdigit():
        targets = all_words[: int(args[0])]
    else:
        wanted = set(args)
        targets = [w for w in all_words if w["id"] in wanted]

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    audio_map = json.loads(AUDIO_MAP_JSON.read_text(encoding="utf-8")) if AUDIO_MAP_JSON.exists() else {}

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        total_kb = 0.0
        for w in targets:
            wid = w["id"]
            ja_text = clean_ja(w.get("meaning", ""))
            samples, sr = kokoro.create(ja_text, voice=VOICE_NAME, speed=1.0, lang="ja")
            wav = tmp_dir / f"{wid}.wav"
            sf.write(str(wav), samples, sr)
            mp3 = OUT_DIR / f"{wid}.mp3"
            subprocess.run(
                [
                    ffmpeg,
                    "-y",
                    "-i", str(wav),
                    "-ac", "1",
                    "-ar", "24000",
                    "-b:a", "48k",
                    "-af", "apad=pad_dur=0.05",
                    str(mp3),
                ],
                check=True,
                capture_output=True,
            )
            kb = mp3.stat().st_size / 1024
            total_kb += kb
            print(f"Generated {wid} ({ja_text}) -> {mp3.name} ({kb:.1f} KB)")
            entry = audio_map.get(wid, {})
            entry["ja"] = f"audio/ja/{wid}.mp3"
            audio_map[wid] = entry

    AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {AUDIO_MAP_JSON.relative_to(ROOT)} (total {total_kb:.1f} KB)")


if __name__ == "__main__":
    main(sys.argv[1:])
