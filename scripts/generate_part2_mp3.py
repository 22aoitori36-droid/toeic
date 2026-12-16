"""Generate per-segment MP3 clips for Part 2 (response & talk) questions.

Uses Piper TTS (open-source, MIT license; voice model: en_US-lessac-medium)
and ffmpeg (via imageio-ffmpeg or system PATH) to produce 64 kbps mono MP3s
(one clip per segment) so Web Audio API can play each clip from start to end
with zero cutoff or boundary bleed.

Usage:
    python scripts/generate_part2_mp3.py all
    python scripts/generate_part2_mp3.py l001 l002 l003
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
LISTENING_JSON = ROOT / "data" / "listening.json"
AUDIO_MAP_JSON = ROOT / "data" / "part2-audio.json"
OUT_DIR = ROOT / "audio" / "p2"
MODEL_DIR = Path(tempfile.gettempdir()) / "piper-models"

VOICE_NAME = "en_US-lessac-medium"
MODEL_URL = f"https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/{VOICE_NAME}.onnx"
CONFIG_URL = f"{MODEL_URL}.json"

LETTERS = "ABCD"
ABBR = re.compile(r"\b(?:Mr|Mrs|Ms|Dr|St|Prof|a\.m|p\.m)\.$", re.IGNORECASE)
SENT_SPLIT = re.compile(r'([.?!]["\')]?)\s+(?=[A-Z0-9"\'(])')


def split_sentences(text: str) -> list[str]:
    s = str(text or "")
    def repl(m: re.Match[str]) -> str:
        prefix = s[: m.start() + len(m.group(1))]
        return m.group(0) if ABBR.search(prefix) else f"{m.group(1)}\n"
    return [line.strip() for line in SENT_SPLIT.sub(repl, s).split("\n") if line.strip()]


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


def main(args: list[str]) -> None:
    from piper.voice import PiperVoice  # type: ignore

    force = "--force" in args
    rest = [a for a in args if a != "--force"]

    ffmpeg = find_ffmpeg()
    onnx, cfg = ensure_model()
    voice = PiperVoice.load(str(onnx), config_path=str(cfg))

    all_items = json.loads(LISTENING_JSON.read_text(encoding="utf-8"))
    if not rest or rest == ["all"]:
        targets = all_items
    else:
        wanted = set(rest)
        targets = [q for q in all_items if q["id"] in wanted]

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    audio_map = json.loads(AUDIO_MAP_JSON.read_text(encoding="utf-8")) if AUDIO_MAP_JSON.exists() else {}

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        total_kb = 0.0
        generated = 0
        for q in targets:
            qid = q["id"]
            parts = split_sentences(q["script"]) if q.get("type") == "talk" else [q["script"]]
            texts = list(parts)
            if q.get("readChoices"):
                texts += [f"{LETTERS[k]}. {c}" for k, c in enumerate(q["choices"])]
            existing = audio_map.get(qid, {}).get("files", [])
            if not force and len(existing) == len(texts) and all((ROOT / f).exists() for f in existing):
                continue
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
                q_kb += mp3.stat().st_size / 1024
                files.append(f"audio/p2/{qid}_{idx}.mp3")
            total_kb += q_kb
            generated += 1
            audio_map[qid] = {"voice": VOICE_NAME, "files": files}
            if generated % 25 == 0 or generated <= 5:
                print(f"[{generated}] {qid} ({len(files)} clips, {q_kb:.1f} KB)")
                AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Done: {generated} questions, {total_kb:.1f} KB total.")


if __name__ == "__main__":
    main(sys.argv[1:])
