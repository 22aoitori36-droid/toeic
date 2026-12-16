"""Generate per-segment MP3 clips for Part 2 response questions.

Uses Piper TTS (open-source, MIT license; voice model: en_US-lessac-medium)
and ffmpeg (via imageio-ffmpeg or system PATH) to produce 64 kbps mono MP3s
(one clip per segment: prompt, A, B, C) so Web Audio API can play each clip
from start to end with zero cutoff or boundary bleed.

Usage:
    python scripts/generate_part2_mp3.py l001 l002 l003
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
LISTENING_JSON = ROOT / "data" / "listening.json"
AUDIO_MAP_JSON = ROOT / "data" / "part2-audio.json"
OUT_DIR = ROOT / "audio" / "p2"
MODEL_DIR = Path(tempfile.gettempdir()) / "piper-models"

VOICE_NAME = "en_US-lessac-medium"
MODEL_URL = f"https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/{VOICE_NAME}.onnx"
CONFIG_URL = f"{MODEL_URL}.json"

LETTERS = "ABCD"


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


def synth_clip(voice, text: str, wav_path: Path) -> None:
    with wave.open(str(wav_path), "wb") as wf:
        voice.synthesize_wav(text, wf)


def main(ids: list[str]) -> None:
    from piper.voice import PiperVoice  # type: ignore

    ffmpeg = find_ffmpeg()
    onnx, cfg = ensure_model()
    voice = PiperVoice.load(str(onnx), config_path=str(cfg))

    all_items = json.loads(LISTENING_JSON.read_text(encoding="utf-8"))
    by_id = {item["id"]: item for item in all_items}

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    audio_map = json.loads(AUDIO_MAP_JSON.read_text(encoding="utf-8")) if AUDIO_MAP_JSON.exists() else {}

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        total_kb = 0.0
        for qid in ids:
            q = by_id.get(qid)
            if not q:
                raise SystemExit(f"Question ID not found: {qid}")
            texts = [q["script"]] + [f"{LETTERS[k]}. {c}" for k, c in enumerate(q["choices"])]
            files = []
            q_kb = 0.0
            for idx, text in enumerate(texts):
                wav = tmp_dir / f"{qid}_{idx}.wav"
                synth_clip(voice, text, wav)
                mp3 = OUT_DIR / f"{qid}_{idx}.mp3"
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
                kb = mp3.stat().st_size / 1024
                q_kb += kb
                files.append(f"audio/p2/{qid}_{idx}.mp3")
            total_kb += q_kb
            print(f"Generated {qid} (4 clips, {q_kb:.1f} KB total)")
            audio_map[qid] = {"voice": VOICE_NAME, "files": files}

    AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {AUDIO_MAP_JSON.relative_to(ROOT)} (total {total_kb:.1f} KB)")


if __name__ == "__main__":
    target_ids = sys.argv[1:] or ["l001", "l002", "l003"]
    main(target_ids)
