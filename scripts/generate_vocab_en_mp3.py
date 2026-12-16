"""Generate English word MP3 clips for vocab (flashcards, word list, listening) using Piper TTS.

Uses Piper TTS (open-source, MIT license; voice model: en_US-lessac-medium)
and ffmpeg (via imageio-ffmpeg or system PATH) to produce 48 kbps mono MP3s
at `audio/en/{id}.mp3` and update `data/vocab-audio.json` (`en` field).

Usage:
    python scripts/generate_vocab_en_mp3.py 1-2500
    python scripts/generate_vocab_en_mp3.py 2501-5000
    python scripts/generate_vocab_en_mp3.py all
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VOCAB_JSON = ROOT / "data" / "vocab.json"
AUDIO_MAP_JSON = ROOT / "data" / "vocab-audio.json"
OUT_DIR = ROOT / "audio" / "en"
MODEL_DIR = Path(tempfile.gettempdir()) / "piper-models"

VOICE_NAME = "en_US-lessac-medium"
MODEL_URL = f"https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/{VOICE_NAME}.onnx"
CONFIG_URL = f"{MODEL_URL}.json"


def find_ffmpeg() -> str:
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    import imageio_ffmpeg  # type: ignore

    return imageio_ffmpeg.get_ffmpeg_exe()


def ensure_model() -> tuple[Path, Path]:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    onnx = MODEL_DIR / f"{VOICE_NAME}.onnx"
    cfg = MODEL_DIR / f"{VOICE_NAME}.onnx.json"
    if not onnx.exists():
        urllib.request.urlretrieve(MODEL_URL, onnx)
    if not cfg.exists():
        urllib.request.urlretrieve(CONFIG_URL, cfg)
    return onnx, cfg


def synth_clip(voice, text: str, wav_path: Path) -> None:
    with wave.open(str(wav_path), "wb") as wf:
        voice.synthesize_wav(text, wf)


def main(args: list[str]) -> None:
    from piper.voice import PiperVoice  # type: ignore

    force = "--force" in args
    rest = [a for a in args if a != "--force"]

    ffmpeg = find_ffmpeg()
    onnx, cfg = ensure_model()
    voice = PiperVoice.load(str(onnx), config_path=str(cfg))

    all_words = json.loads(VOCAB_JSON.read_text(encoding="utf-8"))
    if not rest or rest == ["all"]:
        targets = all_words
    elif len(rest) == 1 and re.fullmatch(r"\d+-\d+", rest[0]):
        s_idx, e_idx = map(int, rest[0].split("-"))
        targets = all_words[max(0, s_idx - 1) : e_idx]
    elif len(rest) == 1 and rest[0].isdigit():
        targets = all_words[: int(rest[0])]
    else:
        wanted = set(rest)
        targets = [w for w in all_words if w["id"] in wanted]

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    audio_map = json.loads(AUDIO_MAP_JSON.read_text(encoding="utf-8")) if AUDIO_MAP_JSON.exists() else {}

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        total_kb = 0.0
        generated = 0
        for w in targets:
            wid = w["id"]
            mp3 = OUT_DIR / f"{wid}.mp3"
            if not force and mp3.exists() and audio_map.get(wid, {}).get("en"):
                continue
            wav = tmp_dir / f"{wid}.wav"
            synth_clip(voice, w["word"], wav)
            subprocess.run(
                [
                    ffmpeg,
                    "-y",
                    "-i", str(wav),
                    "-ac", "1",
                    "-ar", "22050",
                    "-b:a", "48k",
                    "-af", "apad=pad_dur=0.05",
                    str(mp3),
                ],
                check=True,
                capture_output=True,
            )
            total_kb += mp3.stat().st_size / 1024
            generated += 1
            entry = audio_map.get(wid, {})
            entry["en"] = f"audio/en/{wid}.mp3"
            audio_map[wid] = entry
            if generated % 250 == 0 or generated <= 3:
                print(f"[{generated}] {wid} ({w['word']}) -> {mp3.name} ({mp3.stat().st_size / 1024:.1f} KB)")
                AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Done: {generated} words, {total_kb:.1f} KB total.")


if __name__ == "__main__":
    main(sys.argv[1:])
