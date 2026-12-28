import type { ActiveEnemy, FoodDef, ItemDef, PlayerState, RoomData } from './types';

const INK = '#211812';

/** Draw a warm, expressive HD 2D British-comic room backdrop tailored to each of the 20 room themes. */
export function drawCartoonBackdrop(
  ctx: CanvasRenderingContext2D,
  room: RoomData,
  w: number,
  h: number,
  time: number
): void {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  switch (room.theme) {
    case 'car_park':
      grad.addColorStop(0, '#88C3E6');
      grad.addColorStop(0.65, '#C7E2EF');
      grad.addColorStop(1, '#9BA9AD');
      break;
    case 'sewer':
      grad.addColorStop(0, '#1D3332');
      grad.addColorStop(1, '#2C4D48');
      break;
    case 'supermarket':
      grad.addColorStop(0, '#FFF2D6');
      grad.addColorStop(1, '#F0D5A3');
      break;
    case 'pub':
      grad.addColorStop(0, '#492920');
      grad.addColorStop(1, '#6C3D2C');
      break;
    case 'scrapyard':
      grad.addColorStop(0, '#6B5C51');
      grad.addColorStop(1, '#9A816B');
      break;
    case 'factory':
      grad.addColorStop(0, '#444C59');
      grad.addColorStop(1, '#69717F');
      break;
    case 'gym':
      grad.addColorStop(0, '#D7ECEF');
      grad.addColorStop(1, '#A7D0D8');
      break;
    case 'cafe':
      grad.addColorStop(0, '#FCE4C0');
      grad.addColorStop(1, '#EBBF8B');
      break;
    case 'home':
      grad.addColorStop(0, '#FFF1C9');
      grad.addColorStop(1, '#F3CFA0');
      break;
    default:
      grad.addColorStop(0, '#8FC7E8');
      grad.addColorStop(1, '#D5E7EE');
      break;
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  if (room.theme === 'car_park' || room.theme === 'high_street') {
    // Comic puffy British clouds
    ctx.fillStyle = 'rgba(255, 250, 238, 0.78)';
    for (let i = 0; i < 4; i++) {
      const cx = ((i * 290 + time * 8) % (w + 160)) - 80;
      const cy = 84 + (i % 2) * 34;
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.arc(cx + 32, cy - 10, 40, 0, Math.PI * 2);
      ctx.arc(cx + 68, cy, 30, 0, Math.PI * 2);
      ctx.fill();
    }
    // Distant terraced rooftops silhouette
    ctx.fillStyle = 'rgba(42, 62, 74, 0.16)';
    for (let x = 0; x < w; x += 130) {
      const bh = 160 + ((x * 37) % 90);
      ctx.fillRect(x, h - bh - 64, 120, bh);
      // Chimney pots
      ctx.fillRect(x + 22, h - bh - 92, 18, 28);
      ctx.fillRect(x + 80, h - bh - 86, 16, 22);
    }
    // Iconic roadside parking meters along bottom curb
    for (const mx of [510, 710, 880]) {
      ctx.fillStyle = '#6D767A';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.fillRect(mx - 4, h - 122, 8, 56);
      ctx.strokeRect(mx - 4, h - 122, 8, 56);
      ctx.fillStyle = '#D9503A';
      ctx.beginPath();
      ctx.roundRect(mx - 14, h - 152, 28, 34, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F7EED6';
      ctx.fillRect(mx - 8, h - 144, 16, 12);
    }
  } else if (room.theme === 'supermarket') {
    // Sainsbellies hanging SALE banner & aisle shelves
    ctx.fillStyle = 'rgba(214, 96, 42, 0.12)';
    for (let x = 80; x < w - 80; x += 180) {
      ctx.fillRect(x, 120, 120, h - 190);
    }
    drawComicSign(ctx, w - 295, 76, 'SAINSBELLIES SALE!', '#3E7A38', '#FFF7DF');
  } else if (room.theme === 'pub') {
    // Wood wainscot panels & warm hanging pub lanterns
    ctx.fillStyle = 'rgba(34, 18, 12, 0.35)';
    ctx.fillRect(0, h * 0.52, w, h * 0.48);
    for (let x = 140; x < w; x += 240) {
      ctx.fillStyle = 'rgba(255, 208, 104, 0.25)';
      ctx.beginPath();
      ctx.arc(x, 110, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F7C95B';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, 110, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    drawComicSign(ctx, w / 2 - 120, 68, room.name.toUpperCase(), '#8E281B', '#F7EED6');
  } else if (room.theme === 'cafe') {
    // Greasy Joe's checkerboard backsplash & menu board
    ctx.fillStyle = 'rgba(180, 56, 36, 0.12)';
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 20; c++) {
        if ((r + c) % 2 === 0) ctx.fillRect(c * 52, 220 + r * 52, 52, 52);
      }
    }
    drawComicSign(ctx, w / 2 - 140, 66, "GREASY JOE'S CAFE — ALL DAY FRY-UP!", '#C93B2B', '#FFF5D6');
  } else if (room.theme === 'sewer') {
    // Brick arches & dripping drain pipes
    ctx.strokeStyle = 'rgba(130, 210, 170, 0.2)';
    ctx.lineWidth = 10;
    for (let x = 160; x < w; x += 260) {
      ctx.beginPath();
      ctx.arc(x, h - 64, 110, Math.PI, 0);
      ctx.stroke();
    }
  } else if (room.theme === 'scrapyard' || room.theme === 'factory') {
    // Industrial hazard chevrons & steel cross-beams
    ctx.strokeStyle = 'rgba(30, 28, 26, 0.24)';
    ctx.lineWidth = 12;
    for (let x = 90; x < w; x += 220) {
      ctx.beginPath();
      ctx.moveTo(x, 32);
      ctx.lineTo(x + 140, h - 64);
      ctx.moveTo(x + 140, 32);
      ctx.lineTo(x, h - 64);
      ctx.stroke();
    }
  } else if (room.theme === 'gym') {
    drawComicSign(ctx, w / 2 - 135, 68, 'BLUBBER BUSTERS HEALTH FARM', '#236F80', '#FFF9EB');
  } else if (room.theme === 'home') {
    drawComicSign(ctx, w / 2 - 145, 68, 'HOME SWEET HOME — 1 TON BANQUET!', '#B83424', '#FFF5D6');
  }
  ctx.restore();
}

function drawComicSign(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bg: string,
  fg: string
): void {
  ctx.save();
  ctx.font = '700 18px Fredoka, sans-serif';
  const pad = 16;
  const tw = Math.max(180, ctx.measureText(text).width + pad * 2);
  ctx.fillStyle = bg;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(x, y, tw, 36, 9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + tw / 2, y + 19);
  ctx.restore();
}

/** Draw one crisp HD illustrated collision tile (64x32 px). */
export function drawCartoonTile(
  ctx: CanvasRenderingContext2D,
  ch: string,
  x: number,
  y: number,
  tw: number,
  th: number,
  room: RoomData,
  time: number
): void {
  if (ch === '.') return;

  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;

  if (ch === '#') {
    // Solid architectural brick / girder block matched to room theme
    const brickMain =
      room.theme === 'sewer'
        ? '#456B5E'
        : room.theme === 'pub'
          ? '#7B462B'
          : room.theme === 'supermarket'
            ? '#C96B4B'
            : room.theme === 'factory' || room.theme === 'scrapyard'
              ? '#5E6570'
              : '#B85A3F';
    const brickHi =
      room.theme === 'sewer'
        ? '#5E8C7C'
        : room.theme === 'factory' || room.theme === 'scrapyard'
          ? '#7D8694'
          : '#D97B59';

    ctx.fillStyle = brickMain;
    ctx.fillRect(x, y, tw, th);
    ctx.fillStyle = brickHi;
    ctx.fillRect(x + 3, y + 3, tw * 0.45, th * 0.36);
    ctx.fillRect(x + tw * 0.52, y + th * 0.52, tw * 0.42, th * 0.34);
    ctx.strokeRect(x + 1, y + 1, tw - 2, th - 2);
    // Mortar line
    ctx.beginPath();
    ctx.moveTo(x, y + th / 2);
    ctx.lineTo(x + tw, y + th / 2);
    ctx.moveTo(x + tw / 2, y);
    ctx.lineTo(x + tw / 2, y + th / 2);
    ctx.stroke();
  } else if (ch === '=') {
    // One-way comic ledge (mossy concrete / wooden shelf / diner counter)
    ctx.fillStyle = room.theme === 'pub' || room.theme === 'cafe' ? '#B9783E' : '#9AA49C';
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 2, tw - 2, th * 0.62, 5);
    ctx.fill();
    ctx.stroke();
    // Bright top lip for immediate mobile legibility
    ctx.fillStyle = room.theme === 'car_park' || room.theme === 'high_street' ? '#70A844' : '#E2B24A';
    ctx.fillRect(x + 3, y + 3, tw - 6, 7);
  } else if (ch === '<' || ch === '>') {
    // Animated conveyor belt
    ctx.fillStyle = '#3B3F46';
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 3, tw - 2, th * 0.68, 6);
    ctx.fill();
    ctx.stroke();
    const dir = ch === '>' ? 1 : -1;
    const shift = ((time * 42 * dir) % 16 + 16) % 16;
    ctx.strokeStyle = '#F2C14E';
    ctx.lineWidth = 2.5;
    for (let ox = -16 + shift; ox < tw; ox += 16) {
      const cx = x + ox;
      if (cx > x + 4 && cx < x + tw - 4) {
        ctx.beginPath();
        ctx.moveTo(cx - 4 * dir, y + 8);
        ctx.lineTo(cx + 3 * dir, y + 14);
        ctx.lineTo(cx - 4 * dir, y + 20);
        ctx.stroke();
      }
    }
  } else if (ch === 'H') {
    // Climbable wooden/steel ladder with clear yellow-wood rails
    const rx1 = x + tw * 0.24;
    const rx2 = x + tw * 0.76;
    ctx.fillStyle = '#D99B3C';
    ctx.fillRect(rx1 - 4, y, 8, th);
    ctx.fillRect(rx2 - 4, y, 8, th);
    ctx.strokeRect(rx1 - 4, y, 8, th);
    ctx.strokeRect(rx2 - 4, y, 8, th);
    // Rungs
    ctx.fillStyle = '#F0C76B';
    ctx.fillRect(rx1 + 3, y + 5, rx2 - rx1 - 6, 6);
    ctx.strokeRect(rx1 + 3, y + 5, rx2 - rx1 - 6, 6);
    ctx.fillRect(rx1 + 3, y + 20, rx2 - rx1 - 6, 6);
    ctx.strokeRect(rx1 + 3, y + 20, rx2 - rx1 - 6, 6);
  } else if (ch === '^') {
    // Comic hazard spikes / bubbling spill
    ctx.fillStyle = '#DF3F2D';
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const sx = x + i * (tw / 4);
      ctx.moveTo(sx, y + th);
      ctx.lineTo(sx + tw / 8, y + 8);
      ctx.lineTo(sx + tw / 4, y + th);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/** Draw Chubby Gristle in crisp HD 2D British-comic style across his 3 dynamic girth stages! */
export function drawCartoonChubby(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  px: number,
  py: number,
  tier: 1 | 2 | 3
): void {
  ctx.save();
  ctx.translate(px, py);

  // Blink gently during invulnerability frames
  if (player.invulnTimer > 0 && Math.floor(player.invulnTimer * 14) % 2 === 0) {
    ctx.globalAlpha = 0.55;
  }

  // Contact shadow
  const bellyRadius = tier === 1 ? 18 : tier === 2 ? 23 : 29;
  ctx.fillStyle = 'rgba(20, 16, 12, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 0, bellyRadius + 4, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Apply facing flip & comic squash-and-stretch
  ctx.scale(player.facing * player.squashX, player.squashY);

  const walking = Math.abs(player.vx) > 0.3 && player.onGround;
  const stride = walking ? Math.sin(player.animTime * 2) * 7 : 0;
  const bob = walking ? Math.abs(Math.cos(player.animTime * 2)) * 3 : Math.sin(player.animTime) * 1.5;

  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Sturdy boots
  ctx.fillStyle = '#2B231E';
  ctx.beginPath();
  ctx.roundRect(-13 - stride * 0.6, -11, 13, 10, 4);
  ctx.roundRect(1 + stride * 0.6, -11, 13, 10, 4);
  ctx.fill();
  ctx.stroke();

  // Trousers & round belly (scales proudly with weight tier!)
  const bodyCy = -25 - bob;
  ctx.fillStyle = '#264E7A';
  ctx.beginPath();
  ctx.ellipse(0, bodyCy + 6, bellyRadius - 1, 16, 0, 0, Math.PI);
  ctx.fill();
  ctx.stroke();

  // High-vis car park attendant waistcoat over striped shirt
  ctx.fillStyle = '#F2AE2E';
  ctx.beginPath();
  ctx.ellipse(0, bodyCy, bellyRadius, 19 + (tier - 1) * 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Shirt stripe + brass buttons straining at higher tiers
  ctx.fillStyle = '#F7EED6';
  ctx.fillRect(-5, bodyCy - 14, 10, 26);
  ctx.strokeRect(-5, bodyCy - 14, 10, 26);
  ctx.fillStyle = '#D93F2B';
  for (const by of [-7, 1, 9]) {
    ctx.beginPath();
    ctx.arc(0, bodyCy + by, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Expressive head
  const headY = bodyCy - 23 - (tier - 1) * 1.5;
  ctx.fillStyle = '#F7C29B';
  ctx.beginPath();
  ctx.arc(2, headY, 13.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rosy cheek
  ctx.fillStyle = 'rgba(225, 92, 74, 0.45)';
  ctx.beginPath();
  ctx.arc(7, headY + 3, 4.2, 0, Math.PI * 2);
  ctx.fill();

  // Eyes & cheeky grin (or open munching mouth!)
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(6.5, headY - 2.5, 2.2, 0, Math.PI * 2);
  ctx.fill();

  if (player.munchTimer > 0) {
    ctx.fillStyle = '#8F1E1E';
    ctx.beginPath();
    ctx.arc(7, headY + 5, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(5, headY + 4, 5, 0.15, Math.PI * 0.78);
    ctx.stroke();
  }

  // Iconic British Car Park Attendant Peaked Cap
  ctx.fillStyle = '#1E4673';
  ctx.beginPath();
  ctx.ellipse(1, headY - 10, 14, 7, -0.08, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Peak visor
  ctx.fillStyle = '#122A46';
  ctx.beginPath();
  ctx.roundRect(-10, headY - 11, 27, 5, 3);
  ctx.fill();
  ctx.stroke();
  // Gold badge on cap
  ctx.fillStyle = '#F7D259';
  ctx.beginPath();
  ctx.arc(5, headY - 14, 3, 0, Math.PI * 2);
  ctx.fill();

  // Swinging arm
  ctx.fillStyle = '#F7C29B';
  ctx.beginPath();
  ctx.arc(bellyRadius - 2 + stride * 0.5, bodyCy + 1, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/** Draw any of the 7 themed British-comic enemies. */
export function drawCartoonEnemy(
  ctx: CanvasRenderingContext2D,
  en: ActiveEnemy,
  px: number,
  py: number
): void {
  ctx.save();
  ctx.translate(px, py);

  // Shadow
  ctx.fillStyle = 'rgba(20, 16, 12, 0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 18, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(en.dir, 1);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  const hop = en.halted ? 0 : Math.abs(Math.sin(en.animTime)) * 4;

  switch (en.def.kind) {
    case 'traffic_warden': {
      // Navy uniform + yellow hatband + waving ticket pad
      ctx.fillStyle = '#1C3554';
      ctx.beginPath();
      ctx.roundRect(-12, -36 - hop, 24, 32, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F6C29B';
      ctx.beginPath();
      ctx.arc(0, -45 - hop, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#14263D';
      ctx.fillRect(-12, -55 - hop, 24, 7);
      ctx.strokeRect(-12, -55 - hop, 24, 7);
      ctx.fillStyle = '#F2C94C';
      ctx.fillRect(-11, -50 - hop, 22, 3);
      // Ticket book
      ctx.fillStyle = '#FFF5D6';
      ctx.fillRect(10, -34 - hop, 10, 13);
      ctx.strokeRect(10, -34 - hop, 10, 13);
      break;
    }
    case 'housewife': {
      // Floral coat + curlers + swinging handbag
      ctx.fillStyle = '#C94B72';
      ctx.beginPath();
      ctx.moveTo(-14, -4 - hop);
      ctx.lineTo(-9, -35 - hop);
      ctx.lineTo(9, -35 - hop);
      ctx.lineTo(14, -4 - hop);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F7C6A3';
      ctx.beginPath();
      ctx.arc(0, -44 - hop, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Pink curlers
      ctx.fillStyle = '#FF93B8';
      for (const cx of [-8, 0, 8]) {
        ctx.beginPath();
        ctx.arc(cx, -54 - hop, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // Handbag
      ctx.fillStyle = '#6B3E26';
      ctx.beginPath();
      ctx.roundRect(10, -24 - hop, 12, 11, 3);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'bmx_kid': {
      // Red BMX wheels + frame + cheeky rider
      ctx.fillStyle = '#2B2B2B';
      for (const wx of [-14, 14]) {
        ctx.beginPath();
        ctx.arc(wx, -10, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.strokeStyle = '#D93B2B';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-14, -10);
      ctx.lineTo(0, -24);
      ctx.lineTo(14, -10);
      ctx.moveTo(0, -24);
      ctx.lineTo(10, -34);
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.fillStyle = '#F5C199';
      ctx.beginPath();
      ctx.arc(0, -36 - hop * 0.4, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2F88C9';
      ctx.fillRect(-10, -44 - hop * 0.4, 18, 6);
      ctx.strokeRect(-10, -44 - hop * 0.4, 18, 6);
      break;
    }
    case 'trolley': {
      // Runaway Sainsbellies shopping trolley overflowing with groceries
      ctx.fillStyle = '#BCC6CC';
      ctx.beginPath();
      ctx.moveTo(-18, -32);
      ctx.lineTo(18, -32);
      ctx.lineTo(13, -10);
      ctx.lineTo(-14, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Groceries sticking out
      ctx.fillStyle = '#E85D2A';
      ctx.fillRect(-12, -42, 11, 10);
      ctx.strokeRect(-12, -42, 11, 10);
      ctx.fillStyle = '#5FA84A';
      ctx.beginPath();
      ctx.arc(6, -37, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-10, -5, 4.5, 0, Math.PI * 2);
      ctx.arc(10, -5, 4.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'waiter': {
      // Greasy Joe's friendly waiter with giant food shovel!
      ctx.fillStyle = '#FFF9EC';
      ctx.beginPath();
      ctx.roundRect(-12, -38 - hop, 24, 34, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F7C29B';
      ctx.beginPath();
      ctx.arc(0, -47 - hop, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Shovel heaped with fry-up
      ctx.fillStyle = '#9BA5AD';
      ctx.fillRect(6, -24 - hop, 22, 6);
      ctx.strokeRect(6, -24 - hop, 22, 6);
      ctx.fillStyle = '#E89B2D';
      ctx.beginPath();
      ctx.arc(24, -27 - hop, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'crusher': {
      // Yellow/black hazard scrapyard crusher
      ctx.fillStyle = en.halted ? '#78828A' : '#F2B82E';
      ctx.beginPath();
      ctx.roundRect(-20, -44 - hop, 40, 38, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.fillRect(-16, -22 - hop, 32, 7);
      if (en.halted) {
        ctx.fillStyle = '#9BF09B';
        ctx.font = '800 11px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('HALTED', 0, -28);
      }
      break;
    }
    case 'sewer_rat': {
      ctx.fillStyle = '#756C66';
      ctx.beginPath();
      ctx.ellipse(0, -13 - hop * 0.5, 17, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F29C9C';
      ctx.beginPath();
      ctx.arc(-8, -22 - hop * 0.5, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFF';
      ctx.fillRect(10, -10 - hop * 0.5, 4, 5);
      break;
    }
  }

  ctx.restore();
}

/** Draw glowing, mouth-watering HD comic food collectibles. */
export function drawCartoonFood(
  ctx: CanvasRenderingContext2D,
  food: FoodDef,
  px: number,
  py: number,
  time: number
): void {
  const bob = Math.sin(time * 4 + food.col) * 4;
  ctx.save();
  ctx.translate(px, py + bob);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.8;

  // Golden appetite glow
  ctx.fillStyle = 'rgba(255, 224, 118, 0.34)';
  ctx.beginPath();
  ctx.arc(0, 0, 21, 0, Math.PI * 2);
  ctx.fill();

  switch (food.icon) {
    case 'pie':
      ctx.fillStyle = '#D98B32';
      ctx.beginPath();
      ctx.roundRect(-15, -6, 30, 15, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F2B857';
      ctx.beginPath();
      ctx.ellipse(0, -6, 16, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case 'burger':
      ctx.fillStyle = '#E09638';
      ctx.beginPath();
      ctx.arc(0, -4, 14, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#6E3219';
      ctx.fillRect(-15, -4, 30, 7);
      ctx.strokeRect(-15, -4, 30, 7);
      ctx.fillStyle = '#E09638';
      ctx.fillRect(-14, 3, 28, 6);
      ctx.strokeRect(-14, 3, 28, 6);
      break;
    case 'pint':
      ctx.fillStyle = '#3B1E14';
      ctx.beginPath();
      ctx.roundRect(-10, -12, 20, 24, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFF7DF';
      ctx.beginPath();
      ctx.roundRect(-11, -16, 22, 8, 4);
      ctx.fill();
      ctx.stroke();
      break;
    case 'doughnut':
      ctx.fillStyle = '#E09B4B';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F26B9E';
      ctx.beginPath();
      ctx.arc(0, -1, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1E2A22';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'cake':
      ctx.fillStyle = '#F2D078';
      ctx.fillRect(-13, -7, 26, 17);
      ctx.strokeRect(-13, -7, 26, 17);
      ctx.fillStyle = '#FFF5E1';
      ctx.fillRect(-14, -12, 28, 7);
      ctx.strokeRect(-14, -12, 28, 7);
      ctx.fillStyle = '#D93B2B';
      ctx.beginPath();
      ctx.arc(0, -15, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    default:
      // Chips / Fry-up / Sausage / Cheese / Chicken platter
      ctx.fillStyle = '#FFF9EC';
      ctx.beginPath();
      ctx.ellipse(0, 4, 17, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = food.icon === 'chips' || food.icon === 'cheese' ? '#F2C13E' : '#C9562B';
      ctx.beginPath();
      ctx.roundRect(-11, -9, 22, 13, 5);
      ctx.fill();
      ctx.stroke();
      break;
  }

  ctx.restore();
}

/** Draw collectable puzzle items & cheeky diet-trap items. */
export function drawCartoonItem(
  ctx: CanvasRenderingContext2D,
  item: ItemDef,
  px: number,
  py: number,
  time: number
): void {
  const bob = Math.sin(time * 3.5 + item.col) * 4;
  ctx.save();
  ctx.translate(px, py + bob);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.8;

  ctx.fillStyle = item.helpful ? 'rgba(124, 228, 134, 0.36)' : 'rgba(240, 92, 74, 0.36)';
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = item.helpful ? '#F7D259' : '#5BB85D';
  ctx.beginPath();
  ctx.roundRect(-13, -13, 26, 26, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = INK;
  ctx.font = '800 13px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const glyph =
    item.icon === 'spanner'
      ? '🔧'
      : item.icon === 'permit'
        ? 'P'
        : item.icon === 'key'
          ? '🔑'
          : item.icon === 'trap'
            ? '!'
            : '★';
  ctx.fillText(glyph, 0, 1);

  ctx.restore();
}
