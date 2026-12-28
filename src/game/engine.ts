import { GRID_COLS, GRID_ROWS, stepPlayerPhysics } from './physics';
import type {
  ActiveEnemy,
  FloatingPopup,
  GamePhase,
  GameSettings,
  InputState,
  PlayerState,
  RoomData,
  WorldData,
} from './types';
import type { SfxId } from './audio';

export interface EngineCallbacks {
  onSfx?: (id: SfxId) => void;
  onHudChange?: () => void;
  onPhaseChange?: (phase: GamePhase) => void;
}

export class ChubbyGristleEngine {
  readonly world: WorldData;
  settings: GameSettings;
  phase: GamePhase = 'title';

  currentRoomId = 0;
  visitedRooms = new Set<number>([0]);
  eatenFoodIds = new Set<string>();
  collectedItemIds = new Set<string>();
  inventory: { id: string; name: string; icon: string }[] = [];

  weightLbs: number;
  score = 0;
  hiScore = 0;
  lives = 5;
  timeElapsed = 0;
  screenFlashTimer = 0;
  transitionTimer = 0;

  player: PlayerState;
  enemies: ActiveEnemy[] = [];
  popups: FloatingPopup[] = [];
  private popupSeq = 1;
  private callbacks: EngineCallbacks;

  constructor(world: WorldData, settings: GameSettings, callbacks: EngineCallbacks = {}) {
    this.world = world;
    this.settings = { ...settings };
    this.callbacks = callbacks;
    this.weightLbs = world.meta.startWeightLbs;
    this.player = this.createFreshPlayer(world.rooms[0].spawn.col + 0.5, world.rooms[0].spawn.row + 1);
    this.loadRoom(0, 'spawn', true);
  }

  private createFreshPlayer(x: number, y: number): PlayerState {
    return {
      x,
      y,
      vx: 0,
      vy: 0,
      facing: 1,
      onGround: false,
      onLadder: false,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      fallStartY: y,
      invulnTimer: 1.0,
      animTime: 0,
      munchTimer: 0,
      squashX: 1,
      squashY: 1,
    };
  }

  get currentRoom(): RoomData {
    return this.world.rooms[this.currentRoomId];
  }

  /** Chubby's visual girth tier (1 = Plump, 2 = Portly, 3 = Near One-Ton Giant). */
  get weightTier(): 1 | 2 | 3 {
    const pct = this.weightProgress;
    if (pct >= 0.72) return 3;
    if (pct >= 0.35) return 2;
    return 1;
  }

  get weightProgress(): number {
    const start = this.world.meta.startWeightLbs;
    const target = this.world.meta.targetWeightLbs;
    return Math.max(0, Math.min(1, (this.weightLbs - start) / (target - start)));
  }

  startNewGame(): void {
    this.eatenFoodIds.clear();
    this.collectedItemIds.clear();
    this.inventory = [];
    this.visitedRooms = new Set([0]);
    this.weightLbs = this.world.meta.startWeightLbs;
    this.score = 0;
    this.lives = 5;
    this.timeElapsed = 0;
    this.popups = [];
    this.phase = 'playing';
    this.loadRoom(0, 'spawn');
    this.spawnPopup(this.player.x, this.player.y - 2.0, "YOU CAN'T PARK 'ERE!", '#F7EED6');
    this.callbacks.onSfx?.('chime');
    this.callbacks.onPhaseChange?.(this.phase);
    this.callbacks.onHudChange?.();
  }

  togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.callbacks.onPhaseChange?.(this.phase);
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.callbacks.onPhaseChange?.(this.phase);
    }
  }

  warpToRoom(roomId: number): void {
    if (roomId < 0 || roomId >= this.world.rooms.length) return;
    this.loadRoom(roomId, 'spawn');
    this.callbacks.onHudChange?.();
  }

  loadRoom(
    roomId: number,
    entry: 'spawn' | 'from_left' | 'from_right' | 'from_top' | 'from_bottom',
    silent = false
  ): void {
    this.currentRoomId = roomId;
    this.visitedRooms.add(roomId);
    this.transitionTimer = 0.22;
    const room = this.currentRoom;

    let sx = room.spawn.col + 0.5;
    let sy = room.spawn.row + 1;
    if (entry === 'from_left') {
      sx = 1.25;
      sy = Math.min(GRID_ROWS - 2, Math.max(3, this.player.y));
    } else if (entry === 'from_right') {
      sx = GRID_COLS - 1.25;
      sy = Math.min(GRID_ROWS - 2, Math.max(3, this.player.y));
    } else if (entry === 'from_top') {
      sx = Math.max(2, Math.min(GRID_COLS - 2, this.player.x));
      sy = 2.6;
    } else if (entry === 'from_bottom') {
      sx = Math.max(2, Math.min(GRID_COLS - 2, this.player.x));
      sy = GRID_ROWS - 2.2;
    }

    this.player.x = sx;
    this.player.y = sy;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.fallStartY = sy;
    this.player.invulnTimer = Math.max(this.player.invulnTimer, 0.75);

    const hasSpanner = this.hasItem('spanner');
    this.enemies = room.enemies.map((def) => ({
      def,
      x: def.col + 0.5,
      y: def.row + 1,
      dir: 1,
      halted: def.kind === 'crusher' && hasSpanner,
      animTime: 0,
      shovelCooldown: 0,
    }));

    if (!silent) {
      this.callbacks.onHudChange?.();
    }
  }

  hasItem(id: string): boolean {
    return this.inventory.some((i) => i.id === id);
  }

  spawnPopup(x: number, y: number, text: string, color = '#FFF5D6'): void {
    this.popups.push({
      id: this.popupSeq++,
      x,
      y,
      text,
      color,
      life: 1.35,
      maxLife: 1.35,
    });
  }

  step(input: InputState, dt: number): void {
    if (this.phase !== 'playing') return;
    const clampedDt = Math.min(dt, 0.05);
    this.timeElapsed += clampedDt;
    this.screenFlashTimer = Math.max(0, this.screenFlashTimer - clampedDt);
    this.transitionTimer = Math.max(0, this.transitionTimer - clampedDt);

    // Update floating comic popups
    for (const p of this.popups) {
      p.life -= clampedDt;
      p.y -= clampedDt * 1.1;
    }
    this.popups = this.popups.filter((p) => p.life > 0);

    // Step player physics
    const phys = stepPlayerPhysics(
      this.player,
      input,
      this.currentRoom,
      this.settings.physicsMode,
      clampedDt
    );

    if (phys.jumped) {
      this.callbacks.onSfx?.('jump');
    }
    if (phys.landedHard) {
      this.damagePlayer('OOF! HARD FALL!');
    }
    if (phys.touchedHazard) {
      this.damagePlayer('OUCH! HAZARD!');
    }

    // Room transitions
    if (phys.exitDirection) {
      const nextRoomId = this.currentRoom.exits[phys.exitDirection];
      if (nextRoomId !== null) {
        // Authentic 'Permet 'olders only' playful notice if entering without permit
        if (nextRoomId === 15 && !this.hasItem('parking_permit')) {
          this.spawnPopup(this.player.x, this.player.y - 2, 'NO PERMIT? CHEEKY!', '#F4C95D');
        }
        const entryMap = {
          left: 'from_right',
          right: 'from_left',
          up: 'from_bottom',
          down: 'from_top',
        } as const;
        this.callbacks.onSfx?.('boing');
        this.loadRoom(nextRoomId, entryMap[phys.exitDirection]);
        return;
      }
    }

    // USE button action (e.g., use Heavy Spanner to halt scrapyard crushers or trigger victory if >= 1 Ton)
    if (input.useJustPressed) {
      this.handleUseAction();
    }

    // Step enemies & check collisions
    this.stepEnemies(clampedDt);

    // Collect food & items
    this.checkPickups();

    // Check 1-Ton Victory Condition
    if (this.weightLbs >= this.world.meta.targetWeightLbs && this.currentRoomId !== 19) {
      this.triggerVictory();
    }
  }

  private handleUseAction(): void {
    // If carrying Heavy Spanner near crushers, halt them with flair
    if (this.hasItem('spanner')) {
      let haltedAny = false;
      for (const en of this.enemies) {
        if (en.def.kind === 'crusher' && !en.halted) {
          en.halted = true;
          haltedAny = true;
        }
      }
      if (haltedAny) {
        this.score += 350;
        this.spawnPopup(this.player.x, this.player.y - 2, 'CRUSHER HALTED! +350', '#9BF09B');
        this.callbacks.onSfx?.('pickup');
        this.callbacks.onHudChange?.();
        return;
      }
    }

    // Friendly burp / taunt emote for extra British comic charm
    this.player.munchTimer = 0.35;
    this.player.squashX = 1.18;
    this.player.squashY = 0.88;
    this.spawnPopup(this.player.x, this.player.y - 2.1, 'BURP!', '#F4C95D');
    this.callbacks.onSfx?.('burp');
  }

  private stepEnemies(dt: number): void {
    for (const en of this.enemies) {
      en.animTime += dt * 7;
      en.shovelCooldown = Math.max(0, en.shovelCooldown - dt);
      if (en.halted) continue;

      en.x += en.dir * en.def.speed * dt;
      if (en.x >= en.def.maxCol + 0.5) {
        en.x = en.def.maxCol + 0.5;
        en.dir = -1;
      } else if (en.x <= en.def.minCol + 0.5) {
        en.x = en.def.minCol + 0.5;
        en.dir = 1;
      }

      // Check player overlap (slightly more forgiving hitbox in Modern mode)
      const dx = Math.abs(this.player.x - en.x);
      const dy = Math.abs(this.player.y - 0.8 - (en.y - 0.8));
      const hitX = this.settings.physicsMode === 'modern' ? 0.62 : 0.78;
      const hitY = this.settings.physicsMode === 'modern' ? 0.95 : 1.15;

      if (dx < hitX && dy < hitY) {
        if (en.def.kind === 'waiter') {
          // Authentic Greasy Joe's mechanic: the waiter literally shovels food into Chubby!
          if (en.shovelCooldown <= 0) {
            en.shovelCooldown = 2.6;
            this.addWeight(45, 'SHOVELLED GRUB! +45 lbs');
            this.callbacks.onSfx?.('munch');
          }
        } else if (this.player.invulnTimer <= 0) {
          this.damagePlayer(
            en.def.kind === 'traffic_warden'
              ? 'PARKING TICKET!'
              : en.def.kind === 'housewife'
                ? 'LOST MY KIDS!'
                : en.def.kind === 'bmx_kid'
                  ? 'WATCH THE BMX!'
                  : 'OUCH!'
          );
        }
      }
    }
  }

  private checkPickups(): void {
    const room = this.currentRoom;

    for (const food of room.foods) {
      if (this.eatenFoodIds.has(food.id)) continue;
      const fx = food.col + 0.5;
      const fy = food.row + 0.6;
      const dx = Math.abs(this.player.x - fx);
      const dy = Math.abs(this.player.y - 0.8 - fy);
      if (dx < 0.82 && dy < 1.1) {
        this.eatenFoodIds.add(food.id);
        const mult = this.hasItem('golden_fork') ? 1.15 : 1.0;
        const gained = Math.round(food.lbs * mult);
        this.addWeight(gained, `${food.name.toUpperCase()} +${gained} lbs`);
        this.callbacks.onSfx?.(gained >= 100 ? 'burp' : 'munch');
      }
    }

    for (const item of room.items) {
      if (this.collectedItemIds.has(item.id)) continue;
      const ix = item.col + 0.5;
      const iy = item.row + 0.6;
      const dx = Math.abs(this.player.x - ix);
      const dy = Math.abs(this.player.y - 0.8 - iy);
      if (dx < 0.82 && dy < 1.1) {
        this.collectedItemIds.add(item.id);
        if (item.helpful) {
          this.inventory.push({ id: item.id, name: item.name, icon: item.icon });
          this.score += 250;
          this.hiScore = Math.max(this.hiScore, this.score);
          this.spawnPopup(ix, iy - 0.8, `GOT ${item.name.toUpperCase()}!`, '#9BF09B');
          this.callbacks.onSfx?.('pickup');
          if (item.id === 'spanner') {
            for (const en of this.enemies) {
              if (en.def.kind === 'crusher') en.halted = true;
            }
          }
        } else {
          // Authentic trap item ("be choosy as not all items will help you")
          this.weightLbs = Math.max(this.world.meta.startWeightLbs, this.weightLbs - 80);
          this.screenFlashTimer = 0.28;
          this.spawnPopup(ix, iy - 0.8, 'DIET TRAP! -80 lbs!', '#FF7A66');
          this.callbacks.onSfx?.('hurt');
        }
        this.callbacks.onHudChange?.();
      }
    }
  }

  private addWeight(lbs: number, label: string): void {
    this.weightLbs += lbs;
    this.score += lbs * 10;
    this.hiScore = Math.max(this.hiScore, this.score);
    this.player.munchTimer = 0.45;
    this.player.squashX = 1.24;
    this.player.squashY = 0.84;
    this.spawnPopup(this.player.x, this.player.y - 2.0, label, '#FFE27A');
    this.callbacks.onHudChange?.();
  }

  private damagePlayer(msg: string): void {
    this.player.invulnTimer = 1.65;
    this.screenFlashTimer = 0.32;
    this.player.vy = -7.5;
    this.callbacks.onSfx?.('hurt');

    if (this.settings.trainer) {
      this.spawnPopup(this.player.x, this.player.y - 2.0, `${msg} (TRAINER)`, '#9BD8FF');
      return;
    }

    this.lives -= 1;
    this.spawnPopup(this.player.x, this.player.y - 2.0, msg, '#FF7A66');
    this.callbacks.onHudChange?.();

    if (this.lives <= 0) {
      this.phase = 'gameover';
      this.loadRoom(11, 'spawn'); // Blubber busters — the dreaded Health Farm!
      this.callbacks.onPhaseChange?.(this.phase);
    }
  }

  private triggerVictory(): void {
    this.phase = 'victory';
    this.score += 5000;
    this.hiScore = Math.max(this.hiScore, this.score);
    this.loadRoom(19, 'spawn'); // Happily ever after!
    this.callbacks.onSfx?.('chime');
    this.callbacks.onPhaseChange?.(this.phase);
    this.callbacks.onHudChange?.();
  }
}
