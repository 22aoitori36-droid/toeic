"""Generate per-segment MP3 clips for Mock Exam listening groups using Piper TTS.

Scans `data/mock*.json` (excluding `mock-index.json`) and generates 64 kbps mono
MP3 clips at `audio/mock/{first_q_id}_{idx}.mp3` using cached Piper neural voices:
  - female: en_US-lessac-medium
  - male:   en_US-ryan-medium (for Part 3 alternating speakers)

Writes `data/mock-audio.json`.

Usage:
    python scripts/generate_mock_mp3.py all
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
DATA_DIR = ROOT / "data"
AUDIO_MAP_JSON = DATA_DIR / "mock-audio.json"
OUT_DIR = ROOT / "audio" / "mock"
MODEL_DIR = Path(tempfile.gettempdir()) / "piper-models"

LETTERS = "ABCD"
VOICES = {
    "female": ("en_US-lessac-medium", "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx"),
    "male": ("en_US-ryan-medium", "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/medium/en_US-ryan-medium.onnx"),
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
        urllib.request.urlretrieve(url, onnx)
    if not cfg.exists():
        urllib.request.urlretrieve(f"{url}.json", cfg)
    return PiperVoice.load(str(onnx), config_path=str(cfg))


def synth_clip(voice, text: str, wav_path: Path) -> None:
    with wave.open(str(wav_path), "wb") as wf:
        voice.synthesize_wav(text, wf)


def main(args: list[str]) -> None:
    force = "--force" in args
    ffmpeg = find_ffmpeg()
    female = ensure_voice(*VOICES["female"])
    male = ensure_voice(*VOICES["male"])

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    audio_map = json.loads(AUDIO_MAP_JSON.read_text(encoding="utf-8")) if AUDIO_MAP_JSON.exists() else {}

    mock_files = sorted(p for p in DATA_DIR.glob("mock*.json") if p.name not in ("mock-index.json", "mock-audio.json"))
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        total_kb = 0.0
        generated = 0
        for mf in mock_files:
            exam = json.loads(mf.read_text(encoding="utf-8"))
            for g in exam.get("groups", []):
                part = g.get("part", 0)
                if part > 4:
                    continue
                gid = g["questions"][0]["id"]
                if part <= 2:
                    q = g["questions"][0]
                    clips = [(f"{LETTERS[k]}. {c['en']}", female) for k, c in enumerate(q["choices"])]
                    if part == 2:
                        clips.insert(0, (g["source"], female))
                elif part == 3:
                    parts = g["source"].split(" / ")
                    clips = [(txt, female if i % 2 == 0 else male) for i, txt in enumerate(parts)]
                else:
                    clips = [(g["source"], female)]

                existing = audio_map.get(gid, {}).get("files", [])
                if not force and len(existing) == len(clips) and all((ROOT / f).exists() for f in existing):
                    continue

                files = []
                g_kb = 0.0
                for idx, (text, voice) in enumerate(clips):
                    wav = tmp_dir / f"{gid}_{idx}.wav"
                    synth_clip(voice, text, wav)
                    mp3 = OUT_DIR / f"{gid}_{idx}.mp3"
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
                    g_kb += mp3.stat().st_size / 1024
                    files.append(f"audio/mock/{gid}_{idx}.mp3")
                total_kb += g_kb
                generated += 1
                audio_map[gid] = {"files": files}
                print(f"[{generated}] {gid} (Part {part}, {len(files)} clips, {g_kb:.1f} KB)")

    AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Done: {generated} groups, {total_kb:.1f} KB total.")


if __name__ == "__main__":
    main(sys.argv[1:])
