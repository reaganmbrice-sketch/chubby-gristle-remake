#!/usr/bin/env python3
"""
Chubby Gristle — Live Google Doc & Google Drive Art Sync (`tools/sync_art_doc.py`)
----------------------------------------------------------------------------------
Manages the bidirectional communication document between Antigravity and the
user's paid Gemini account via Google Docs (`gdocs`) and Google Drive (`gdrive`).

Subcommands:
  --generate-local   Generate the complete Markdown sync document locally
                     (`docs/CHUBBY_GRISTLE_ART_SYNC.md`) without requiring Drive auth.
  --init             Create Google Drive folders (`Chubby Gristle Assets/rom_references`,
                     `incoming`, `approved`), upload all 20 Amiga ROM reference PNGs,
                     and publish `Chubby Gristle Remake — Art & Change Sync` Google Doc.
  --pull             Read the live Google Doc for `[FROM: GEMINI]` / `[FROM: USER]`
                     updates, download new images from Drive `incoming/`, and run
                     `tools/ingest_assets.py`.
  --push NOTE        Append an `[FROM: ANTIGRAVITY]` status/change entry to the live
                     Google Doc (granular non-destructive `gdocs mutate append`).
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

from ingest_assets import MANIFEST_PATH, PROJECT_ROOT, build_full_asset_catalog, ingest_all

DOCS_DIR = PROJECT_ROOT / "docs"
LOCAL_SYNC_MD = DOCS_DIR / "CHUBBY_GRISTLE_ART_SYNC.md"
STATE_PATH = DOCS_DIR / "google_sync_state.json"
REF_ROOMS_DIR = PROJECT_ROOT / "rom_references" / "rooms"
INCOMING_DIR = PROJECT_ROOT / "assets_incoming"


import time


def run_cli(cmd: List[str], retries: int = 5) -> str:
    """Execute a gdocs/gdrive CLI command with exponential backoff on transient rate limits."""
    delay = 3.0
    for attempt in range(retries):
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode == 0:
            return res.stdout.strip()
        err = res.stderr.strip()
        if ("RATE_LIMIT_EXCEEDED" in err or "rateLimitExceeded" in err or "429" in err) and attempt < retries - 1:
            print(f"Rate limit hit on {cmd[0]} {cmd[2]}; retrying in {delay:.0f}s...", flush=True)
            time.sleep(delay)
            delay = min(30.0, delay * 2.0)
            continue
        raise RuntimeError(f"Command failed ({res.returncode}): {' '.join(cmd)}\n{err}")
    raise RuntimeError(f"Exhausted retries for: {' '.join(cmd)}")


def list_drive_items(parent_id: Optional[str] = None) -> List[Dict]:
    cmd = ["gdrive", "readonly", "ls"]
    if parent_id:
        cmd.append(parent_id)
    cmd.append("--json")
    raw = run_cli(cmd)
    if not raw:
        return []
    parsed = json.loads(raw)
    if isinstance(parsed, list):
        return parsed
    return parsed.get("files", parsed.get("items", []))


def ensure_drive_folder(name: str, parent_id: Optional[str] = None) -> str:
    """Reuse an existing Drive folder by exact name under parent_id, or create it."""
    if parent_id:
        existing = list_drive_items(parent_id)
    else:
        raw = run_cli(["gdrive", "readonly", "search", "--name-contains", name, "--type", "folder", "--json"])
        parsed = json.loads(raw) if raw else []
        existing = parsed if isinstance(parsed, list) else parsed.get("files", parsed.get("items", []))

    for item in existing:
        if item.get("name") == name and item.get("id"):
            return str(item["id"])

    cmd = ["gdrive", "mutate", "mkdir", name]
    if parent_id:
        cmd.extend(["--parent", parent_id])
    cmd.append("--json")
    out = run_cli(cmd)
    fid = extract_id_from_output(out)
    if not fid:
        raise RuntimeError(f"Could not parse Drive folder ID from: {out}")
    return fid


def extract_id_from_output(text: str) -> Optional[str]:
    """Parse a Google Drive/Docs ID from CLI output (JSON or plain text)."""
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            for k in ("id", "fileId", "documentId", "folderId"):
                if k in parsed and parsed[k]:
                    return str(parsed[k])
    except Exception:
        pass
    m = re.search(r"(?:/d/|/folders/|ID[:=]\s*)([A-Za-z0-9_-]{20,})", text)
    if m:
        return m.group(1)
    m2 = re.search(r"\b([A-Za-z0-9_-]{25,})\b", text)
    return m2.group(1) if m2 else None


def render_sync_markdown(
    manifest: Dict,
    drive_ref_links: Optional[Dict[str, str]] = None,
    extra_log_entry: Optional[str] = None,
) -> str:
    """Generate clean Google-Docs-ready Markdown (no LaTeX/Mermaid) for the shared art sync doc."""
    catalog = build_full_asset_catalog()
    assets_state = manifest.get("assets", {})
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    drive_ref_links = drive_ref_links or {}

    lines: List[str] = [
        "# Chubby Gristle Remake — Art & Change Sync",
        "",
        f"**Last Synced by Antigravity:** {now} · **Live Progress:** {manifest.get('syncedAssets', 0)} / {manifest.get('totalAssets', len(catalog))} HD Gemini assets live in-game.",
        "",
        "This live workspace bridges **Antigravity** (game engine, Amiga ROM extractor, and asset ingestion pipeline) with your **paid Gemini account** (`@Google Docs` and `@Google Drive`). Both platforms share this single document to track HD 2D British-comic artwork, exact sprite-sheet dimensions, alignment notes, and status updates without conflicting edits.",
        "",
        "> [!TIP]",
        "> **Quick Workflow:** Pick any `NEEDED` row below, paste its prompt into your paid Gemini account (attaching the linked 1988 Amiga ROM reference PNG for room backdrops), save the finished PNG into Google Drive folder **`Chubby Gristle Assets/incoming/`** named `<asset_id>.png`, mark its status **`READY_FOR_SYNC`**, and add a brief line in Section 3. Then ask Antigravity to sync!",
        "",
        "## 1. Style Bible & Technical Contract",
        "",
        "Every generated sprite and backdrop should share one cohesive visual identity inspired by classic 1980s British humorous comics (*Beano* / *Viz*) reimagined as a crisp HD 2D illustrated platformer. Consistent ink weights, lighting direction (warm top-left key light), and clean silhouette contrast keep Chubby and hazards immediately legible on mobile phone screens.",
        "",
        "- **Art Direction:** Crisp HD 2D British-comic cartoon with bold dark-brown/black ink outlines (`3–4 px`), vibrant cel-shading, warm nostalgic 1980s UK high-street palette, and expressive comedic character proportions.",
        "- **Room Backdrops (`room_00` – `room_19`):** Exact **`1024 × 640`** px (`16:10` matching the authentic `256 × 160` Amiga ROM playfield). Attach the matching `rom_references/room_XX.png` when prompting Gemini so floors, ledges, walls, and ladders align **1:1** with game collision.",
        "- **Character & Enemy Sprite Sheets:** Exact grid dimensions listed below, facing **right** (the engine mirrors left automatically). Output either a **transparent PNG** or a solid flat **`#FF00FF` magenta** background (`tools/ingest_assets.py` strips chroma-key with clean edge feathering automatically).",
        "- **Drop-Off Folder:** Upload finished images to **`Chubby Gristle Assets/incoming/<asset_id>.png`** (for example, `chubby_tier1.png` or `room_00.png`).",
        "",
        "## 2. Asset Registry & Copy-Paste Gemini Prompts",
        "",
        "The catalog below lists all 32 prioritized assets in the remake — Chubby's three weight-progression girth stages, seven British-comic enemy archetypes, the food icon atlas, title banner, and all 20 room backdrops extracted from your Amiga ROM. Every asset already has a built-in HD cartoon fallback in-game, so you can generate and drop assets in any order.",
        "",
        "| Asset ID | Category | Size & Grid | Status | Ready-to-Use Gemini Prompt |",
        "| --- | --- | --- | --- | --- |",
    ]

    for spec in catalog:
        aid = spec["id"]
        st = assets_state.get(aid, {}).get("status", "FALLBACK")
        doc_status = "SYNCED" if st == "SYNCED" else "NEEDED"
        w, h = spec["targetSize"]
        gc, gr = spec["grid"]
        grid_txt = f"{w}×{h} ({gc}×{gr} sheet)" if gc * gr > 1 else f"{w}×{h}"
        prompt_clean = spec["prompt"].replace("|", "/")
        lines.append(f"| `{aid}` | {spec['category']} | {grid_txt} | **{doc_status}** | {prompt_clean} |")

    lines.extend(
        [
            "",
            "Status legend: **NEEDED** (using HD fallback; ready for Gemini generation) · **READY_FOR_SYNC** (uploaded to `incoming/`, waiting for Antigravity pull) · **SYNCED** (processed into `public/assets/gemini/` and live in-game) · **REVISION_NEEDED** (alignment or framing tweak logged below).",
            "",
            "## 3. Shared Change Log (Antigravity ↔ Gemini)",
            "",
            "Both platforms record updates chronologically below using `[FROM: ANTIGRAVITY]`, `[FROM: GEMINI]`, or `[FROM: USER]` prefixes so design adjustments, alignment checks, and newly uploaded batches stay transparent across chats.",
            "",
            f"- **{now} `[FROM: ANTIGRAVITY]`:** Initialized the 20-screen Chubby Gristle remake from your 1988 Amiga ROM (`Chubby Gristle (Teque + Grandslam).adf`, ByteKiller decrunch verified with checksum `0x0`), extracted all 20 authentic `16×20` Amiga reference renders and 11 original PCM sound effects, and wired HD cartoon fallbacks for all {len(catalog)} assets.",
        ]
    )
    if extra_log_entry:
        lines.append(f"- **{now} `[FROM: ANTIGRAVITY]`:** {extra_log_entry}")

    lines.extend(
        [
            "",
            "## 4. Original 1988 Amiga ROM Reference Rooms",
            "",
            "Each screenshot below was decoded pixel-for-pixel from your attached Amiga ROM (`$43406` map bank, `$46700` 4-bitplane tiles, and `$4D24` 16-color Copperlist palette). Attach the corresponding room image when prompting Gemini to paint its HD cartoon backdrop so every platform, ladder, and doorway lines up accurately.",
            "",
            "| Room ID | Authentic 1988 Amiga Title | Theme | Reference Screenshot |",
            "| --- | --- | --- | --- |",
        ]
    )

    for spec in catalog:
        if spec["category"] != "backdrop":
            continue
        aid = spec["id"]
        rname = spec.get("roomName", aid)
        url = drive_ref_links.get(aid)
        link_cell = f"[{aid}.png]({url})" if url else f"`rom_references/rooms/{aid}.png`"
        lines.append(f"| `{aid}` | {rname} | backdrop | {link_cell} |")

    lines.append("")
    lines.append("After uploading a new batch to `Chubby Gristle Assets/incoming/`, simply tell Antigravity to pull the latest assets and sync the doc.")
    lines.append("")
    return "\n".join(lines)


def cmd_generate_local() -> int:
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    res = ingest_all(INCOMING_DIR)
    md = render_sync_markdown(res["manifest"])
    LOCAL_SYNC_MD.write_text(md, encoding="utf-8")
    print(f"Generated local art-sync document: {LOCAL_SYNC_MD} ({len(md)} chars)")
    return 0


def cmd_init_google() -> int:
    """Idempotently ensure Drive folders, upload missing ROM PNGs with pacing, and create the live Google Doc."""
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    res = ingest_all(INCOMING_DIR)

    # 1. Reuse or create folder structure in Google Drive
    root_id = ensure_drive_folder("Chubby Gristle Assets")
    ref_id = ensure_drive_folder("rom_references", root_id)
    inc_id = ensure_drive_folder("incoming", root_id)
    app_id = ensure_drive_folder("approved", root_id)

    # 2. Reuse already-uploaded ROM reference PNGs and upload only remaining ones
    existing_refs = {
        item["name"]: str(item["id"])
        for item in list_drive_items(ref_id)
        if item.get("name") and item.get("id")
    }
    drive_ref_links: Dict[str, str] = {}
    for png in sorted(REF_ROOMS_DIR.glob("room_*.png")):
        if png.name in existing_refs:
            fid = existing_refs[png.name]
        else:
            time.sleep(0.8)
            up_out = run_cli(["gdrive", "mutate", "upload", str(png), "--parent", ref_id, "--json"])
            fid = extract_id_from_output(up_out) or ""
        if fid:
            drive_ref_links[png.stem] = f"https://drive.google.com/file/d/{fid}/view"

    # 3. Render Markdown & import to Google Docs via native `gdocs mutate import-md`
    md = render_sync_markdown(res["manifest"], drive_ref_links=drive_ref_links)
    LOCAL_SYNC_MD.write_text(md, encoding="utf-8")

    # Check if doc already exists inside root_id so we never create duplicates
    doc_title = "Chubby Gristle Remake — Art & Change Sync"
    existing_root = list_drive_items(root_id)
    existing_doc = next((f for f in existing_root if f.get("name") == doc_title), None)
    if existing_doc and existing_doc.get("id"):
        doc_id = str(existing_doc["id"])
    else:
        doc_out = run_cli(
            [
                "gdocs",
                "mutate",
                "import-md",
                str(LOCAL_SYNC_MD),
                "--title",
                doc_title,
                "--folder",
                root_id,
                "--auto-fit-tables",
                "--pageless",
                "--polish-layout",
                "--json",
            ]
        )
        doc_id = extract_id_from_output(doc_out)

    doc_url = f"https://docs.google.com/document/d/{doc_id}/edit" if doc_id else None

    state = {
        "docId": doc_id,
        "docUrl": doc_url,
        "driveFolderId": root_id,
        "driveFolderUrl": f"https://drive.google.com/drive/folders/{root_id}",
        "romReferencesFolderId": ref_id,
        "incomingFolderId": inc_id,
        "incomingFolderUrl": f"https://drive.google.com/drive/folders/{inc_id}",
        "approvedFolderId": app_id,
        "refLinks": drive_ref_links,
        "initializedAt": datetime.now(timezone.utc).isoformat(),
    }
    STATE_PATH.write_text(json.dumps(state, indent=2), encoding="utf-8")

    # Save doc link into public/assets/manifest.json so the in-game UI links straight to it
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    manifest["googleDoc"] = {"docId": doc_id, "docUrl": doc_url, "driveFolderId": root_id}
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    print(f"Live Google Doc created: {doc_url}")
    print(f"Google Drive Folder: https://drive.google.com/drive/folders/{root_id}")
    print(f"Incoming Art Drop Folder: https://drive.google.com/drive/folders/{inc_id}")
    print(f"Uploaded {len(drive_ref_links)}/20 ROM reference screenshots.")
    return 0


def cmd_pull_google() -> int:
    """Pull incoming PNGs from Google Drive `incoming/`, read Doc change notes, and ingest into game."""
    if not STATE_PATH.exists():
        print("ERROR: Not initialized yet. Run `--init` after connecting Google Docs & Google Drive.", file=sys.stderr)
        return 1
    state = json.loads(STATE_PATH.read_text(encoding="utf-8"))
    inc_id = state["incomingFolderId"]
    doc_id = state["docId"]

    # List incoming Drive folder, deduplicate by filename keeping newest modifiedTime
    ls_out = run_cli(["gdrive", "readonly", "ls", inc_id, "--json"])
    raw_parsed = json.loads(ls_out)
    files = raw_parsed if isinstance(raw_parsed, list) else raw_parsed.get("files", raw_parsed.get("items", []))

    newest_by_name: Dict[str, Dict] = {}
    for f in files:
        name = f.get("name", "")
        fid = f.get("id")
        if not (fid and name.lower().endswith((".png", ".jpg", ".jpeg", ".webp"))):
            continue
        mtime = str(f.get("modifiedTime") or f.get("modified_time") or f.get("modified") or "")
        prev = newest_by_name.get(name)
        prev_mtime = str(prev.get("modifiedTime") or prev.get("modified_time") or prev.get("modified") or "") if prev else ""
        if prev is None or mtime >= prev_mtime:
            newest_by_name[name] = f

    pulled_revs: Dict[str, Dict[str, str]] = state.get("pulledRevisions", {})
    INCOMING_DIR.mkdir(parents=True, exist_ok=True)
    downloaded = []
    for name, f in sorted(newest_by_name.items()):
        fid = str(f["id"])
        mtime = str(f.get("modifiedTime") or f.get("modified_time") or f.get("modified") or "")
        dest = INCOMING_DIR / name
        cached = pulled_revs.get(name)
        if cached and cached.get("id") == fid and cached.get("modifiedTime") == mtime and dest.exists():
            continue
        run_cli(["gdrive", "readonly", "download", fid, "--out", str(dest)])
        pulled_revs[name] = {"id": fid, "modifiedTime": mtime}
        downloaded.append(name)

    state["pulledRevisions"] = pulled_revs
    STATE_PATH.write_text(json.dumps(state, indent=2), encoding="utf-8")

    # Read latest Change Log lines from the live Google Doc
    doc_text = run_cli(["gdocs", "readonly", "read", doc_id])
    gemini_notes = [ln.strip() for ln in doc_text.splitlines() if "[FROM: GEMINI]" in ln or "[FROM: USER]" in ln]

    res = ingest_all(INCOMING_DIR)
    print(f"Downloaded {len(downloaded)} new/updated image(s) from Drive incoming/: {downloaded}")
    print(f"Found {len(gemini_notes)} Gemini/User change log note(s) in Google Doc.")
    for note in gemini_notes[-5:]:
        print("  ", note)

    if downloaded:
        summary = f"Pulled & synced {len(downloaded)} updated asset(s) ({', '.join(downloaded)}). Total synced: {res['manifest']['syncedAssets']}/{res['manifest']['totalAssets']}."
        run_cli(["gdocs", "mutate", "append", doc_id, f"\n- {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} [FROM: ANTIGRAVITY]: {summary}\n"])
    return 0


def cmd_push_note(note: str) -> int:
    """Append a granular, non-destructive `[FROM: ANTIGRAVITY]` change-log entry to the live Google Doc."""
    if not STATE_PATH.exists():
        print("ERROR: Not initialized yet. Run `--init` first.", file=sys.stderr)
        return 1
    state = json.loads(STATE_PATH.read_text(encoding="utf-8"))
    doc_id = state["docId"]
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    run_cli(["gdocs", "mutate", "append", doc_id, f"\n- {ts} [FROM: ANTIGRAVITY]: {note}\n"])
    print(f"Appended change log note to Google Doc {doc_id}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Chubby Gristle Live Google Doc & Drive Art Sync")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--generate-local", action="store_true", help="Generate local Markdown sync spec & manifest")
    group.add_argument("--init", action="store_true", help="Initialize live Google Doc + Drive folders")
    group.add_argument("--pull", action="store_true", help="Pull new Gemini artwork from Drive & ingest")
    group.add_argument("--push", metavar="NOTE", help="Append an Antigravity change-log note to the live Doc")
    args = parser.parse_args()

    if args.generate_local:
        return cmd_generate_local()
    if args.init:
        return cmd_init_google()
    if args.pull:
        return cmd_pull_google()
    if args.push:
        return cmd_push_note(args.push)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
