"""Generate Japanese meaning MP3 clips for vocab listening using Azure Speech (Free F0).

Reads credentials ONLY from environment variables (never stored in repo):
    AZURE_SPEECH_KEY     - Azure Speech resource key (use Free F0 tier!)
    AZURE_SPEECH_REGION  - e.g. japaneast

Voice: ja-JP-NanamiNeural (audio-24khz-48kbitrate-mono-mp3)

Usage:
    # Pilot (first 10 words)
    python scripts/generate_vocab_ja_mp3.py 10
    # Specific IDs
    python scripts/generate_vocab_ja_mp3.py v001 v002 v003
    # All missing words (differential; skips already generated)
    python scripts/generate_vocab_ja_mp3.py all
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
VOCAB_JSON = ROOT / "data" / "vocab.json"
AUDIO_MAP_JSON = ROOT / "data" / "vocab-audio.json"
OUT_DIR = ROOT / "audio" / "ja"

VOICE_NAME = "ja-JP-NanamiNeural"
OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3"
MAX_CHARS_PER_RUN = 450_000  # Safety guard well below Azure F0 500,000/month limit


def clean_ja(text: str) -> str:
    s = str(text or "")
    s = re.sub(r"[〜~]", "", s)
    s = re.sub(r"[／/;；]", "、", s)
    return s.strip()


def synth_azure(text: str, key: str, region: str) -> bytes:
    url = f"https://{region}.tts.speech.microsoft.com/cognitiveservices/v1"
    ssml = (
        "<speak version='1.0' xml:lang='ja-JP'>"
        f"<voice name='{VOICE_NAME}'>{escape(text)}</voice>"
        "</speak>"
    ).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=ssml,
        headers={
            "Ocp-Apim-Subscription-Key": key,
            "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": OUTPUT_FORMAT,
            "User-Agent": "qloop-english-generator",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.read()


def main(args: list[str]) -> None:
    key = os.environ.get("AZURE_SPEECH_KEY", "").strip()
    region = os.environ.get("AZURE_SPEECH_REGION", "").strip()
    if not key or not region:
        raise SystemExit(
            "Error: Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION environment variables first.\n"
            "Example (PowerShell):\n"
            '  $env:AZURE_SPEECH_KEY="your-key"; $env:AZURE_SPEECH_REGION="japaneast"; python scripts/generate_vocab_ja_mp3.py 10'
        )

    force = "--force" in args
    rest = [a for a in args if a != "--force"]

    all_words = json.loads(VOCAB_JSON.read_text(encoding="utf-8"))
    if not rest:
        targets = all_words[:10]
    elif len(rest) == 1 and rest[0] == "all":
        targets = all_words
    elif len(rest) == 1 and rest[0].isdigit():
        targets = all_words[: int(rest[0])]
    else:
        wanted = set(rest)
        targets = [w for w in all_words if w["id"] in wanted]

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    audio_map = json.loads(AUDIO_MAP_JSON.read_text(encoding="utf-8")) if AUDIO_MAP_JSON.exists() else {}

    chars_used = 0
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
        if chars_used + len(ja_text) > MAX_CHARS_PER_RUN:
            print(f"Safety cap reached ({chars_used} chars). Stopping.")
            break
        try:
            data = synth_azure(ja_text, key, region)
        except urllib.error.HTTPError as e:
            if e.code in (401, 403, 429):
                raise SystemExit(f"Azure Speech stopped with HTTP {e.code} (quota/auth). Saved progress so far.")
            raise
        mp3.write_bytes(data)
        kb = len(data) / 1024
        chars_used += len(ja_text)
        total_kb += kb
        generated += 1
        entry = audio_map.get(wid, {})
        entry["ja"] = f"audio/ja/{wid}.mp3"
        audio_map[wid] = entry
        print(f"[{generated}] {wid} ({ja_text}) -> {mp3.name} ({kb:.1f} KB)")
        # Save periodically in case of interruption
        if generated % 50 == 0:
            AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        # Free F0 allows 20 requests / min (~3.1s pacing for batch runs)
        if len(targets) > 15:
            time.sleep(3.1)

    AUDIO_MAP_JSON.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Done: {generated} clips, {chars_used} chars, {total_kb:.1f} KB total.")


if __name__ == "__main__":
    main(sys.argv[1:])
