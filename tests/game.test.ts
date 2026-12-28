import { describe, expect, it } from 'vitest';
import worldRaw from '../src/data/world.json';
import { ChubbyGristleEngine } from '../src/game/engine';
import { stepPlayerPhysics } from '../src/game/physics';
import type { GameSettings, InputState, WorldData } from '../src/game/types';

const world = worldRaw as unknown as WorldData;

const idleInput: InputState = {
  left: false,
  right: false,
  up: false,
  down: false,
  jump: false,
  jumpJustPressed: false,
  use: false,
  useJustPressed: false,
};

const baseSettings: GameSettings = {
  physicsMode: 'modern',
  trainer: false,
  controlStyle: 'dpad',
  touchVisibility: 'auto',
  leftHanded: false,
  haptics: true,
  audioMode: 'muted',
  artLayer: 'hd',
};

describe('Chubby Gristle ROM World & Engine', () => {
  it('loads all 20 authentic rooms from the decrunched Amiga ROM', () => {
    expect(world.meta.checksumRemainder).toBe(0);
    expect(world.rooms).toHaveLength(20);
    expect(world.rooms[0].name).toBe("You can't park here!");
    expect(world.rooms[3].name).toBe('Sainsbellies');
    expect(world.rooms[9].name).toBe('The POSE AND FROWN');
    expect(world.rooms[12].name).toBe("Greasy Joe's");
    expect(world.rooms[19].name).toBe('Happily ever after!');
  });

  it('supports Modern coyote time vs Classic strict jump rules', () => {
    const modernEngine = new ChubbyGristleEngine(world, { ...baseSettings, physicsMode: 'modern' });
    modernEngine.startNewGame();
    // Simulate just stepped off ground with coyoteTimer active
    modernEngine.player.onGround = false;
    modernEngine.player.coyoteTimer = 0.08;
    const modRes = stepPlayerPhysics(
      modernEngine.player,
      { ...idleInput, jump: true, jumpJustPressed: true },
      modernEngine.currentRoom,
      'modern',
      1 / 60
    );
    expect(modRes.jumped).toBe(true);
    expect(modernEngine.player.vy).toBeLessThan(0);

    const classicEngine = new ChubbyGristleEngine(world, { ...baseSettings, physicsMode: 'classic' });
    classicEngine.startNewGame();
    classicEngine.player.onGround = false;
    classicEngine.player.coyoteTimer = 0;
    const clsRes = stepPlayerPhysics(
      classicEngine.player,
      { ...idleInput, jump: true, jumpJustPressed: true },
      classicEngine.currentRoom,
      'classic',
      1 / 60
    );
    expect(clsRes.jumped).toBe(false);
  });

  it('transitions cleanly across ROM exits (Room 0 -> Room 14 right exit)', () => {
    const engine = new ChubbyGristleEngine(world, baseSettings);
    engine.startNewGame();
    expect(engine.currentRoomId).toBe(0);
    expect(engine.currentRoom.exits.right).toBe(14);

    // Move Chubby right to the open doorway on row 17
    engine.player.x = 15.65;
    engine.player.y = 18;
    engine.player.onGround = true;
    engine.step({ ...idleInput, right: true }, 1 / 60);
    engine.step({ ...idleInput, right: true }, 1 / 60);

    expect(engine.currentRoomId).toBe(14);
    expect(engine.currentRoom.name).toBe('Trespassers will be sat on!');
  });

  it('collects food, progresses girth tiers, and triggers 1-Ton Victory', () => {
    const engine = new ChubbyGristleEngine(world, baseSettings);
    engine.startNewGame();
    const firstFood = engine.currentRoom.foods[0];
    const startWeight = engine.weightLbs;

    // Place Chubby directly over the first food item
    engine.player.x = firstFood.col + 0.5;
    engine.player.y = firstFood.row + 1.1;
    engine.step(idleInput, 1 / 60);

    expect(engine.eatenFoodIds.has(firstFood.id)).toBe(true);
    expect(engine.weightLbs).toBe(startWeight + firstFood.lbs);
    expect(engine.score).toBe(firstFood.lbs * 10);

    // Push weight near 1 Ton and eat one more snack to trigger Victory
    engine.weightLbs = 2220;
    expect(engine.weightTier).toBe(3);
    const secondFood = engine.currentRoom.foods[1];
    engine.player.x = secondFood.col + 0.5;
    engine.player.y = secondFood.row + 1.1;
    engine.step(idleInput, 1 / 60);

    expect(engine.phase).toBe('victory');
    expect(engine.currentRoomId).toBe(19);
  });

  it('honors Amiga Trainer infinite lives and Health Farm Game Over when disabled', () => {
    const trainerEngine = new ChubbyGristleEngine(world, { ...baseSettings, trainer: true });
    trainerEngine.startNewGame();
    trainerEngine.player.invulnTimer = 0;
    // Collide with Room 0 traffic warden
    const enemy = trainerEngine.enemies[0];
    trainerEngine.player.x = enemy.x;
    trainerEngine.player.y = enemy.y;
    trainerEngine.step(idleInput, 1 / 60);
    expect(trainerEngine.lives).toBe(5);
    expect(trainerEngine.phase).toBe('playing');

    const normalEngine = new ChubbyGristleEngine(world, { ...baseSettings, trainer: false });
    normalEngine.startNewGame();
    normalEngine.lives = 1;
    normalEngine.player.invulnTimer = 0;
    const enemy2 = normalEngine.enemies[0];
    normalEngine.player.x = enemy2.x;
    normalEngine.player.y = enemy2.y;
    normalEngine.step(idleInput, 1 / 60);
    expect(normalEngine.lives).toBe(0);
    expect(normalEngine.phase).toBe('gameover');
    expect(normalEngine.currentRoomId).toBe(11); // Blubber busters!
  });
});
