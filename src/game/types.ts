export type PhysicsMode = 'modern' | 'classic';
export type ControlStyle = 'dpad' | 'stick';
export type AudioMode = 'amiga' | 'sfx_only' | 'muted';
export type ArtLayerMode = 'hd' | 'rom1988' | 'collision';
export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type EnemyKind =
  | 'traffic_warden'
  | 'housewife'
  | 'bmx_kid'
  | 'trolley'
  | 'waiter'
  | 'crusher'
  | 'sewer_rat';

export type FoodIcon =
  | 'pie'
  | 'sausage'
  | 'doughnut'
  | 'chips'
  | 'egg'
  | 'burger'
  | 'cake'
  | 'chicken'
  | 'cheese'
  | 'fryup'
  | 'pint';

export interface RoomExits {
  up: number | null;
  down: number | null;
  left: number | null;
  right: number | null;
}

export interface FoodDef {
  id: string;
  name: string;
  icon: FoodIcon;
  lbs: number;
  col: number;
  row: number;
}

export interface ItemDef {
  id: string;
  name: string;
  icon: string;
  helpful: boolean;
  col: number;
  row: number;
  hint: string;
}

export interface EnemyDef {
  id: string;
  kind: EnemyKind;
  col: number;
  row: number;
  minCol: number;
  maxCol: number;
  speed: number;
}

export interface RoomData {
  id: number;
  key: string;
  name: string;
  subtitle: string;
  theme: string;
  skyColor: string;
  accentColor: string;
  exits: RoomExits;
  spawn: { col: number; row: number };
  collision: string[]; // 20 rows x 16 cols
  romTileIds: number[][];
  foods: FoodDef[];
  items: ItemDef[];
  enemies: EnemyDef[];
}

export interface WorldData {
  meta: {
    title: string;
    originalYear: number;
    originalDeveloper: string;
    sourceDisk: string;
    decrunchedBytes: number;
    checksumRemainder: number;
    gridCols: number;
    gridRows: number;
    tilePixelAspect: number;
    startWeightLbs: number;
    targetWeightLbs: number;
    endingStory: string;
    paletteHex: string[];
  };
  audio: Record<string, { file: string; sampleRate: number; frames: number; durationMs: number }>;
  rooms: RoomData[];
}

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
  jumpJustPressed: boolean;
  use: boolean;
  useJustPressed: boolean;
}

export interface PlayerState {
  /** Position in tile units (0..16 horizontally, 0..20 vertically), representing feet center */
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  onGround: boolean;
  onLadder: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  fallStartY: number;
  invulnTimer: number;
  animTime: number;
  munchTimer: number;
  squashX: number;
  squashY: number;
}

export interface ActiveEnemy {
  def: EnemyDef;
  x: number;
  y: number;
  dir: 1 | -1;
  halted: boolean;
  animTime: number;
  shovelCooldown: number;
}

export interface FloatingPopup {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export type TouchVisibility = 'auto' | 'always' | 'hidden';

export interface GameSettings {
  physicsMode: PhysicsMode;
  trainer: boolean;
  controlStyle: ControlStyle;
  touchVisibility: TouchVisibility;
  leftHanded: boolean;
  haptics: boolean;
  audioMode: AudioMode;
  artLayer: ArtLayerMode;
}

export interface ArtAssetEntry {
  id: string;
  category: string;
  status: 'SYNCED' | 'FALLBACK';
  url: string | null;
  width: number;
  height: number;
  grid: [number, number];
  fps: number;
  updatedAt: string | null;
}

export interface ArtManifest {
  schemaVersion: number;
  generatedAt: string;
  totalAssets: number;
  syncedAssets: number;
  fallbackAssets: number;
  googleDoc: {
    docId: string | null;
    docUrl: string | null;
    driveFolderId: string | null;
  };
  assets: Record<string, ArtAssetEntry>;
}
