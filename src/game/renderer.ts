import type { AssetStore } from './assets';
import type { ChubbyGristleEngine } from './engine';
import {
  drawCartoonBackdrop,
  drawCartoonChubby,
  drawCartoonEnemy,
  drawCartoonFood,
  drawCartoonItem,
  drawCartoonTile,
} from './fallbackArt';
import { GRID_COLS, GRID_ROWS } from './physics';
import type { RoomData } from './types';

export const CANVAS_W = 1024;
export const CANVAS_H = 640;
export const TILE_W = CANVAS_W / GRID_COLS; // 64 px
export const TILE_H = CANVAS_H / GRID_ROWS; // 32 px

export class GameRenderer {
  private ctx: CanvasRenderingContext2D;
  private assets: AssetStore;

  constructor(canvas: HTMLCanvasElement, assets: AssetStore) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D Canvas context unavailable');
    this.ctx = ctx;
    this.assets = assets;
  }

  render(engine: ChubbyGristleEngine): void {
    const ctx = this.ctx;
    const room = engine.currentRoom;
    const t = engine.timeElapsed;
    const artLayer = engine.settings.artLayer;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // 1. Backdrop Layer: Original 1988 Amiga ROM render OR Synced Gemini HD Backdrop OR HD Cartoon Fallback
    const geminiBackdrop = this.assets.getGeminiAsset(room.key);
    const romBackdrop = artLayer === 'rom1988' ? this.assets.getRomRoomImage(room.id) : null;

    if (artLayer === 'rom1988' && romBackdrop) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(romBackdrop, 0, 0, CANVAS_W, CANVAS_H);
      ctx.imageSmoothingEnabled = true;
    } else if (geminiBackdrop) {
      ctx.drawImage(geminiBackdrop.image, 0, 0, CANVAS_W, CANVAS_H);
    } else {
      drawCartoonBackdrop(ctx, room, CANVAS_W, CANVAS_H, t);
    }

    // 2. Tile Geometry Layer:
    // - In HD fallback mode: draw full illustrated bricks, ledges, ladders, conveyors, hazards.
    // - Over a synced Gemini room backdrop: let painted walls shine through and draw crisp
    //   semi-translucent interactive ledges (=), ladders (H), conveyors (<, >), and hazards (^)
    //   so platform collision stays 100% readable even when backdrops are painted freehand.
    if (artLayer !== 'rom1988') {
      for (let r = 0; r < GRID_ROWS; r++) {
        const rowStr = room.collision[r];
        for (let c = 0; c < GRID_COLS; c++) {
          const ch = rowStr[c];
          if (ch === '.') continue;
          if (geminiBackdrop) {
            if (ch === '#') continue; // Let Gemini's painted walls & floor architecture shine
            ctx.save();
            ctx.globalAlpha = ch === 'H' ? 0.88 : 0.78;
            drawCartoonTile(ctx, ch, c * TILE_W, r * TILE_H, TILE_W, TILE_H, room, t);
            ctx.restore();
          } else {
            drawCartoonTile(ctx, ch, c * TILE_W, r * TILE_H, TILE_W, TILE_H, room, t);
          }
        }
      }
    }

    // 3. Exit Signposts so mobile players can see every room connection clearly
    this.drawExitMarkers(room, t);

    // 4. Optional Collision Alignment Overlay (great for verifying Gemini backdrop 1:1 fit!)
    if (artLayer === 'collision') {
      this.drawCollisionOverlay(room);
    }

    // 5. Food & Puzzle Items (prefer synced Gemini 4x2 food_atlas when available)
    const foodAtlas = this.assets.getGeminiAsset('food_atlas');
    for (const food of room.foods) {
      if (engine.eatenFoodIds.has(food.id)) continue;
      const fx = (food.col + 0.5) * TILE_W;
      const fy = (food.row + 0.5) * TILE_H;
      if (foodAtlas) {
        const [fc, fr] = this.getFoodAtlasCell(food.icon);
        const bob = Math.sin(t * 4 + food.col) * 4;
        ctx.save();
        ctx.fillStyle = 'rgba(255, 226, 122, 0.34)';
        ctx.beginPath();
        ctx.arc(fx, fy + bob, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        this.drawSpriteSheetFrame(foodAtlas.image, foodAtlas.entry.grid, fc, fr, fx, fy + 24 + bob, 50, 50, 1);
      } else {
        drawCartoonFood(ctx, food, fx, fy, t);
      }
    }
    for (const item of room.items) {
      if (engine.collectedItemIds.has(item.id)) continue;
      drawCartoonItem(ctx, item, (item.col + 0.5) * TILE_W, (item.row + 0.5) * TILE_H, t);
    }

    // 6. Enemies (uses synced Gemini enemy sprite sheet if present, else HD cartoon fallback)
    for (const en of engine.enemies) {
      const ex = en.x * TILE_W;
      const ey = en.y * TILE_H;
      const sheet = this.assets.getGeminiAsset(`enemy_${en.def.kind}`);
      if (sheet) {
        const animRow = en.def.kind === 'traffic_warden' && Math.floor(en.animTime / 4) % 3 === 2 ? 1 : 0;
        this.drawSpriteSheetFrame(
          sheet.image,
          sheet.entry.grid,
          en.halted ? 0 : Math.floor(en.animTime) % 4,
          animRow,
          ex,
          ey + 4,
          82,
          82,
          en.dir
        );
      } else {
        drawCartoonEnemy(ctx, en, ex, ey);
      }
    }

    // 7. Chubby Gristle (uses synced Gemini Chubby Tier 1/2/3 4x4 sheet if present, else HD cartoon fallback)
    const chubbyX = engine.player.x * TILE_W;
    const chubbyY = engine.player.y * TILE_H;
    const tier = engine.weightTier;
    const chubbySheet = this.assets.getGeminiAsset(`chubby_tier${tier}`);
    if (chubbySheet) {
      let row = 0;
      let col = Math.floor(engine.player.animTime) % 4;
      if (engine.player.munchTimer > 0) {
        row = 3;
        col = 2 + (Math.floor(engine.player.animTime * 2) % 2);
      } else if (engine.player.onLadder) {
        row = 3;
        col = Math.floor(engine.player.animTime) % 2;
      } else if (!engine.player.onGround) {
        row = 2;
        col = engine.player.vy < 0 ? 1 : 2;
      } else if (Math.abs(engine.player.vx) > 0.3) {
        row = 1;
      }

      const dw = (88 + (tier - 1) * 10) * engine.player.squashX;
      const dh = (88 + (tier - 1) * 6) * engine.player.squashY;
      ctx.save();
      if (engine.player.invulnTimer > 0 && Math.floor(engine.player.invulnTimer * 14) % 2 === 0) {
        ctx.globalAlpha = 0.55;
      }
      // Subtle contact shadow grounding Chubby on Gemini backdrops
      ctx.fillStyle = 'rgba(20, 16, 12, 0.3)';
      ctx.beginPath();
      ctx.ellipse(chubbyX, chubbyY, 22 + (tier - 1) * 4, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      this.drawSpriteSheetFrame(
        chubbySheet.image,
        chubbySheet.entry.grid,
        col,
        row,
        chubbyX,
        chubbyY + 4,
        dw,
        dh,
        engine.player.facing
      );
      ctx.restore();
    } else {
      drawCartoonChubby(ctx, engine.player, chubbyX, chubbyY, tier);
    }

    // 8. Floating Comic Speech / Score Popups
    for (const pop of engine.popups) {
      const alpha = Math.min(1, pop.life / (pop.maxLife * 0.4));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 18px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const px = Math.max(96, Math.min(CANVAS_W - 96, pop.x * TILE_W));
      const py = Math.max(36, pop.y * TILE_H);
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#211812';
      ctx.strokeText(pop.text, px, py);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, px, py);
      ctx.restore();
    }

    // 9. Damage Flash & Screen-Flick Wipe
    if (engine.screenFlashTimer > 0) {
      ctx.fillStyle = `rgba(218, 56, 38, ${engine.screenFlashTimer * 1.1})`;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }
    if (engine.transitionTimer > 0) {
      ctx.fillStyle = `rgba(18, 28, 22, ${engine.transitionTimer * 2.6})`;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }
  }

  private getFoodAtlasCell(icon: string): [number, number] {
    switch (icon) {
      case 'pie':
        return [0, 0];
      case 'sausage':
        return [1, 0];
      case 'doughnut':
        return [2, 0];
      case 'chips':
        return [3, 0];
      case 'burger':
        return [0, 1];
      case 'pint':
        return [1, 1];
      case 'fryup':
      case 'egg':
      case 'chicken':
      case 'cheese':
        return [2, 1];
      case 'cake':
      default:
        return [3, 1];
    }
  }

  private drawSpriteSheetFrame(
    img: HTMLImageElement,
    grid: [number, number],
    col: number,
    row: number,
    px: number,
    py: number,
    dw: number,
    dh: number,
    facing: 1 | -1
  ): void {
    const fw = img.width / grid[0];
    const fh = img.height / grid[1];
    this.ctx.save();
    this.ctx.translate(px, py);
    this.ctx.scale(facing, 1);
    this.ctx.drawImage(img, col * fw, row * fh, fw, fh, -dw / 2, -dh, dw, dh);
    this.ctx.restore();
  }

  private drawExitMarkers(room: RoomData, time: number): void {
    const ctx = this.ctx;
    const pulse = 0.65 + Math.sin(time * 5) * 0.25;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#F7D259';
    ctx.strokeStyle = '#211812';
    ctx.lineWidth = 3;
    ctx.font = '800 22px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (room.exits.left !== null) {
      ctx.strokeText('◀', 26, 16 * TILE_H);
      ctx.fillText('◀', 26, 16 * TILE_H);
    }
    if (room.exits.right !== null) {
      ctx.strokeText('▶', CANVAS_W - 26, 16 * TILE_H);
      ctx.fillText('▶', CANVAS_W - 26, 16 * TILE_H);
    }
    if (room.exits.up !== null) {
      ctx.strokeText('▲', CANVAS_W * 0.47, 26);
      ctx.fillText('▲', CANVAS_W * 0.47, 26);
    }
    if (room.exits.down !== null) {
      ctx.strokeText('▼', CANVAS_W * 0.72, CANVAS_H - 18);
      ctx.fillText('▼', CANVAS_W * 0.72, CANVAS_H - 18);
    }
    ctx.restore();
  }

  private drawCollisionOverlay(room: RoomData): void {
    const ctx = this.ctx;
    ctx.save();
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const ch = room.collision[r][c];
        if (ch === '.') continue;
        ctx.fillStyle =
          ch === '#'
            ? 'rgba(235, 76, 56, 0.35)'
            : ch === '='
              ? 'rgba(84, 214, 108, 0.38)'
              : ch === 'H'
                ? 'rgba(246, 206, 70, 0.42)'
                : 'rgba(90, 178, 245, 0.45)';
        ctx.fillRect(c * TILE_W, r * TILE_H, TILE_W, TILE_H);
        ctx.strokeStyle = 'rgba(255,255,255,0.4)';
        ctx.lineWidth = 1;
        ctx.strokeRect(c * TILE_W, r * TILE_H, TILE_W, TILE_H);
      }
    }
    ctx.restore();
  }
}
