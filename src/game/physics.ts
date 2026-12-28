import type { InputState, PhysicsMode, PlayerState, RoomData } from './types';

export const GRID_COLS = 16;
export const GRID_ROWS = 20;

export interface PhysicsStepResult {
  jumped: boolean;
  landedHard: boolean;
  touchedHazard: boolean;
  exitDirection: 'up' | 'down' | 'left' | 'right' | null;
}

/** Look up collision character at (col, row) safely. */
export function getTileAt(room: RoomData, col: number, row: number): string {
  if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) {
    return '.';
  }
  return room.collision[row]?.[col] ?? '.';
}

export function isSolidTile(ch: string): boolean {
  return ch === '#';
}

export function isPlatformTile(ch: string): boolean {
  return ch === '=' || ch === '<' || ch === '>';
}

export function isLadderTile(ch: string): boolean {
  return ch === 'H';
}

export function isHazardTile(ch: string): boolean {
  return ch === '^';
}

/**
 * Step Chubby's movement & collision in tile units (16 cols x 20 rows).
 * Supports both Modern Mode (coyote time, jump buffer, forgiving fall threshold, smooth ladder snap)
 * and Classic 1988 Amiga Mode (strict jumps, original fall damage, tight arcade timing).
 */
export function stepPlayerPhysics(
  player: PlayerState,
  input: InputState,
  room: RoomData,
  mode: PhysicsMode,
  dt: number
): PhysicsStepResult {
  const result: PhysicsStepResult = {
    jumped: false,
    landedHard: false,
    touchedHazard: false,
    exitDirection: null,
  };

  const isModern = mode === 'modern';
  const moveSpeed = isModern ? 5.6 : 4.8;
  const climbSpeed = isModern ? 6.2 : 5.2;
  const gravity = isModern ? 34.0 : 38.0;
  const jumpVelocity = isModern ? -14.2 : -13.0;
  const maxFallSpeed = 20.0;
  const fallDamageRows = isModern ? 9.5 : 6.2;
  const halfWidth = 0.34;
  const bodyHeight = 1.65;

  // Update timers & squash recovery
  player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  player.munchTimer = Math.max(0, player.munchTimer - dt);
  player.squashX += (1 - player.squashX) * Math.min(1, dt * 14);
  player.squashY += (1 - player.squashY) * Math.min(1, dt * 14);

  if (player.onGround || player.onLadder) {
    player.coyoteTimer = isModern ? 0.11 : 0.0;
  } else {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  }

  if (input.jumpJustPressed) {
    player.jumpBufferTimer = isModern ? 0.12 : 0.02;
  } else {
    player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
  }

  // Check if Chubby overlaps a ladder cell
  const centerCol = Math.floor(player.x);
  const feetRow = Math.floor(player.y - 0.05);
  const midRow = Math.floor(player.y - 0.85);
  const belowRow = Math.floor(player.y + 0.1);
  const overLadder =
    isLadderTile(getTileAt(room, centerCol, feetRow)) ||
    isLadderTile(getTileAt(room, centerCol, midRow)) ||
    (input.down && isLadderTile(getTileAt(room, centerCol, belowRow)));

  if (overLadder && (input.up || input.down)) {
    player.onLadder = true;
    player.vy = 0;
    player.fallStartY = player.y;
    if (isModern) {
      // Gentle auto-centering onto ladder rails
      const targetX = centerCol + 0.5;
      player.x += (targetX - player.x) * Math.min(1, dt * 12);
    }
  } else if (!overLadder) {
    player.onLadder = false;
  }

  // Horizontal velocity & conveyor belt push
  let desiredVx = 0;
  if (input.left) {
    desiredVx -= moveSpeed;
    player.facing = -1;
  }
  if (input.right) {
    desiredVx += moveSpeed;
    player.facing = 1;
  }

  // Conveyor surface push when standing on '<' or '>'
  if (player.onGround) {
    const floorTile = getTileAt(room, Math.floor(player.x), Math.floor(player.y + 0.08));
    if (floorTile === '<') desiredVx -= 2.2;
    if (floorTile === '>') desiredVx += 2.2;
  }

  if (isModern) {
    const accel = player.onGround || player.onLadder ? 26 : 16;
    player.vx += (desiredVx - player.vx) * Math.min(1, dt * accel);
    if (Math.abs(desiredVx) < 0.01 && Math.abs(player.vx) < 0.15) {
      player.vx = 0;
    }
  } else {
    // Classic Amiga: snappy fixed velocity on ground, committed air momentum
    if (player.onGround || player.onLadder) {
      player.vx = desiredVx;
    } else if (desiredVx !== 0) {
      player.vx += (desiredVx - player.vx) * Math.min(1, dt * 4);
    }
  }

  // Jump trigger (works from ground, coyote window, or jumping off a ladder)
  if (player.jumpBufferTimer > 0 && (player.coyoteTimer > 0 || player.onLadder)) {
    player.vy = jumpVelocity;
    player.onGround = false;
    player.onLadder = false;
    player.coyoteTimer = 0;
    player.jumpBufferTimer = 0;
    player.fallStartY = player.y;
    player.squashX = 0.84;
    player.squashY = 1.22;
    result.jumped = true;
  }

  // Vertical movement: climbing vs gravity
  if (player.onLadder) {
    player.vy = 0;
    if (input.up) player.vy = -climbSpeed;
    if (input.down) player.vy = climbSpeed;
    player.fallStartY = player.y;
  } else {
    player.vy = Math.min(maxFallSpeed, player.vy + gravity * dt);
  }

  // Integrate X + solid wall resolution
  const nextX = player.x + player.vx * dt;
  const checkTopRow = Math.max(0, Math.floor(player.y - bodyHeight + 0.15));
  const checkBotRow = Math.min(GRID_ROWS - 1, Math.floor(player.y - 0.12));

  if (player.vx > 0) {
    const rightCol = Math.floor(nextX + halfWidth);
    let blocked = false;
    for (let r = checkTopRow; r <= checkBotRow; r++) {
      if (isSolidTile(getTileAt(room, rightCol, r))) {
        blocked = true;
        break;
      }
    }
    if (blocked) {
      player.x = rightCol - halfWidth - 0.001;
      player.vx = 0;
    } else {
      player.x = nextX;
    }
  } else if (player.vx < 0) {
    const leftCol = Math.floor(nextX - halfWidth);
    let blocked = false;
    for (let r = checkTopRow; r <= checkBotRow; r++) {
      if (isSolidTile(getTileAt(room, leftCol, r))) {
        blocked = true;
        break;
      }
    }
    if (blocked) {
      player.x = leftCol + 1 + halfWidth + 0.001;
      player.vx = 0;
    } else {
      player.x = nextX;
    }
  }

  // Check horizontal room exits
  if (player.x < 0.25 && room.exits.left !== null) {
    result.exitDirection = 'left';
    return result;
  }
  if (player.x > GRID_COLS - 0.25 && room.exits.right !== null) {
    result.exitDirection = 'right';
    return result;
  }
  // Clamp inside bounds when no exit
  if (room.exits.left === null) player.x = Math.max(0.5 + halfWidth, player.x);
  if (room.exits.right === null) player.x = Math.min(GRID_COLS - 0.5 - halfWidth, player.x);

  // Integrate Y + floor/platform/ceiling resolution
  const prevY = player.y;
  const nextY = player.y + player.vy * dt;
  const leftFootCol = Math.max(0, Math.floor(player.x - halfWidth + 0.05));
  const rightFootCol = Math.min(GRID_COLS - 1, Math.floor(player.x + halfWidth - 0.05));

  const wasOnGround = player.onGround;
  player.onGround = false;

  if (player.vy >= 0) {
    const targetRow = Math.floor(nextY);
    let landed = false;
    for (let c = leftFootCol; c <= rightFootCol; c++) {
      const tile = getTileAt(room, c, targetRow);
      if (isSolidTile(tile)) {
        landed = true;
        break;
      }
      // One-way platforms & top of ladders support standing unless deliberately climbing down
      const droppingThrough = player.onLadder || (input.down && isLadderTile(tile));
      if (!droppingThrough && (isPlatformTile(tile) || isLadderTile(tile))) {
        if (prevY <= targetRow + 0.22 && nextY >= targetRow) {
          landed = true;
          break;
        }
      }
    }
    if (landed && targetRow < GRID_ROWS) {
      player.y = targetRow;
      if (!wasOnGround && player.vy > 6) {
        const fallenRows = player.y - player.fallStartY;
        player.squashX = 1.2;
        player.squashY = 0.82;
        if (fallenRows > fallDamageRows) {
          result.landedHard = true;
        }
      }
      player.vy = 0;
      player.onGround = true;
      player.fallStartY = player.y;
    } else {
      player.y = nextY;
      if (wasOnGround && !player.onLadder) {
        player.fallStartY = prevY;
      }
    }
  } else {
    // Moving upward: check ceiling solid blocks
    const headRow = Math.floor(nextY - bodyHeight);
    let hitHead = false;
    for (let c = leftFootCol; c <= rightFootCol; c++) {
      if (isSolidTile(getTileAt(room, c, headRow))) {
        hitHead = true;
        break;
      }
    }
    if (hitHead && headRow >= 0) {
      player.y = headRow + 1 + bodyHeight + 0.001;
      player.vy = 0;
    } else {
      player.y = nextY;
    }
  }

  // Check vertical room exits
  if (player.y < 1.3 && room.exits.up !== null) {
    result.exitDirection = 'up';
    return result;
  }
  if (player.y > GRID_ROWS - 0.15 && room.exits.down !== null) {
    result.exitDirection = 'down';
    return result;
  }
  if (player.y > GRID_ROWS - 0.5) {
    player.y = GRID_ROWS - 1;
    player.vy = 0;
    player.onGround = true;
  }

  // Check tile hazards
  const standingTile = getTileAt(room, Math.floor(player.x), Math.floor(player.y - 0.25));
  if (isHazardTile(standingTile) && player.invulnTimer <= 0) {
    result.touchedHazard = true;
  }

  // Animation clock
  if (Math.abs(player.vx) > 0.25 || (player.onLadder && Math.abs(player.vy) > 0.25)) {
    player.animTime += dt * (player.onLadder ? 6 : 8);
  } else {
    player.animTime += dt * 2.2;
  }

  return result;
}
