"""Generate pilot MP3 files and segment timestamps for Part 2 response questions.

Uses Piper TTS (open-source, MIT license; voice model: en_US-lessac-medium)
and ffmpeg (via imageio-ffmpeg or system PATH) to produce 64 kbps mono MP3s
for the specified question IDs and write `data/part2-audio.json`.

Usage:
    python scripts/generate_part2_mp3.py l001 l002 l003
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LISTENING_JSON = ROOT / "data" / "listening.json"
AUDIO_MAP_JSON = ROOT / "data" / "part2-audio.json"
OUT_DIR = ROOT / "audio" / "p2"
MODEL_DIR = Path(tempfile.gettempdir()) / "piper-models"

VOICE_NAME = "en_US-lessac-medium"
MODEL_URL = f"https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/{VOICE_NAME}.onnx"
CONFIG_URL = f"{MODEL_URL}.json"

LETTERS = "ABCD"
PAD_SEC = 0.40
TAIL_SEC = 0.08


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
        print(f"Downloading {VOICE_NAME}.onnx ...")
        urllib.request.urlretrieve(MODEL_URL, onnx)
    if not cfg.exists():
        print(f"Downloading {VOICE_NAME}.onnx.json ...")
        urllib.request.urlretrieve(CONFIG_URL, cfg)
    return onnx, cfg


def synth_clip(voice, text: str, wav_path: Path) -> float:
    with wave.open(str(wav_path), "wb") as wf:
        voice.synthesize_wav(text, wf)
    with wave.open(str(wav_path), "rb") as wf:
        return wf.getnframes() / wf.getframerate()


def write_silence(wav_path: Path, sample_rate: int, seconds: float) -> None:
    frames = int(sample_rate * seconds)
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(b"\x00\x00" * frames)


def main(ids: list[str]) -> None:
    from piper.voice import PiperVoice  # type: ignore

    ffmpeg = find_ffmpeg()
    onnx, cfg = ensure_model()
    voice = PiperVoice.load(str(onnx), config_path=str(cfg))
    sr = voice.config.sample_rate

    all_items = json.loads(LISTENING_JSON.read_text(encoding="utf-8"))
    by_id = {item["id"]: item for item in all_items}

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    audio_map = json.loads(AUDIO_MAP_JSON.read_text(encoding="utf-8")) if AUDIO_MAP_JSON.exists() else {}

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        sil = tmp_dir / "silence.wav"
        write_silence(sil, sr, PAD_SEC)

        for qid in ids:
            q = by_id.get(qid)
            if not q:
                raise SystemExit(f"Question ID not found: {qid}")
            texts = [q["script"]] + [f"{LETTERS[k]}. {c}" for k, c in enumerate(q["choices"])]
            concat_lines = []
            segments = []
            cursor = 0.0

            for idx, text in enumerate(texts):
                clip = tmp_dir / f"{qid}_{idx}.wav"
                dur = synth_clip(voice, text, clip)
                start = round(cursor, 3)
                end = round(cursor + dur + (TAIL_SEC if idx < len(texts) - 1 else 0.0), 3)
                segments.append({"start": start, "end": end})
                concat_lines.append(f"file '{clip.as_posix()}'")
                cursor += dur
                if idx < len(texts) - 1:
                    concat_lines.append(f"file '{sil.as_posix()}'")
                    cursor += PAD_SEC

            list_file = tmp_dir / f"{qid}.txt"
            list_file.write_text("\n".join(concat_lines), encoding="utf-8")
            mp3_path = OUT_DIR / f"{qid}.mp3"
            subprocess.run(
                [
                    ffmpeg,
                    "-y",
                    "-f", "concat",
                    "-safe", "0",
                    "-i", str(list_file),
                    "-ac", "1",
                    "-ar", "22050",
                    "-b:a", "64k",
                    "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
                    str(mp3_path),
                ],
                check=True,
                capture_output=True,
            )
            size_kb = mp3_path.stat().st_size / 1024
            print(f"Generated {mp3_path.relative_to(ROOT)} ({size_kb:.1f} KB, {cursor:.2f}s)")
            audio_map[qid] = {
                "file": f"audio/p2/{qid}.mp3",
                "voice": VOICE_NAME,
                "segments": segments,
            }

    AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {AUDIO_MAP_JSON.relative_to(ROOT)}")


if __name__ == "__main__":
    target_ids = sys.argv[1:] or ["l001", "l002", "l003"]
    main(target_ids)
