#!/usr/bin/env python3
"""
Validates extracted Chubby Gristle ROM data (`src/data/world.json`),
all 20 rendered ROM reference PNGs, and all 11 Amiga WAV sound effects.
"""

from __future__ import annotations

import json
import sys
import wave
from collections import deque
from pathlib import Path

from PIL import Image

PROJECT_ROOT = Path("/home/antigravity/chubby-gristle-remake")


def main() -> int:
    world_path = PROJECT_ROOT / "src" / "data" / "world.json"
    assert world_path.exists(), f"Missing {world_path}"
    world = json.loads(world_path.read_text(encoding="utf-8"))

    meta = world["meta"]
    assert meta["checksumRemainder"] == 0, "ByteKiller checksum remainder must be 0"
    assert meta["decrunchedBytes"] == 374016, f"Unexpected decrunched size: {meta['decrunchedBytes']}"
    assert meta["gridCols"] == 16 and meta["gridRows"] == 20

    rooms = world["rooms"]
    assert len(rooms) == 20, f"Expected 20 rooms, found {len(rooms)}"

    # Check every room grid & rendered reference PNG
    total_food_lbs = 0
    for r in rooms:
        rid = r["id"]
        col = r["collision"]
        assert len(col) == 20, f"Room {rid} collision rows != 20"
        assert all(len(row) == 16 for row in col), f"Room {rid} collision cols != 16"

        png = PROJECT_ROOT / "rom_references" / "rooms" / f"room_{rid:02d}.png"
        assert png.exists(), f"Missing ROM reference PNG: {png}"
        with Image.open(png) as im:
            assert im.size == (768, 480), f"Unexpected PNG size for room {rid}: {im.size}"

        # Exclude Room 19 victory banquet from reachability-weight budget
        if rid != 19:
            total_food_lbs += sum(f["lbs"] for f in r["foods"])

    # Verify BFS reachability from Room 0 across the playable world (rooms 0..18 excluding punishment room 11 & victory 19)
    visited = set()
    q = deque([0])
    while q:
        cur = q.popleft()
        if cur in visited:
            continue
        visited.add(cur)
        for nxt in rooms[cur]["exits"].values():
            if nxt is not None and nxt not in visited:
                q.append(nxt)

    expected_connected = set(range(19)) - {11}  # 11 = Blubber busters (one-way exit to room 1), 19 = Victory room
    missing = expected_connected - visited
    assert not missing, f"Unreachable rooms from Room 0: {sorted(missing)}"

    # Verify achievable weight >= 1 Ton (2240 lbs)
    start_lbs = meta["startWeightLbs"]
    target_lbs = meta["targetWeightLbs"]
    max_lbs = start_lbs + total_food_lbs
    assert max_lbs >= target_lbs, f"Not enough food ({max_lbs} lbs < {target_lbs} lbs)"

    # Verify all 11 WAV files
    audio_dir = PROJECT_ROOT / "public" / "assets" / "audio"
    assert len(world["audio"]) == 11, f"Expected 11 audio entries, got {len(world['audio'])}"
    for key, info in world["audio"].items():
        wav_path = audio_dir / info["file"]
        assert wav_path.exists(), f"Missing WAV: {wav_path}"
        with wave.open(str(wav_path), "rb") as wf:
            assert wf.getnchannels() == 1
            assert wf.getsampwidth() == 1
            assert wf.getnframes() > 100

    print("ROM DATA VALIDATION PASSED!")
    print(f"  - Decrunched ROM: {meta['decrunchedBytes']} bytes (checksum=0x0)")
    print(f"  - Rooms validated: {len(rooms)} (20x16 tiles, 20 PNG reference renders)")
    print(f"  - Reachable exploration rooms from Room 0: {len(visited)}/18 main rooms (+Blubber busters & Victory)")
    print(f"  - Achievable weight: {start_lbs} + {total_food_lbs} = {max_lbs} lbs (Target: {target_lbs} lbs / 1 Ton)")
    print(f"  - Original Amiga PCM WAVs: {len(world['audio'])} verified")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
