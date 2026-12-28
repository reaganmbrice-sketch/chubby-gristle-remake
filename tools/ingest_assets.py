#!/usr/bin/env python3
"""
Chubby Gristle — Gemini Asset Ingestion Pipeline (`tools/ingest_assets.py`)
--------------------------------------------------------------------------
Processes incoming HD 2D British-comic artwork generated via the user's paid
Gemini account (downloaded from Google Drive or placed in `assets_incoming/`):
  - Optionally removes solid chroma-key backgrounds (#FF00FF magenta or
    detected uniform corner background) for character/item/enemy sprites.
  - Validates & normalizes target dimensions (1024x640 for 16:10 room backdrops,
    512x512 4x4 grids for sprite sheets, 256x256 for food/item icons).
  - Writes optimized PNGs to `public/assets/gemini/` and regenerates
    `public/assets/manifest.json` so the game loads them live on refresh.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from PIL import Image

PROJECT_ROOT = Path("/home/antigravity/chubby-gristle-remake")
INCOMING_DIR = PROJECT_ROOT / "assets_incoming"
OUT_GEMINI_DIR = PROJECT_ROOT / "public" / "assets" / "gemini"
MANIFEST_PATH = PROJECT_ROOT / "public" / "assets" / "manifest.json"
WORLD_PATH = PROJECT_ROOT / "src" / "data" / "world.json"

# Canonical asset catalog with target dimensions, sheet grid, and Gemini prompts
STATIC_ASSET_SPECS: List[Dict] = [
    {
        "id": "chubby_tier1",
        "category": "character",
        "filename": "chubby_tier1.png",
        "targetSize": [512, 512],
        "grid": [4, 4],
        "fps": 10,
        "transparent": True,
        "prompt": (
            "HD 2D British-comic cartoon sprite sheet (4x4 grid, 16 frames, 512x512) of Chubby Gristle, "
            "a cheerful plump 1980s British car park attendant in a peaked cap, high-vis waistcoat, and striped shirt. "
            "Row 1: idle breathing (4 frames); Row 2: jaunty walk cycle facing right (4 frames); "
            "Row 3: jump & fall poses (4 frames); Row 4: ladder climb & happy munching (4 frames). "
            "Bold ink outlines, cel shading, solid flat #FF00FF magenta background, zero drop shadows."
        ),
    },
    {
        "id": "chubby_tier2",
        "category": "character",
        "filename": "chubby_tier2.png",
        "targetSize": [512, 512],
        "grid": [4, 4],
        "fps": 9,
        "transparent": True,
        "prompt": (
            "HD 2D British-comic cartoon sprite sheet (4x4 grid, 512x512) of Chubby Gristle — Stage 2 (Portly, ~1000 lbs): "
            "noticeably rounder belly bursting waistcoat buttons, rosy cheeks, same peaked cap and outfit as chubby_tier1. "
            "Row 1: idle; Row 2: waddling walk right; Row 3: bouncy jump; Row 4: climb & munch. "
            "Bold ink outlines, cel shading, solid flat #FF00FF magenta background."
        ),
    },
    {
        "id": "chubby_tier3",
        "category": "character",
        "filename": "chubby_tier3.png",
        "targetSize": [512, 512],
        "grid": [4, 4],
        "fps": 8,
        "transparent": True,
        "prompt": (
            "HD 2D British-comic cartoon sprite sheet (4x4 grid, 512x512) of Chubby Gristle — Stage 3 (Near One-Ton Giant!): "
            "comically gigantic round silhouette with tiny peaked cap perched on top and huge grin, same uniform colors. "
            "Row 1: idle; Row 2: triumphant heavy waddle right; Row 3: mighty belly-bounce jump; Row 4: climb & victory burp. "
            "Bold ink outlines, cel shading, solid flat #FF00FF magenta background."
        ),
    },
    {
        "id": "enemy_traffic_warden",
        "category": "enemy",
        "filename": "enemy_traffic_warden.png",
        "targetSize": [512, 256],
        "grid": [4, 2],
        "fps": 8,
        "transparent": True,
        "prompt": (
            "HD 2D British-comic cartoon sprite sheet (4x2 grid, 512x256) of a stern 1980s British traffic warden "
            "in dark navy uniform with yellow hatband waving a ticket pad angrily. Row 1: brisk march facing right (4 frames); "
            "Row 2: blowing whistle / writing ticket (4 frames). Bold ink outlines, flat #FF00FF magenta background."
        ),
    },
    {
        "id": "enemy_housewife",
        "category": "enemy",
        "filename": "enemy_housewife.png",
        "targetSize": [512, 256],
        "grid": [4, 2],
        "fps": 9,
        "transparent": True,
        "prompt": (
            "HD 2D British-comic cartoon sprite sheet (4x2 grid, 512x256) of a frantic 1980s British shopper/housewife "
            "with hair curlers, floral coat, and swinging handbag searching for her kids. Facing right, 4-frame dash + 4-frame fret. "
            "Bold ink outlines, cel shading, flat #FF00FF magenta background."
        ),
    },
    {
        "id": "enemy_bmx_kid",
        "category": "enemy",
        "filename": "enemy_bmx_kid.png",
        "targetSize": [512, 256],
        "grid": [4, 2],
        "fps": 10,
        "transparent": True,
        "prompt": (
            "HD 2D British-comic cartoon sprite sheet (4x2 grid, 512x256) of a cheeky 1980s kid tearing along on a bright red BMX bike, "
            "striped jumper, backwards cap, pulling wheelies facing right. Bold ink outlines, cel shading, flat #FF00FF magenta background."
        ),
    },
    {
        "id": "enemy_trolley",
        "category": "enemy",
        "filename": "enemy_trolley.png",
        "targetSize": [512, 256],
        "grid": [4, 2],
        "fps": 10,
        "transparent": True,
        "prompt": (
            "HD 2D British-comic cartoon sprite sheet (4x2 grid, 512x256) of a runaway supermarket shopping trolley "
            "overflowing with groceries and spinning caster wheels, facing right. Bold ink outlines, flat #FF00FF magenta background."
        ),
    },
    {
        "id": "enemy_waiter",
        "category": "enemy",
        "filename": "enemy_waiter.png",
        "targetSize": [512, 256],
        "grid": [4, 2],
        "fps": 8,
        "transparent": True,
        "prompt": (
            "HD 2D British-comic cartoon sprite sheet (4x2 grid, 512x256) of Greasy Joe's enthusiastic cafe waiter "
            "in a stained white apron holding a giant silver shovel heaped with fry-up food, facing right. Bold ink outlines, flat #FF00FF magenta background."
        ),
    },
    {
        "id": "enemy_crusher",
        "category": "enemy",
        "filename": "enemy_crusher.png",
        "targetSize": [512, 256],
        "grid": [4, 2],
        "fps": 8,
        "transparent": True,
        "prompt": (
            "HD 2D British-comic cartoon sprite sheet (4x2 grid, 512x256) of a chunky yellow-and-black hazard-striped "
            "scrapyard car-crusher claw / hydraulic press sparking with comic energy. Bold ink outlines, flat #FF00FF magenta background."
        ),
    },
    {
        "id": "enemy_sewer_rat",
        "category": "enemy",
        "filename": "enemy_sewer_rat.png",
        "targetSize": [512, 256],
        "grid": [4, 2],
        "fps": 10,
        "transparent": True,
        "prompt": (
            "HD 2D British-comic cartoon sprite sheet (4x2 grid, 512x256) of a mischievous scruffy British drain rat "
            "scurrying facing right with buck teeth and twitching whiskers. Bold ink outlines, flat #FF00FF magenta background."
        ),
    },
    {
        "id": "food_atlas",
        "category": "items",
        "filename": "food_atlas.png",
        "targetSize": [512, 512],
        "grid": [4, 2],
        "fps": 1,
        "transparent": True,
        "prompt": (
            "HD 2D British-comic cartoon icon sheet (4 columns x 2 rows, 512x512) of mouth-watering 1980s British grub: "
            "1. Golden Pork Pie, 2. Flaky Sausage Roll, 3. Pink Jam Doughnut, 4. Newspaper-wrapped Fish & Chips, "
            "5. Double Cheeseburger, 6. Frothy Pint of Stout, 7. Full English Fry-Up plate, 8. Custard Cake / Spotted Dick. "
            "Thick crisp ink outlines, vibrant glossy cartoon colors, solid #FF00FF magenta background."
        ),
    },
    {
        "id": "title_banner",
        "category": "ui",
        "filename": "title_banner.png",
        "targetSize": [1024, 512],
        "grid": [1, 1],
        "fps": 1,
        "transparent": False,
        "prompt": (
            "Vibrant HD 2D British-comic title illustration (1024x512, 2:1) for 'CHUBBY GRISTLE': "
            "a jolly larger-than-life 1980s British car park attendant holding a steaming steak pie and pint, "
            "standing proudly beside a brass weighing scale needle hitting '1 TON' in front of a comical UK high street "
            "with Sainsbellies, The Pose and Frown pub, and Greasy Joe's cafe. Beano/Viz cartoon energy, crisp ink lines."
        ),
    },
]


def build_full_asset_catalog() -> List[Dict]:
    """Combine static character/enemy/UI specs with all 20 room backdrop specs derived from world.json."""
    catalog = list(STATIC_ASSET_SPECS)
    if WORLD_PATH.exists():
        world = json.loads(WORLD_PATH.read_text(encoding="utf-8"))
        for room in world["rooms"]:
            rid = room["id"]
            catalog.append(
                {
                    "id": f"room_{rid:02d}",
                    "category": "backdrop",
                    "filename": f"room_{rid:02d}.png",
                    "targetSize": [1024, 640],
                    "grid": [1, 1],
                    "fps": 1,
                    "transparent": False,
                    "romReference": f"rom_references/rooms/room_{rid:02d}.png",
                    "roomName": room["name"],
                    "prompt": (
                        f"HD 2D British-comic illustrated platformer room backdrop (1024x640, exact 16:10 aspect) "
                        f"for Chubby Gristle Room {rid:02d}: '{room['name']}' (theme: {room['theme']}). "
                        f"{room['subtitle']} Match the exact floor, ledge, wall, and ladder positions from the "
                        f"attached original 1988 Amiga reference screenshot (room_{rid:02d}.png) so gameplay platforms align 1:1. "
                        f"Rich painted 1980s UK comic style, crisp outlines, atmospheric lighting, no player/enemy characters drawn."
                    ),
                }
            )
    return catalog


def remove_chroma_key(img: Image.Image) -> Image.Image:
    """
    If image has no meaningful alpha channel, strip solid #FF00FF magenta or
    uniform corner background cleanly into transparency.
    """
    rgba = img.convert("RGBA")
    alpha = rgba.getchannel("A")
    mn, _mx = alpha.getextrema()
    if mn < 250:
        return rgba  # Already transparent

    px = rgba.load()
    w, h = rgba.size
    corners = [px[0, 0][:3], px[w - 1, 0][:3], px[0, h - 1][:3], px[w - 1, h - 1][:3]]
    # Prefer magenta chroma-key if close to (255, 0, 255), otherwise use top-left corner if uniform
    key_rgb = (255, 0, 255)
    is_magenta = any(c[0] > 210 and c[1] < 60 and c[2] > 210 for c in corners)
    if not is_magenta:
        # Check if at least 3 corners match within tolerance 25
        c0 = corners[0]
        matches = sum(
            1
            for c in corners
            if abs(c[0] - c0[0]) + abs(c[1] - c0[1]) + abs(c[2] - c0[2]) < 45
        )
        if matches >= 3:
            key_rgb = c0
        else:
            return rgba

    kr, kg, kb = key_rgb
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            dist = abs(r - kr) + abs(g - kg) + abs(b - kb)
            # Also catch bright magenta/pink anti-aliased fringe where R & B strongly dominate G
            magenta_excess = min(r, b) - g
            if dist < 70 or (is_magenta and magenta_excess > 95 and g < 90):
                px[x, y] = (0, 0, 0, 0)
            elif dist < 130 or (is_magenta and magenta_excess > 45 and g < 120):
                # Despill magenta tint into crisp dark cartoon ink outline
                new_a = int(max(0, min(255, (dist - 70) / 60.0 * 255)))
                ink_r = min(r, g + 18)
                ink_b = min(b, g + 18)
                px[x, y] = (ink_r, g, ink_b, min(a, new_a))
            elif is_magenta and magenta_excess > 28 and r < 170 and b < 170:
                # Subtle despill on dark outline pixels adjacent to chroma-key
                px[x, y] = (min(r, g + 14), g, min(b, g + 14), a)
    return rgba


def ingest_all(incoming_dir: Path = INCOMING_DIR) -> Dict:
    """Scan incoming_dir for any matching asset files, process them, and emit public/assets/manifest.json."""
    catalog = build_full_asset_catalog()
    OUT_GEMINI_DIR.mkdir(parents=True, exist_ok=True)
    incoming_dir.mkdir(parents=True, exist_ok=True)

    existing_manifest: Dict = {}
    if MANIFEST_PATH.exists():
        try:
            existing_manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        except Exception:
            existing_manifest = {}

    manifest_assets: Dict[str, Dict] = {}
    synced_count = 0
    results: List[Dict] = []

    for spec in catalog:
        aid = spec["id"]
        target_w, target_h = spec["targetSize"]
        candidates = [
            incoming_dir / f"{aid}.png",
            incoming_dir / f"{aid}.webp",
            incoming_dir / f"{aid}.jpg",
            incoming_dir / f"{aid}.jpeg",
        ]
        found: Optional[Path] = next((p for p in candidates if p.exists()), None)
        out_path = OUT_GEMINI_DIR / f"{aid}.png"

        if found is not None:
            with Image.open(found) as im:
                orig_size = im.size
                proc = remove_chroma_key(im) if spec["transparent"] else im.convert("RGBA")
                if proc.size != (target_w, target_h):
                    proc = proc.resize((target_w, target_h), Image.Resampling.LANCZOS)
                proc.save(out_path, optimize=True)

            synced_count += 1
            entry = {
                "id": aid,
                "category": spec["category"],
                "status": "SYNCED",
                "url": f"/assets/gemini/{aid}.png",
                "width": target_w,
                "height": target_h,
                "grid": spec["grid"],
                "fps": spec["fps"],
                "sourceSize": list(orig_size),
                "updatedAt": datetime.now(timezone.utc).isoformat(),
            }
            manifest_assets[aid] = entry
            results.append({"id": aid, "status": "SYNCED", "note": f"Ingested {orig_size} -> {target_w}x{target_h}"})
        elif out_path.exists():
            prev = existing_manifest.get("assets", {}).get(aid, {})
            synced_count += 1
            manifest_assets[aid] = {
                "id": aid,
                "category": spec["category"],
                "status": "SYNCED",
                "url": f"/assets/gemini/{aid}.png",
                "width": target_w,
                "height": target_h,
                "grid": spec["grid"],
                "fps": spec["fps"],
                "updatedAt": prev.get("updatedAt", datetime.now(timezone.utc).isoformat()),
            }
            results.append({"id": aid, "status": "SYNCED", "note": "Retained previously synced asset"})
        else:
            manifest_assets[aid] = {
                "id": aid,
                "category": spec["category"],
                "status": "FALLBACK",
                "url": None,
                "width": target_w,
                "height": target_h,
                "grid": spec["grid"],
                "fps": spec["fps"],
                "updatedAt": None,
            }
            results.append({"id": aid, "status": "NEEDED", "note": "Using built-in HD cartoon fallback"})

    manifest = {
        "schemaVersion": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "totalAssets": len(catalog),
        "syncedAssets": synced_count,
        "fallbackAssets": len(catalog) - synced_count,
        "googleDoc": existing_manifest.get("googleDoc", {"docId": None, "docUrl": None, "driveFolderId": None}),
        "assets": manifest_assets,
    }

    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Manifest updated: {synced_count}/{len(catalog)} Gemini HD assets synced ({len(catalog) - synced_count} using HD cartoon fallback)")
    return {"manifest": manifest, "results": results}


def main() -> int:
    parser = argparse.ArgumentParser(description="Ingest Gemini-generated HD assets into Chubby Gristle Remake.")
    parser.add_argument("--incoming", type=Path, default=INCOMING_DIR, help="Directory with incoming PNG/JPG assets")
    args = parser.parse_args()
    ingest_all(args.incoming)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
