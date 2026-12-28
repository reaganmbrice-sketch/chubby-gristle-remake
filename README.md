# Chubby Gristle — HD Mobile Remake

A mobile-first **HTML5 / TypeScript PWA** remake of the 1988 Amiga platformer **Chubby Gristle** (Teque Software Development / Grandslam Entertainments), featuring:

- **Authentic 20-Screen World**: Room titles, exit connectivity, tile layouts, and 11 original 8-bit digitized Amiga PCM sound effects extracted directly from the 1988 Amiga floppy image.
- **32/32 HD 2D British-Comic Assets**: Expressive illustrated sprites, food atlas, title art, and 20 orthographic 2D room backdrops synced via a bidirectional Google Doc + Google Drive Gemini art pipeline.
- **Dual Physics Modes & Trainer**: Play in **Modern Mode** (coyote time, jump buffer, forgiving hitboxes) or **1988 Classic Mode**, plus the original Amiga **Trainer** (infinite lives) and an instant **1988 VIEW** ROM toggle.
- **Full Screen & Mobile Touch Controls**: Edge-to-edge full-screen play (`⛶` or `F`), ergonomic slide-across 4-way D-Pad or Floating Thumbstick, tactile `JUMP`/`USE` buttons, haptic feedback, plus Keyboard and Gamepad support.

## Local Development

```bash
npm install
npm run dev
```

## Build & Tests

```bash
npm test
npm run build
```

## Live Google Doc ↔ Gemini Art Sync

```bash
npm run sync-art:init   # Initialize Google Drive folders + live Google Doc
npm run sync-art:pull   # Pull newly uploaded Gemini PNGs & update manifest
```
