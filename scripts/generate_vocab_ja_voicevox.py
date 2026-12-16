"""Generate Japanese meaning MP3 clips for vocab listening using local VOICEVOX Engine.

Requires VOICEVOX desktop app (or VOICEVOX Engine) running locally on
http://127.0.0.1:50021.

License note:
    VOICEVOX audio may be redistributed in apps with credit attribution
    (e.g. "VOICEVOX:四国めたん" or the chosen character's required credit).

Usage:
    # List available speakers
    python scripts/generate_vocab_ja_voicevox.py --list
    # Pilot (first 10 words, default speaker=2)
    python scripts/generate_vocab_ja_voicevox.py 10
    # Specify speaker ID
    python scripts/generate_vocab_ja_voicevox.py 10 --speaker 8
    # All missing words (differential)
    python scripts/generate_vocab_ja_voicevox.py all --speaker 2
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VOCAB_JSON = ROOT / "data" / "vocab.json"
AUDIO_MAP_JSON = ROOT / "data" / "vocab-audio.json"
OUT_DIR = ROOT / "audio" / "ja"
ENGINE_URL = "http://127.0.0.1:50021"


def find_ffmpeg() -> str:
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    import imageio_ffmpeg  # type: ignore

    return imageio_ffmpeg.get_ffmpeg_exe()


def clean_ja(text: str) -> str:
    s = str(text or "")
    s = re.sub(r"[〜~]", "", s)
    s = re.sub(r"[／/;；]", "、", s)
    return s.strip()


def api_json(method: str, path: str, body: bytes | None = None):
    req = urllib.request.Request(
        f"{ENGINE_URL}{path}",
        data=body,
        headers={"Content-Type": "application/json"} if body is not None else {},
        method=method,
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def synth_voicevox(text: str, speaker: int) -> bytes:
    q_url = f"/audio_query?text={urllib.parse.quote(text)}&speaker={speaker}"
    query = api_json("POST", q_url)
    s_req = urllib.request.Request(
        f"{ENGINE_URL}/synthesis?speaker={speaker}",
        data=json.dumps(query).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(s_req, timeout=30) as resp:
        return resp.read()


def list_speakers() -> None:
    speakers = api_json("GET", "/speakers")
    for sp in speakers:
        styles = ", ".join(f"{st['name']}={st['id']}" for st in sp.get("styles", []))
        print(f"{sp['name']}: {styles}")


def main(args: list[str]) -> None:
    if "--list" in args:
        list_speakers()
        return

    speaker = 29  # No.7（ノーマル）
    force = "--force" in args
    rest = []
    i = 0
    while i < len(args):
        if args[i] == "--speaker" and i + 1 < len(args):
            speaker = int(args[i + 1])
            i += 2
        elif args[i] == "--force":
            i += 1
        else:
            rest.append(args[i])
            i += 1

    ffmpeg = find_ffmpeg()
    all_words = json.loads(VOCAB_JSON.read_text(encoding="utf-8"))
    if not rest:
        targets = all_words[:10]
    elif len(rest) == 1 and rest[0] == "all":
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
            if not force and mp3.exists() and audio_map.get(wid, {}).get("ja"):
                continue
            ja_text = clean_ja(w.get("meaning", ""))
            if not ja_text:
                continue
            wav_bytes = synth_voicevox(ja_text, speaker)
            wav = tmp_dir / f"{wid}.wav"
            wav.write_bytes(wav_bytes)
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
            generated += 1
            entry = audio_map.get(wid, {})
            entry["ja"] = f"audio/ja/{wid}.mp3"
            audio_map[wid] = entry
            print(f"[{generated}] {wid} ({ja_text}) -> {mp3.name} ({kb:.1f} KB)")
            if generated % 50 == 0:
                AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Done: {generated} clips, {total_kb:.1f} KB total (speaker={speaker}).")


if __name__ == "__main__":
    main(sys.argv[1:])
