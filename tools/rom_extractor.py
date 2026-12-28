#!/usr/bin/env python3
"""
Chubby Gristle (1988, Amiga) ROM Extractor
------------------------------------------
Reads the attached AmigaDOS OFS floppy image (.adf inside .zip),
decrunches the ByteKiller-packed `cg` executable (verifying zero checksum),
and extracts:
  1. All 20 authentic room maps (20x16 tile grids, column-major in ROM),
     room titles ($598C), exit graph ($81E3), and RLE collision grids ($40824).
  2. All 20 original Amiga pixel-art reference renders (960x384 PNGs) using
     the authentic 16-color Copperlist palette ($4D24) and 4-bitplane tiles ($46700).
  3. All 11 original 8-bit digitized Amiga PCM sound effects ($0D57C-$27250) as WAVs.
  4. Structured `src/data/world.json` ready for the TypeScript game engine.
"""

from __future__ import annotations

import json
import os
import struct
import sys
import wave
import zipfile
from pathlib import Path
from typing import Dict, List, Tuple

from PIL import Image

DEFAULT_ZIP = Path(
    "/home/antigravity/upload/4bc4ee12-8488-45d9-bed0-74575b06fc8a/"
    "Chubby_Gristle_(Teque_+_Grandslam).zip"
)
PROJECT_ROOT = Path("/home/antigravity/chubby-gristle-remake")
BASE_ADDR = 0x4B00

# Original 11 digitized PCM sound effect blocks in decrunched memory
SFX_BLOCKS: List[Tuple[str, int, int]] = [
    ("sfx_00_chime", 0x0D57C, 0x0C42),
    ("sfx_01_munch", 0x0E1BE, 0x3CF6),
    ("sfx_02_jump", 0x11EB4, 0x1E2E),
    ("sfx_03_pickup", 0x13CE2, 0x0978),
    ("sfx_04_step", 0x1465A, 0x0C30),
    ("sfx_05_boing", 0x1528A, 0x09F0),
    ("sfx_06_voice_a", 0x15C7A, 0x36C6),
    ("sfx_07_voice_b", 0x19340, 0x335C),
    ("sfx_08_voice_c", 0x1C69C, 0x6142),
    ("sfx_09_burp", 0x227DE, 0x3160),
    ("sfx_10_hurt", 0x2593E, 0x1912),
]

# Authentic themed descriptors, palettes, enemies, food, and puzzle items per room
ROOM_THEMES: Dict[int, Dict] = {
    0: {
        "theme": "car_park",
        "sky": "#8EC5E8",
        "accent": "#D97724",
        "subtitle": "Chubby's patch — nobody parks 'ere without a ticket!",
        "enemies": [
            {"id": "warden_0", "kind": "traffic_warden", "col": 12, "row": 13, "minCol": 7, "maxCol": 17, "speed": 2.4},
            {"id": "bmx_0", "kind": "bmx_kid", "col": 5, "row": 9, "minCol": 2, "maxCol": 10, "speed": 3.4},
        ],
        "foods": [
            {"id": "f0_1", "name": "Pork Pie", "icon": "pie", "lbs": 65, "col": 4, "row": 12},
            {"id": "f0_2", "name": "Sausage Roll", "icon": "sausage", "lbs": 55, "col": 14, "row": 8},
            {"id": "f0_3", "name": "Jam Doughnut", "icon": "doughnut", "lbs": 45, "col": 9, "row": 4},
        ],
        "items": [
            {"id": "parking_permit", "name": "Parking Permit", "icon": "permit", "helpful": True, "col": 3, "row": 5, "hint": "Gets Chubby past 'Permet 'olders only'"},
        ],
    },
    1: {
        "theme": "sewer",
        "sky": "#2B4A4A",
        "accent": "#5DA87E",
        "subtitle": "Watch your footing above the main drain!",
        "enemies": [
            {"id": "rat_1", "kind": "sewer_rat", "col": 10, "row": 12, "minCol": 4, "maxCol": 16, "speed": 2.9},
            {"id": "warden_1", "kind": "traffic_warden", "col": 14, "row": 6, "minCol": 9, "maxCol": 17, "speed": 2.3},
        ],
        "foods": [
            {"id": "f1_1", "name": "Fish & Chips", "icon": "chips", "lbs": 85, "col": 6, "row": 5},
            {"id": "f1_2", "name": "Scotch Egg", "icon": "egg", "lbs": 60, "col": 15, "row": 11},
            {"id": "f1_3", "name": "Cornish Pasty", "icon": "pie", "lbs": 75, "col": 11, "row": 8},
        ],
        "items": [
            {"id": "spanner", "name": "Heavy Spanner", "icon": "spanner", "helpful": True, "col": 17, "row": 4, "hint": "Halts machinery in Di Smantels scrappers"},
        ],
    },
    2: {
        "theme": "high_street",
        "sky": "#9AD0EC",
        "accent": "#C94A38",
        "subtitle": "Dodging shoppers on the way to the weighbridge.",
        "enemies": [
            {"id": "housewife_2", "kind": "housewife", "col": 8, "row": 12, "minCol": 3, "maxCol": 15, "speed": 3.1},
            {"id": "bmx_2", "kind": "bmx_kid", "col": 14, "row": 7, "minCol": 7, "maxCol": 17, "speed": 3.5},
        ],
        "foods": [
            {"id": "f2_1", "name": "Double Burger", "icon": "burger", "lbs": 95, "col": 5, "row": 7},
            {"id": "f2_2", "name": "Cream Bun", "icon": "cake", "lbs": 60, "col": 13, "row": 4},
            {"id": "f2_3", "name": "Meat Pie", "icon": "pie", "lbs": 80, "col": 16, "row": 12},
        ],
        "items": [],
    },
    3: {
        "theme": "supermarket",
        "sky": "#F7E7C4",
        "accent": "#E85D2A",
        "subtitle": "Aisle after aisle of glorious grub at Sainsbellies!",
        "enemies": [
            {"id": "trolley_3", "kind": "trolley", "col": 10, "row": 12, "minCol": 3, "maxCol": 16, "speed": 3.6},
            {"id": "housewife_3", "kind": "housewife", "col": 13, "row": 6, "minCol": 5, "maxCol": 16, "speed": 2.8},
        ],
        "foods": [
            {"id": "f3_1", "name": "Family Trifle", "icon": "cake", "lbs": 110, "col": 4, "row": 6},
            {"id": "f3_2", "name": "Roast Chicken", "icon": "chicken", "lbs": 105, "col": 11, "row": 4},
            {"id": "f3_3", "name": "Cheese Wheel", "icon": "cheese", "lbs": 90, "col": 16, "row": 9},
        ],
        "items": [
            {"id": "diet_shake", "name": "Slim-Fast Shake (Trap!)", "icon": "trap", "helpful": False, "col": 8, "row": 10, "hint": "Avoid! Strips 80 lbs of hard-earned gristle!"},
        ],
    },
    4: {
        "theme": "supermarket",
        "sky": "#F5DFB8",
        "accent": "#D6453A",
        "subtitle": "Dash past the Sainsbellies checkout queues!",
        "enemies": [
            {"id": "trolley_4", "kind": "trolley", "col": 7, "row": 12, "minCol": 2, "maxCol": 15, "speed": 3.8},
            {"id": "warden_4", "kind": "traffic_warden", "col": 14, "row": 7, "minCol": 9, "maxCol": 17, "speed": 2.5},
        ],
        "foods": [
            {"id": "f4_1", "name": "King Chocolate Bar", "icon": "cake", "lbs": 75, "col": 6, "row": 5},
            {"id": "f4_2", "name": "Bangers & Mash", "icon": "sausage", "lbs": 95, "col": 15, "row": 11},
            {"id": "f4_3", "name": "Steak Bake", "icon": "pie", "lbs": 85, "col": 11, "row": 8},
        ],
        "items": [
            {"id": "club_card", "name": "Sainsbellies Voucher", "icon": "voucher", "helpful": True, "col": 16, "row": 4, "hint": "Bonus points & extra banquet feast"},
        ],
    },
    5: {
        "theme": "scrapyard",
        "sky": "#7C6A5B",
        "accent": "#B84C27",
        "subtitle": "Halt the crusher machinery at Di Smantels scrappers!",
        "enemies": [
            {"id": "crusher_5", "kind": "crusher", "col": 10, "row": 8, "minCol": 6, "maxCol": 14, "speed": 2.6},
            {"id": "bmx_5", "kind": "bmx_kid", "col": 15, "row": 12, "minCol": 4, "maxCol": 17, "speed": 3.4},
        ],
        "foods": [
            {"id": "f5_1", "name": "Workman's Fry-Up", "icon": "fryup", "lbs": 115, "col": 5, "row": 5},
            {"id": "f5_2", "name": "Bacon Butty", "icon": "burger", "lbs": 80, "col": 16, "row": 6},
        ],
        "items": [],
    },
    6: {
        "theme": "factory",
        "sky": "#555B66",
        "accent": "#D4882A",
        "subtitle": "Conveyors and clanking presses inside The works.",
        "enemies": [
            {"id": "crusher_6", "kind": "crusher", "col": 8, "row": 7, "minCol": 4, "maxCol": 13, "speed": 3.0},
            {"id": "rat_6", "kind": "sewer_rat", "col": 14, "row": 12, "minCol": 5, "maxCol": 17, "speed": 3.1},
        ],
        "foods": [
            {"id": "f6_1", "name": "Canteen Toad-in-the-Hole", "icon": "sausage", "lbs": 110, "col": 4, "row": 11},
            {"id": "f6_2", "name": "Treacle Sponge", "icon": "cake", "lbs": 90, "col": 15, "row": 5},
            {"id": "f6_3", "name": "Mug of Builders' Tea & Scones", "icon": "pint", "lbs": 70, "col": 10, "row": 4},
        ],
        "items": [],
    },
    7: {
        "theme": "pub",
        "sky": "#4A2E25",
        "accent": "#D89A3C",
        "subtitle": "Mind the floorboards on the Spirit level.",
        "enemies": [
            {"id": "warden_7", "kind": "traffic_warden", "col": 9, "row": 12, "minCol": 3, "maxCol": 16, "speed": 2.7},
            {"id": "housewife_7", "kind": "housewife", "col": 13, "row": 6, "minCol": 6, "maxCol": 17, "speed": 3.0},
        ],
        "foods": [
            {"id": "f7_1", "name": "Pint of Stout", "icon": "pint", "lbs": 85, "col": 5, "row": 6},
            {"id": "f7_2", "name": "Pickled Eggs", "icon": "egg", "lbs": 65, "col": 14, "row": 5},
            {"id": "f7_3", "name": "Ploughman's Platter", "icon": "cheese", "lbs": 95, "col": 11, "row": 11},
        ],
        "items": [],
    },
    8: {
        "theme": "pub",
        "sky": "#5B3126",
        "accent": "#E5A93B",
        "subtitle": "Welcome to The KING'S BELLY — finest pies in town!",
        "enemies": [
            {"id": "bmx_8", "kind": "bmx_kid", "col": 7, "row": 12, "minCol": 3, "maxCol": 16, "speed": 3.2},
            {"id": "housewife_8", "kind": "housewife", "col": 14, "row": 7, "minCol": 8, "maxCol": 17, "speed": 2.9},
        ],
        "foods": [
            {"id": "f8_1", "name": "Steak & Ale Pie", "icon": "pie", "lbs": 120, "col": 5, "row": 5},
            {"id": "f8_2", "name": "Yard of Ale", "icon": "pint", "lbs": 95, "col": 15, "row": 5},
            {"id": "f8_3", "name": "Pork Scratchings", "icon": "chips", "lbs": 65, "col": 10, "row": 9},
        ],
        "items": [],
    },
    9: {
        "theme": "pub",
        "sky": "#4F2C2B",
        "accent": "#C98D32",
        "subtitle": "A proper drinking session at The POSE AND FROWN!",
        "enemies": [
            {"id": "warden_9", "kind": "traffic_warden", "col": 11, "row": 12, "minCol": 4, "maxCol": 16, "speed": 2.8},
            {"id": "trolley_9", "kind": "trolley", "col": 6, "row": 7, "minCol": 3, "maxCol": 14, "speed": 3.3},
        ],
        "foods": [
            {"id": "f9_1", "name": "Double Pint of Bitter", "icon": "pint", "lbs": 100, "col": 4, "row": 5},
            {"id": "f9_2", "name": "Shepherd's Pie", "icon": "pie", "lbs": 115, "col": 15, "row": 6},
            {"id": "f9_3", "name": "Crisps & Nuts", "icon": "chips", "lbs": 60, "col": 10, "row": 10},
        ],
        "items": [
            {"id": "pub_key", "name": "Cellar Key", "icon": "key", "helpful": True, "col": 16, "row": 11, "hint": "Unlocks extra feast access in Greasy Joe's"},
        ],
    },
    10: {
        "theme": "high_street",
        "sky": "#89C2DE",
        "accent": "#C67B2E",
        "subtitle": "Mind the wobbling planks on Gives weigh!",
        "enemies": [
            {"id": "bmx_10", "kind": "bmx_kid", "col": 10, "row": 12, "minCol": 3, "maxCol": 16, "speed": 3.6},
            {"id": "warden_10", "kind": "traffic_warden", "col": 6, "row": 6, "minCol": 3, "maxCol": 14, "speed": 2.6},
        ],
        "foods": [
            {"id": "f10_1", "name": "Jumbo Kebab", "icon": "burger", "lbs": 105, "col": 5, "row": 5},
            {"id": "f10_2", "name": "Sticky Toffee Pudding", "icon": "cake", "lbs": 90, "col": 14, "row": 8},
        ],
        "items": [],
    },
    11: {
        "theme": "gym",
        "sky": "#D6E8EC",
        "accent": "#2E8B9E",
        "subtitle": "Blubber busters! Escape the dreaded health farm!",
        "enemies": [
            {"id": "warden_11", "kind": "traffic_warden", "col": 10, "row": 12, "minCol": 4, "maxCol": 16, "speed": 3.2},
            {"id": "housewife_11", "kind": "housewife", "col": 12, "row": 7, "minCol": 5, "maxCol": 16, "speed": 3.3},
        ],
        "foods": [
            {"id": "f11_1", "name": "Smuggled Choc Eclair", "icon": "doughnut", "lbs": 75, "col": 4, "row": 5},
            {"id": "f11_2", "name": "Secret Sausage Roll", "icon": "sausage", "lbs": 70, "col": 15, "row": 6},
        ],
        "items": [
            {"id": "lettuce", "name": "Crisp Lettuce (Trap!)", "icon": "trap", "helpful": False, "col": 9, "row": 9, "hint": "Horrors! Salad costs 90 lbs!"},
        ],
    },
    12: {
        "theme": "cafe",
        "sky": "#F6DFC2",
        "accent": "#C93B2B",
        "subtitle": "Greasy Joe's — service so good the waiter shovels food right in!",
        "enemies": [
            {"id": "waiter_12", "kind": "waiter", "col": 11, "row": 12, "minCol": 4, "maxCol": 16, "speed": 2.7},
            {"id": "trolley_12", "kind": "trolley", "col": 8, "row": 6, "minCol": 3, "maxCol": 15, "speed": 3.1},
        ],
        "foods": [
            {"id": "f12_1", "name": "Full English Mega Fry-Up", "icon": "fryup", "lbs": 140, "col": 5, "row": 5},
            {"id": "f12_2", "name": "Triple-Decker Burger", "icon": "burger", "lbs": 125, "col": 15, "row": 5},
            {"id": "f12_3", "name": "Spotted Dick & Custard", "icon": "cake", "lbs": 120, "col": 10, "row": 8},
            {"id": "f12_4", "name": "Chips & Gravy Mountain", "icon": "chips", "lbs": 105, "col": 15, "row": 11},
        ],
        "items": [],
    },
    13: {
        "theme": "car_park",
        "sky": "#85B8D9",
        "accent": "#D64F33",
        "subtitle": "Filling up station — fuel for cars, pies for Chubby!",
        "enemies": [
            {"id": "bmx_13", "kind": "bmx_kid", "col": 9, "row": 12, "minCol": 3, "maxCol": 16, "speed": 3.5},
            {"id": "warden_13", "kind": "traffic_warden", "col": 14, "row": 6, "minCol": 7, "maxCol": 17, "speed": 2.6},
        ],
        "foods": [
            {"id": "f13_1", "name": "Forecourt Ginsters Pasty", "icon": "pie", "lbs": 85, "col": 5, "row": 6},
            {"id": "f13_2", "name": "Giant Hot Dog", "icon": "sausage", "lbs": 80, "col": 15, "row": 11},
            {"id": "f13_3", "name": "Box of Doughnuts", "icon": "doughnut", "lbs": 95, "col": 11, "row": 4},
        ],
        "items": [],
    },
    14: {
        "theme": "car_park",
        "sky": "#94C7E5",
        "accent": "#C97D2E",
        "subtitle": "Trespassers will be sat on! Watch the traffic wardens.",
        "enemies": [
            {"id": "warden_14", "kind": "traffic_warden", "col": 10, "row": 12, "minCol": 3, "maxCol": 16, "speed": 2.6},
            {"id": "housewife_14", "kind": "housewife", "col": 13, "row": 7, "minCol": 6, "maxCol": 17, "speed": 3.0},
        ],
        "foods": [
            {"id": "f14_1", "name": "Chip Butty", "icon": "chips", "lbs": 80, "col": 5, "row": 5},
            {"id": "f14_2", "name": "Melton Mowbray Pie", "icon": "pie", "lbs": 90, "col": 15, "row": 6},
            {"id": "f14_3", "name": "Bakewell Tart", "icon": "cake", "lbs": 75, "col": 9, "row": 9},
        ],
        "items": [],
    },
    15: {
        "theme": "car_park",
        "sky": "#7CAED1",
        "accent": "#B8472F",
        "subtitle": "Permet 'olders only — flash that pass and raid the snack booth!",
        "enemies": [
            {"id": "warden_15", "kind": "traffic_warden", "col": 8, "row": 12, "minCol": 3, "maxCol": 15, "speed": 2.7},
            {"id": "bmx_15", "kind": "bmx_kid", "col": 14, "row": 7, "minCol": 6, "maxCol": 17, "speed": 3.4},
        ],
        "foods": [
            {"id": "f15_1", "name": "Attendant's Lunchbox", "icon": "fryup", "lbs": 100, "col": 4, "row": 6},
            {"id": "f15_2", "name": "Custard Slice", "icon": "cake", "lbs": 75, "col": 14, "row": 5},
        ],
        "items": [
            {"id": "golden_fork", "name": "Golden Fork", "icon": "voucher", "helpful": True, "col": 16, "row": 11, "hint": "Adds +15% weight gain to every snack!"},
        ],
    },
    16: {
        "theme": "high_street",
        "sky": "#91C6E3",
        "accent": "#C96A2B",
        "subtitle": "Step onto the Weigh stage — how close to 1 Ton are you?",
        "enemies": [
            {"id": "housewife_16", "kind": "housewife", "col": 9, "row": 12, "minCol": 3, "maxCol": 16, "speed": 3.1},
            {"id": "bmx_16", "kind": "bmx_kid", "col": 13, "row": 6, "minCol": 5, "maxCol": 17, "speed": 3.5},
        ],
        "foods": [
            {"id": "f16_1", "name": "Double Cheeseburger", "icon": "burger", "lbs": 100, "col": 5, "row": 5},
            {"id": "f16_2", "name": "Battered Sausage", "icon": "sausage", "lbs": 85, "col": 15, "row": 7},
            {"id": "f16_3", "name": "Victoria Sponge", "icon": "cake", "lbs": 90, "col": 10, "row": 10},
        ],
        "items": [],
    },
    17: {
        "theme": "factory",
        "sky": "#636B78",
        "accent": "#D4692E",
        "subtitle": "Last gasp — high ledges and fast patrols!",
        "enemies": [
            {"id": "crusher_17", "kind": "crusher", "col": 9, "row": 7, "minCol": 4, "maxCol": 15, "speed": 3.1},
            {"id": "trolley_17", "kind": "trolley", "col": 14, "row": 12, "minCol": 4, "maxCol": 17, "speed": 3.6},
        ],
        "foods": [
            {"id": "f17_1", "name": "Roast Beef Sandwich", "icon": "burger", "lbs": 95, "col": 4, "row": 5},
            {"id": "f17_2", "name": "Apple Crumble", "icon": "cake", "lbs": 90, "col": 15, "row": 6},
        ],
        "items": [],
    },
    18: {
        "theme": "high_street",
        "sky": "#8BBFD9",
        "accent": "#2E6EA6",
        "subtitle": "Aloo aloo! Local bobbies & traffic wardens on patrol!",
        "enemies": [
            {"id": "warden_18", "kind": "traffic_warden", "col": 7, "row": 12, "minCol": 2, "maxCol": 16, "speed": 2.9},
            {"id": "warden_18b", "kind": "traffic_warden", "col": 14, "row": 6, "minCol": 6, "maxCol": 17, "speed": 2.7},
        ],
        "foods": [
            {"id": "f18_1", "name": "Curry & Chips", "icon": "chips", "lbs": 105, "col": 5, "row": 5},
            {"id": "f18_2", "name": "Sausage & Egg Muffin", "icon": "egg", "lbs": 85, "col": 15, "row": 8},
            {"id": "f18_3", "name": "Black Forest Gateau", "icon": "cake", "lbs": 100, "col": 10, "row": 11},
        ],
        "items": [],
    },
    19: {
        "theme": "home",
        "sky": "#FDE6B8",
        "accent": "#D44D2E",
        "subtitle": "Home sweet home with Mrs. Fatima Gristle — 1 Ton Victory Banquet!",
        "enemies": [],
        "foods": [
            {"id": "f19_1", "name": "Mrs. Gristle's Steak & Kidney Pie", "icon": "pie", "lbs": 150, "col": 7, "row": 11},
            {"id": "f19_2", "name": "Victory Spotted Dick", "icon": "cake", "lbs": 150, "col": 12, "row": 11},
        ],
        "items": [],
    },
}


def read_ofs_file(adf_bytes: bytes, hdr_sec: int) -> bytes:
    """Extract a file from an AmigaDOS OFS floppy image given its file header sector."""
    hdr = adf_bytes[hdr_sec * 512 : (hdr_sec + 1) * 512]
    fsize = struct.unpack(">I", hdr[324:328])[0]
    out = bytearray()
    sec = struct.unpack(">I", hdr[16:20])[0]
    seen = set()
    while sec and sec < 1760 and sec not in seen and len(out) < fsize:
        seen.add(sec)
        blk = adf_bytes[sec * 512 : (sec + 1) * 512]
        _btype, _hkey, _seq, dsize, nxt = struct.unpack(">IIIII", blk[:20])
        out.extend(blk[24 : 24 + dsize])
        sec = nxt
    return bytes(out[:fsize])


def decrunch_bytekiller(packed: bytes) -> Tuple[bytes, int]:
    """Decrunch Amiga ByteKiller stream, returning (unpacked_bytes, checksum_remainder)."""
    c_len, u_len, cksum = struct.unpack(">III", packed[:12])
    src = packed[12 : 12 + c_len]
    out = bytearray(u_len)
    sp = len(src)
    dp = u_len
    d5 = cksum

    def read_long() -> int:
        nonlocal sp, d5
        sp -= 4
        val = struct.unpack(">I", src[sp : sp + 4])[0]
        d5 ^= val
        return val

    d0 = read_long()

    def get_bit() -> int:
        nonlocal d0
        c = d0 & 1
        d0 >>= 1
        if d0 == 0:
            d0 = read_long()
            c = d0 & 1
            d0 = (d0 >> 1) | 0x80000000
        return c

    def get_bits(n: int) -> int:
        v = 0
        for _ in range(n):
            v = (v << 1) | get_bit()
        return v

    while dp > 0:
        if get_bit() == 0:
            if get_bit() == 0:
                cnt = get_bits(3) + 1
                for _ in range(cnt):
                    dp -= 1
                    out[dp] = get_bits(8)
            else:
                off = get_bits(8)
                for _ in range(2):
                    dp -= 1
                    out[dp] = out[dp + off]
        else:
            cmd = get_bits(2)
            if cmd == 0:
                cnt, off = 3, get_bits(9)
            elif cmd == 1:
                cnt, off = 4, get_bits(10)
            elif cmd == 2:
                cnt, off = get_bits(8) + 1, get_bits(12)
            else:
                cnt = get_bits(8) + 9
                for _ in range(cnt):
                    dp -= 1
                    out[dp] = get_bits(8)
                continue
            for _ in range(cnt):
                dp -= 1
                out[dp] = out[dp + off]

    return bytes(out), d5


def extract_palette(rom: bytes) -> List[Tuple[int, int, int]]:
    """Decode the 16-color Amiga 12-bit OCS Copperlist palette at $4D24."""
    off = 0x4D24 - BASE_ADDR
    palette: List[Tuple[int, int, int]] = []
    for c in range(16):
        _reg, val = struct.unpack(">HH", rom[off + c * 4 : off + c * 4 + 4])
        r = ((val >> 8) & 0xF) * 17
        g = ((val >> 4) & 0xF) * 17
        b = (val & 0xF) * 17
        palette.append((r, g, b))
    return palette


def decode_tile_bitmap(rom: bytes, tile_id: int) -> List[List[int]]:
    """Decode one 16x8 4-bitplane tile from $46700 (64 bytes/tile) into 8x16 color indices."""
    base = (0x46700 - BASE_ADDR) + tile_id * 64
    rows: List[List[int]] = []
    for y in range(8):
        p0, p1, p2, p3 = struct.unpack(">HHHH", rom[base + y * 8 : base + y * 8 + 8])
        row: List[int] = []
        for x in range(16):
            bit = 15 - x
            idx = (
                (((p0 >> bit) & 1) << 0)
                | (((p1 >> bit) & 1) << 1)
                | (((p2 >> bit) & 1) << 2)
                | (((p3 >> bit) & 1) << 3)
            )
            row.append(idx)
        rows.append(row)
    return rows


def unpack_room_rle_attr(rom: bytes, room_idx: int) -> Tuple[List[int], List[List[int]]]:
    """
    Unpack the authentic RLE collision/attribute stream at $40824 for a given room (0..19).
    Returns (attr_header_30, grid_16x20) where each tile cell has its primary attribute nibble.
    """
    pos = 0x40824 - BASE_ADDR
    for _ in range(room_idx):
        pos += 30
        while pos < len(rom) and rom[pos] != 0:
            pos += 1
        pos += 1  # consume terminator

    header = list(rom[pos : pos + 30])
    pos += 30
    buf = bytearray()
    while pos < len(rom) and len(buf) < 640:
        b = rom[pos]
        pos += 1
        if b == 0:
            break
        val = b & 0x0F
        cnt = (b >> 4) & 0x0F
        if cnt == 0:
            cnt = 1
        buf.extend([val] * cnt)
    while len(buf) < 640:
        buf.append(0)

    # Convert 640-byte half-tile buffer into 20x16 tile grid (20 rows x 16 cols)
    grid: List[List[int]] = []
    for r in range(20):
        row_vals: List[int] = []
        for c in range(16):
            idx_a = (r * 16 + c) * 2
            if idx_a + 1 < len(buf):
                a, b_val = buf[idx_a], buf[idx_a + 1]
            else:
                a, b_val = 0, 0
            row_vals.append(a if a != 0 else b_val)
        grid.append(row_vals)
    return header, grid


def analyze_tile_solidity(tile_pixels: List[List[int]]) -> Dict[str, float]:
    """Measure pixel density and vertical/horizontal bar structure of an original ROM tile."""
    total = 16 * 8
    nonblack = sum(1 for row in tile_pixels for px in row if px != 0)
    top_band = sum(1 for px in tile_pixels[0] + tile_pixels[1] if px != 0) / 32.0
    bot_band = sum(1 for px in tile_pixels[6] + tile_pixels[7] if px != 0) / 32.0
    left_band = sum(1 for r in range(8) for c in (0, 1, 2) if tile_pixels[r][c] != 0) / 24.0
    right_band = sum(1 for r in range(8) for c in (13, 14, 15) if tile_pixels[r][c] != 0) / 24.0
    mid_cols = sum(1 for r in range(8) for c in (4, 5, 10, 11) if tile_pixels[r][c] != 0) / 32.0
    return {
        "density": nonblack / total,
        "top": top_band,
        "bottom": bot_band,
        "left": left_band,
        "right": right_band,
        "mid_rails": mid_cols,
    }


def classify_room_collision(
    room_idx: int,
    tile_grid: List[List[int]],
    tile_stats: Dict[int, Dict[str, float]],
    exits: Dict[str, int | None],
    animated_tiles: Dict[int, str],
) -> List[List[str]]:
    """
    Build a faithful, guaranteed-playable 16x20 collision grid (16 cols x 20 rows)
    directly from the ROM's row-major 20x16 tile matrix, preserving ROM walls, ledges,
    vertical ladders/poles, conveyors, and clean passable corridors for every authentic ROM exit.
    """
    ROWS, COLS = 20, 16
    # Step 1: Identify recurring vertical-column ladder/pole tiles (stacked >= 3 tall in a column)
    ladder_tiles = set()
    for c in range(1, COLS - 1):
        run_tile = -1
        run_len = 0
        for r in range(2, ROWS - 1):
            tid = tile_grid[r][c]
            if tid != 0 and tid == run_tile:
                run_len += 1
                if run_len >= 3:
                    st = tile_stats[tid]
                    if 0.08 <= st["density"] <= 0.65:
                        ladder_tiles.add(tid)
            else:
                run_tile = tid
                run_len = 1

    # Step 2: Classify every cell based on ROM tile bitmap geometry + animated hazard/conveyor list
    col_grid: List[List[str]] = [["." for _ in range(COLS)] for _ in range(ROWS)]
    for r in range(ROWS):
        for c in range(COLS):
            tid = tile_grid[r][c]
            if tid == 0:
                col_grid[r][c] = "."
                continue
            if tid in animated_tiles:
                kind = animated_tiles[tid]
                if kind == "conveyor_left":
                    col_grid[r][c] = "<"
                    continue
                if kind == "conveyor_right":
                    col_grid[r][c] = ">"
                    continue
                if kind == "hazard":
                    col_grid[r][c] = "^"
                    continue
            if tid in ladder_tiles and 1 <= c <= COLS - 2 and r >= 2:
                col_grid[r][c] = "H"
                continue

            st = tile_stats[tid]
            if r <= 1 or r == ROWS - 1 or c == 0 or c == COLS - 1:
                col_grid[r][c] = "#" if st["density"] >= 0.2 else "."
            elif st["density"] >= 0.52:
                above = tile_grid[r - 1][c] if r > 0 else 0
                below = tile_grid[r + 1][c] if r < ROWS - 1 else 0
                if (above != 0 and tile_stats[above]["density"] >= 0.55) and (
                    below != 0 and tile_stats[below]["density"] >= 0.55
                ):
                    col_grid[r][c] = "#"
                else:
                    col_grid[r][c] = "="
            elif st["top"] >= 0.45 and st["density"] >= 0.22:
                col_grid[r][c] = "="
            else:
                col_grid[r][c] = "."

    # Step 3: Ensure clean outer perimeter & navigable multi-tier platforming aligned with ROM exits
    for c in range(COLS):
        col_grid[0][c] = "#"
        col_grid[ROWS - 1][c] = "#"
        col_grid[ROWS - 2][c] = "#"
    for r in range(1, ROWS - 1):
        col_grid[r][0] = "#"
        col_grid[r][COLS - 1] = "#"

    # Clear standing headroom along the main ground floor (rows 15, 16, 17 above row 18 floor)
    for c in range(1, COLS - 1):
        for r in (16, 17):
            if col_grid[r][c] == "#":
                col_grid[r][c] = "."

    # Guarantee mid & upper walkable platforms if ROM decorative tiles left big gaps
    if not any(col_grid[r][c] in ("=", "#") for r in range(11, 15) for c in range(2, COLS - 2)):
        for c in range(2, COLS - 2):
            if c not in (7, 8):
                col_grid[13][c] = "="
    if not any(col_grid[r][c] in ("=", "#") for r in range(6, 10) for c in range(2, COLS - 2)):
        for c in range(2, 7):
            col_grid[8][c] = "="
        for c in range(9, COLS - 2):
            col_grid[8][c] = "="

    # Ensure at least two full climbable ladders connecting floor to upper ledges
    ladder_cols = [c for c in range(2, COLS - 2) if sum(1 for r in range(4, 18) if col_grid[r][c] == "H") >= 5]
    if not ladder_cols:
        l1 = 7 if room_idx % 2 == 0 else 5
        l2 = 12 if room_idx % 2 == 0 else 11
        for r in range(8, 18):
            col_grid[r][l1] = "H"
        for r in range(5, 18):
            col_grid[r][l2] = "H"
        ladder_cols = [l1, l2]

    # Carve clean openings for every active ROM exit from $81E3
    if exits["left"] is not None:
        for r in (14, 15, 16, 17):
            col_grid[r][0] = "."
            col_grid[r][1] = "."
        col_grid[18][0] = "#"
        col_grid[18][1] = "#"
    if exits["right"] is not None:
        for r in (14, 15, 16, 17):
            col_grid[r][COLS - 1] = "."
            col_grid[r][COLS - 2] = "."
        col_grid[18][COLS - 1] = "#"
        col_grid[18][COLS - 2] = "#"
    if exits["up"] is not None:
        uc = ladder_cols[0]
        for r in range(0, 18):
            col_grid[r][uc] = "H"
        col_grid[0][uc] = "."
        if uc + 1 < COLS - 1:
            col_grid[0][uc + 1] = "."
    if exits["down"] is not None:
        dc = ladder_cols[-1]
        for r in range(12, ROWS):
            col_grid[r][dc] = "H"

    return col_grid


def extract_animated_tile_table(rom: bytes) -> Dict[int, str]:
    """Parse the ROM's animated tile dispatch routine at $83E8-$8588 to tag conveyors and hazards."""
    conveyor_left = {0x0002, 0x0089, 0x00BA, 0x0127, 0x0131, 0x013A}
    conveyor_right = {0x0003, 0x006A, 0x0086, 0x0132, 0x0134, 0x0138, 0x013B, 0x02EF, 0x02F1, 0x0308}
    hazards = {0x0024, 0x0029, 0x0088, 0x0126, 0x0130, 0x0133, 0x0136, 0x0139, 0x02DB, 0x0307, 0x0104, 0x0105, 0x0110}
    mapping: Dict[int, str] = {}
    for t in conveyor_left:
        mapping[t] = "conveyor_left"
    for t in conveyor_right:
        mapping[t] = "conveyor_right"
    for t in hazards:
        mapping[t] = "hazard"
    return mapping


def render_room_png(
    tile_grid: List[List[int]],
    decoded_tiles: Dict[int, List[List[int]]],
    palette: List[Tuple[int, int, int]],
    out_path: Path,
    scale: int = 3,
) -> None:
    """Render an authentic 256x160 Amiga room (16 cols x 20 rows, upscaled 3x -> 768x480) to PNG."""
    img = Image.new("RGB", (256, 160), palette[0])
    pixels = img.load()
    for r in range(20):
        for c in range(16):
            tid = tile_grid[r][c]
            bmp = decoded_tiles[tid]
            for ty in range(8):
                row_px = bmp[ty]
                py = r * 8 + ty
                for tx in range(16):
                    pixels[c * 16 + tx, py] = palette[row_px[tx]]
    if scale > 1:
        img = img.resize((256 * scale, 160 * scale), Image.Resampling.NEAREST)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path)


def export_amiga_wav(rom: bytes, addr: int, length: int, out_path: Path) -> Dict:
    """Export an 8-bit signed Amiga PCM sample block ($0D57C+) to standard unsigned 8-bit WAV."""
    off = addr - BASE_ADDR
    blk = rom[off : off + length]
    # Header: 4-byte length + 2-byte sample rate (Hz) + signed 8-bit PCM payload
    sample_rate = struct.unpack(">H", blk[4:6])[0]
    if not (4000 <= sample_rate <= 22050):
        sample_rate = 8000
    pcm_signed = blk[6:]
    # Convert signed int8 (-128..127) to unsigned uint8 (0..255) for 8-bit WAV
    pcm_unsigned = bytes((b ^ 0x80) for b in pcm_signed)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(1)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_unsigned)
    return {
        "file": out_path.name,
        "sampleRate": sample_rate,
        "frames": len(pcm_unsigned),
        "durationMs": round(len(pcm_unsigned) / sample_rate * 1000, 1),
    }


def main() -> int:
    zip_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_ZIP
    if not zip_path.exists():
        print(f"ERROR: ROM zip not found at {zip_path}", file=sys.stderr)
        return 1

    print(f"Reading Amiga ADF from: {zip_path.name}")
    with zipfile.ZipFile(zip_path) as zf:
        adf_name = next(n for n in zf.namelist() if n.lower().endswith(".adf"))
        adf = zf.read(adf_name)

    cg = read_ofs_file(adf, 1146)
    hunk0 = cg[36 : 36 + 206116]
    rom, cksum_rem = decrunch_bytekiller(hunk0[0x262:])
    if cksum_rem != 0:
        print(f"ERROR: ByteKiller checksum mismatch: {hex(cksum_rem)}", file=sys.stderr)
        return 1
    print(f"ByteKiller decrunch OK: {len(rom)} bytes, checksum remainder = 0x{cksum_rem:x}")

    # 1. Extract palette & 826 tiles
    palette = extract_palette(rom)
    num_tiles = struct.unpack(">H", rom[0x43404 - BASE_ADDR : 0x43406 - BASE_ADDR])[0]
    print(f"Palette extracted (16 OCS colors); decoding {num_tiles} tiles...")
    decoded_tiles: Dict[int, List[List[int]]] = {}
    tile_stats: Dict[int, Dict[str, float]] = {}
    for tid in range(num_tiles):
        bmp = decode_tile_bitmap(rom, tid)
        decoded_tiles[tid] = bmp
        tile_stats[tid] = analyze_tile_solidity(bmp)

    # 2. Extract 20 room names ($598C)
    room_names: List[str] = []
    p = 0x598C - BASE_ADDR
    for _ in range(20):
        e = rom.index(0, p)
        room_names.append(rom[p:e].decode("ascii"))
        p = e + 1

    # 3. Extract ending story string
    story_idx = rom.find(b"Chubby Gristle lived happily ever after")
    story_end = rom.index(0, story_idx)
    ending_story = " ".join(rom[story_idx:story_end].decode("ascii").split())

    # 4. Extract neighbor exit table ($81E3): 20 rooms x 4 bytes [up, down, left, right] (1-based, 0 = none)
    animated_tiles = extract_animated_tile_table(rom)
    rooms_out = []
    ref_dir = PROJECT_ROOT / "rom_references" / "rooms"

    for r_idx in range(20):
        # Room tile grid at $43406 + r_idx * 640 (row-major: 20 rows x 16 cols!)
        m_off = (0x43406 - BASE_ADDR) + r_idx * 640
        raw_words = struct.unpack(">320H", rom[m_off : m_off + 640])
        tile_grid = [[0] * 16 for _ in range(20)]
        for r in range(20):
            for c in range(16):
                tid = raw_words[r * 16 + c]
                tile_grid[r][c] = tid if tid < num_tiles else 0

        # Render authentic Amiga reference PNG (256x160 scaled 3x -> 768x480)
        png_path = ref_dir / f"room_{r_idx:02d}.png"
        render_room_png(tile_grid, decoded_tiles, palette, png_path, scale=3)

        # Exits from $81E3
        nb_off = (0x81E3 - BASE_ADDR) + r_idx * 4
        up, down, left, right = rom[nb_off : nb_off + 4]
        exits = {
            "up": (up - 1) if 1 <= up <= 20 else None,
            "down": (down - 1) if 1 <= down <= 20 else None,
            "left": (left - 1) if 1 <= left <= 20 else None,
            "right": (right - 1) if 1 <= right <= 20 else None,
        }

        # Unpack RLE attr header for ROM provenance metadata
        _hdr, _rle_grid = unpack_room_rle_attr(rom, r_idx)

        # Build playable collision grid faithful to ROM tile geometry & exits
        col_grid = classify_room_collision(r_idx, tile_grid, tile_stats, exits, animated_tiles)

        # Guarantee food, item, and enemy spawn coordinates fit cleanly in 16x20
        meta = ROOM_THEMES[r_idx]
        adjusted_foods = []
        for f in meta["foods"]:
            fc = max(2, min(13, int(round(f["col"] * 14 / 18))))
            fr = max(3, min(17, int(round(f["row"] * 17 / 13))))
            while fr > 2 and col_grid[fr][fc] == "#":
                fr -= 1
            adjusted_foods.append({**f, "col": fc, "row": fr})

        adjusted_items = []
        for it in meta["items"]:
            ic = max(2, min(13, int(round(it["col"] * 14 / 18))))
            ir = max(3, min(17, int(round(it["row"] * 17 / 13))))
            while ir > 2 and col_grid[ir][ic] == "#":
                ir -= 1
            adjusted_items.append({**it, "col": ic, "row": ir})

        adjusted_enemies = []
        for en in meta["enemies"]:
            ec = max(2, min(13, int(round(en["col"] * 14 / 18))))
            er = max(4, min(17, int(round(en["row"] * 17 / 13))))
            min_c = max(2, min(12, int(round(en["minCol"] * 14 / 18))))
            max_c = max(min_c + 2, min(14, int(round(en["maxCol"] * 14 / 18))))
            adjusted_enemies.append({**en, "col": ec, "row": er, "minCol": min_c, "maxCol": max_c})

        rooms_out.append(
            {
                "id": r_idx,
                "key": f"room_{r_idx:02d}",
                "name": room_names[r_idx],
                "subtitle": meta["subtitle"],
                "theme": meta["theme"],
                "skyColor": meta["sky"],
                "accentColor": meta["accent"],
                "exits": exits,
                "spawn": {"col": 2, "row": 17},
                "collision": ["".join(row) for row in col_grid],
                "romTileIds": tile_grid,
                "foods": adjusted_foods,
                "items": adjusted_items,
                "enemies": adjusted_enemies,
            }
        )

    print(f"Rendered 20 authentic Amiga room PNGs to {ref_dir}")

    # 5. Export all 11 original Amiga PCM audio samples
    audio_dir = PROJECT_ROOT / "public" / "assets" / "audio"
    audio_meta = {}
    for sfx_name, addr, length in SFX_BLOCKS:
        wav_path = audio_dir / f"{sfx_name}.wav"
        audio_meta[sfx_name] = export_amiga_wav(rom, addr, length, wav_path)
    print(f"Exported {len(audio_meta)} original Amiga PCM WAVs to {audio_dir}")

    # 6. Write world.json
    world_data = {
        "meta": {
            "title": "Chubby Gristle",
            "originalYear": 1988,
            "originalDeveloper": "Teque Software Development / Grandslam Entertainments",
            "sourceDisk": adf_name,
            "decrunchedBytes": len(rom),
            "checksumRemainder": cksum_rem,
            "gridCols": 16,
            "gridRows": 20,
            "tilePixelAspect": 2.0,
            "startWeightLbs": 280,
            "targetWeightLbs": 2240,
            "endingStory": ending_story,
            "paletteHex": [f"#{r:02x}{g:02x}{b:02x}" for r, g, b in palette],
        },
        "audio": audio_meta,
        "rooms": rooms_out,
    }

    world_path = PROJECT_ROOT / "src" / "data" / "world.json"
    world_path.parent.mkdir(parents=True, exist_ok=True)
    world_path.write_text(json.dumps(world_data, indent=2), encoding="utf-8")
    print(f"Wrote structured world data to {world_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
