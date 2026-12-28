import './styles/main.css';
import worldRaw from './data/world.json';
import { AssetStore, resolvePublicUrl } from './game/assets';
import { GameAudio } from './game/audio';
import { ChubbyGristleEngine } from './game/engine';
import { InputManager } from './game/input';
import { GameRenderer } from './game/renderer';
import type {
  ArtLayerMode,
  AudioMode,
  ControlStyle,
  GamePhase,
  GameSettings,
  PhysicsMode,
  TouchVisibility,
  WorldData,
} from './game/types';
import { TouchControls } from './ui/TouchControls';

const SETTINGS_KEY = 'chubby_gristle_settings_v1';

const defaultSettings: GameSettings = {
  physicsMode: 'modern',
  trainer: false,
  controlStyle: 'dpad',
  touchVisibility: 'auto',
  leftHanded: false,
  haptics: true,
  audioMode: 'amiga',
  artLayer: 'hd',
};

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...defaultSettings };
    return { ...defaultSettings, ...(JSON.parse(raw) as Partial<GameSettings>) };
  } catch {
    return { ...defaultSettings };
  }
}

function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

function boot(): void {
  const world = worldRaw as unknown as WorldData;
  const settings = loadSettings();
  const assets = new AssetStore();
  const audio = new GameAudio();
  const input = new InputManager();
  input.attachKeyboard();
  audio.setMode(settings.audioMode);

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const renderer = new GameRenderer(canvas, assets);

  // DOM References (initialized before engine so initial onHudChange callback is safe)
  const hudRoomNum = document.getElementById('hud-room-num')!;
  const hudRoomTitle = document.getElementById('hud-room-title')!;
  const hudScore = document.getElementById('hud-score')!;
  const hudLives = document.getElementById('hud-lives')!;
  const hudModeTag = document.getElementById('hud-mode-tag')!;
  const hudWeight = document.getElementById('hud-weight')!;
  const hudInventory = document.getElementById('hud-inventory')!;
  const scaleFill = document.getElementById('scale-fill')!;
  const scaleNeedle = document.getElementById('scale-needle')!;
  const deckRoomTip = document.getElementById('deck-room-tip')!;

  const screenOverlay = document.getElementById('screen-overlay')!;
  const overlayTitle = document.getElementById('overlay-title')!;
  const overlaySubtitle = document.getElementById('overlay-subtitle')!;
  const btnStartGame = document.getElementById('btn-start-game')!;
  const btnModeModern = document.getElementById('btn-mode-modern')!;
  const btnModeClassic = document.getElementById('btn-mode-classic')!;
  const chkTrainerTitle = document.getElementById('chk-trainer-title') as HTMLInputElement;

  const settingsModal = document.getElementById('settings-modal')!;
  const mapModal = document.getElementById('map-modal')!;
  const selPhysics = document.getElementById('sel-physics-mode') as HTMLSelectElement;
  const chkTrainer = document.getElementById('chk-trainer') as HTMLInputElement;
  const selControlStyle = document.getElementById('sel-control-style') as HTMLSelectElement;
  const selTouchVisibility = document.getElementById('sel-touch-visibility') as HTMLSelectElement;
  const chkLeftHanded = document.getElementById('chk-left-handed') as HTMLInputElement;
  const chkHaptics = document.getElementById('chk-haptics') as HTMLInputElement;
  const selAudio = document.getElementById('sel-audio-mode') as HTMLSelectElement;
  const selArtLayer = document.getElementById('sel-art-layer') as HTMLSelectElement;
  const btnRomViewMini = document.getElementById('btn-rom-view-mini')!;
  const btnFullscreen = document.getElementById('btn-fullscreen')!;
  const btnStartFullscreen = document.getElementById('btn-start-fullscreen')!;
  const touchDeckEl = document.getElementById('touch-deck')!;

  const isCoarsePointer = () =>
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);

  let isFullscreenMode = false;
  let nativeFullscreenAt = 0;

  function applyFullscreenVisuals(): void {
    document.body.classList.toggle('fullscreen-mode', isFullscreenMode);
    btnFullscreen.classList.toggle('active', isFullscreenMode);
    btnFullscreen.textContent = isFullscreenMode ? '✕' : '⛶';
    btnFullscreen.title = isFullscreenMode ? 'Exit Full Screen (F)' : 'Enter Full Screen (F)';

    // Decide whether on-screen touch controls should be shown
    const vis = engine.settings.touchVisibility;
    const hideDeck =
      vis === 'hidden' || (vis === 'auto' && isFullscreenMode && !isCoarsePointer());
    touchDeckEl.classList.toggle('controls-hidden', hideDeck);
  }

  async function setFullscreen(enable: boolean): Promise<void> {
    isFullscreenMode = enable;
    if (!enable) {
      nativeFullscreenAt = 0;
    }
    applyFullscreenVisuals();
    try {
      if (enable && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        if (document.fullscreenElement) {
          nativeFullscreenAt = performance.now();
        }
      } else if (!enable && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Graceful edge-to-edge CSS fullscreen fallback (e.g. iOS Safari or sandboxed webviews)
      nativeFullscreenAt = 0;
    }
  }

  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) {
      nativeFullscreenAt = performance.now();
      if (!isFullscreenMode) {
        isFullscreenMode = true;
        applyFullscreenVisuals();
      }
    } else if (nativeFullscreenAt > 0 && performance.now() - nativeFullscreenAt > 400) {
      // User exited genuine native fullscreen (e.g. via OS Escape key)
      nativeFullscreenAt = 0;
      isFullscreenMode = false;
      applyFullscreenVisuals();
    }
  });

  const engine = new ChubbyGristleEngine(world, settings, {
    onSfx: (id) => audio.play(id),
    onHudChange: () => syncHud(),
    onPhaseChange: (phase) => syncOverlay(phase),
  });

  const touchControls = new TouchControls({
    input,
    onAnyInteraction: () => audio.unlock(),
    getHapticsEnabled: () => engine.settings.haptics,
  });
  touchControls.setStyle(settings.controlStyle, settings.leftHanded);

  function syncSettingsUI(): void {
    selPhysics.value = engine.settings.physicsMode;
    chkTrainer.checked = engine.settings.trainer;
    chkTrainerTitle.checked = engine.settings.trainer;
    selControlStyle.value = engine.settings.controlStyle;
    selTouchVisibility.value = engine.settings.touchVisibility;
    chkLeftHanded.checked = engine.settings.leftHanded;
    chkHaptics.checked = engine.settings.haptics;
    selAudio.value = engine.settings.audioMode;
    selArtLayer.value = engine.settings.artLayer;
    btnModeModern.classList.toggle('active', engine.settings.physicsMode === 'modern');
    btnModeClassic.classList.toggle('active', engine.settings.physicsMode === 'classic');
    btnRomViewMini.classList.toggle('active', engine.settings.artLayer === 'rom1988');
    touchControls.setStyle(engine.settings.controlStyle, engine.settings.leftHanded);
    audio.setMode(engine.settings.audioMode);
    applyFullscreenVisuals();
    saveSettings(engine.settings);
    syncHud();
  }

  function syncHud(): void {
    const room = engine.currentRoom;
    hudRoomNum.textContent = `${String(room.id + 1).padStart(2, '0')}/20`;
    hudRoomTitle.textContent = room.name;
    deckRoomTip.textContent = room.subtitle;
    hudScore.textContent = `SCORE ${String(engine.score).padStart(5, '0')}`;
    hudLives.textContent = engine.settings.trainer ? '∞ TRAINER' : '♥'.repeat(Math.max(0, engine.lives));
    hudModeTag.textContent = engine.settings.physicsMode === 'modern' ? 'MODERN' : '1988 CLASSIC';

    const pct = Math.round(engine.weightProgress * 100);
    hudWeight.textContent = `${engine.weightLbs} lbs`;
    scaleFill.style.width = `${Math.max(4, pct)}%`;
    scaleNeedle.style.left = `${Math.max(2, Math.min(96, pct))}%`;

    hudInventory.innerHTML = engine.inventory
      .map((item) => `<span class="inv-badge" title="${item.name}">${item.name.split(' ')[0]}</span>`)
      .join('');
  }

  function syncOverlay(phase: GamePhase): void {
    if (phase === 'playing') {
      screenOverlay.classList.add('hidden');
      return;
    }
    screenOverlay.classList.remove('hidden');

    if (phase === 'title') {
      overlayTitle.textContent = 'CHUBBY GRISTLE';
      overlaySubtitle.innerHTML =
        "Munch your way across all 20 British high-street screens from your Amiga ROM and hit <strong>1 TON (2,240 lbs)</strong> to earn Mrs. Fatima Gristle's Steak &amp; Kidney Pie!";
      btnStartFullscreen.textContent = '⛶ PLAY FULL SCREEN';
      btnStartGame.textContent = 'PLAY WINDOWED';
    } else if (phase === 'paused') {
      overlayTitle.textContent = 'TEA BREAK (PAUSED)';
      overlaySubtitle.textContent = `Currently at ${engine.weightLbs} lbs in "${engine.currentRoom.name}".`;
      btnStartFullscreen.textContent = '⛶ RESUME FULL SCREEN';
      btnStartGame.textContent = 'RESUME';
    } else if (phase === 'victory') {
      overlayTitle.textContent = 'ONE TON CHAMPION!';
      overlaySubtitle.textContent = `${world.meta.endingStory} Final Score: ${engine.score}.`;
      btnStartFullscreen.textContent = '⛶ PLAY AGAIN FULL SCREEN';
      btnStartGame.textContent = 'PLAY AGAIN';
    } else if (phase === 'gameover') {
      overlayTitle.textContent = 'OFF TO THE HEALTH FARM!';
      overlaySubtitle.textContent = `Not enough gristle, mate! You reached ${engine.weightLbs} lbs before ending up at Blubber Busters. Score: ${engine.score}.`;
      btnStartFullscreen.textContent = '⛶ RETRY FULL SCREEN';
      btnStartGame.textContent = 'TRY AGAIN';
    }
  }

  function renderArtSyncStatus(): void {
    const summaryEl = document.getElementById('art-sync-summary')!;
    const listEl = document.getElementById('art-sync-list')!;
    const m = assets.manifest;
    if (!m) {
      summaryEl.textContent = 'Art manifest not loaded — using built-in HD 2D British-comic artwork.';
      listEl.innerHTML = '';
      return;
    }
    const docLink = m.googleDoc?.docUrl
      ? ` • <a href="${m.googleDoc.docUrl}" target="_blank" rel="noopener">Open Live Google Doc</a>`
      : '';
    summaryEl.innerHTML = `${m.syncedAssets}/${m.totalAssets} Gemini HD assets synced (${m.fallbackAssets} active HD cartoon fallbacks)${docLink}`;
    listEl.innerHTML = Object.values(m.assets)
      .map(
        (a) =>
          `<div class="art-tag ${a.status === 'SYNCED' ? 'synced' : ''}"><span>${a.id}</span><span>${a.status}</span></div>`
      )
      .join('');
  }

  function renderWorldMap(): void {
    const grid = document.getElementById('world-map-grid')!;
    grid.innerHTML = '';
    for (const r of world.rooms) {
      const remaining = r.foods.filter((f) => !engine.eatenFoodIds.has(f.id)).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `map-room-btn ${r.id === engine.currentRoomId ? 'current' : ''} ${engine.visitedRooms.has(r.id) ? 'visited' : ''}`;
      btn.innerHTML = `
        <span class="map-room-num">ROOM ${String(r.id + 1).padStart(2, '0')} • ${r.theme.toUpperCase()}</span>
        <span class="map-room-name">${r.name}</span>
        <span class="map-room-food">${remaining}/${r.foods.length} grub left</span>
      `;
      btn.addEventListener('click', () => {
        audio.unlock();
        if (engine.phase === 'title') {
          engine.startNewGame();
        }
        engine.warpToRoom(r.id);
        mapModal.classList.add('hidden');
      });
      grid.appendChild(btn);
    }
  }

  // Event Listeners
  btnStartFullscreen.addEventListener('click', () => {
    audio.unlock();
    void setFullscreen(true);
    if (engine.phase === 'paused') {
      engine.togglePause();
    } else {
      engine.startNewGame();
    }
  });

  btnStartGame.addEventListener('click', () => {
    audio.unlock();
    if (engine.phase === 'paused') {
      engine.togglePause();
    } else {
      engine.startNewGame();
    }
  });

  btnFullscreen.addEventListener('click', () => {
    void setFullscreen(!isFullscreenMode);
  });

  btnModeModern.addEventListener('click', () => {
    engine.settings.physicsMode = 'modern';
    syncSettingsUI();
  });
  btnModeClassic.addEventListener('click', () => {
    engine.settings.physicsMode = 'classic';
    syncSettingsUI();
  });
  chkTrainerTitle.addEventListener('change', () => {
    engine.settings.trainer = chkTrainerTitle.checked;
    syncSettingsUI();
  });

  document.getElementById('btn-open-art-sync')!.addEventListener('click', () => {
    renderArtSyncStatus();
    settingsModal.classList.remove('hidden');
  });
  document.getElementById('btn-settings')!.addEventListener('click', () => {
    renderArtSyncStatus();
    settingsModal.classList.remove('hidden');
  });
  document.getElementById('btn-close-settings')!.addEventListener('click', () => {
    settingsModal.classList.add('hidden');
  });
  document.getElementById('btn-map')!.addEventListener('click', () => {
    renderWorldMap();
    mapModal.classList.remove('hidden');
  });
  document.getElementById('btn-close-map')!.addEventListener('click', () => {
    mapModal.classList.add('hidden');
  });
  document.getElementById('btn-pause-mini')!.addEventListener('click', () => {
    engine.togglePause();
  });
  btnRomViewMini.addEventListener('click', () => {
    engine.settings.artLayer = engine.settings.artLayer === 'rom1988' ? 'hd' : 'rom1988';
    syncSettingsUI();
  });

  selPhysics.addEventListener('change', () => {
    engine.settings.physicsMode = selPhysics.value as PhysicsMode;
    syncSettingsUI();
  });
  chkTrainer.addEventListener('change', () => {
    engine.settings.trainer = chkTrainer.checked;
    syncSettingsUI();
  });
  selControlStyle.addEventListener('change', () => {
    engine.settings.controlStyle = selControlStyle.value as ControlStyle;
    syncSettingsUI();
  });
  selTouchVisibility.addEventListener('change', () => {
    engine.settings.touchVisibility = selTouchVisibility.value as TouchVisibility;
    syncSettingsUI();
  });
  chkLeftHanded.addEventListener('change', () => {
    engine.settings.leftHanded = chkLeftHanded.checked;
    syncSettingsUI();
  });
  chkHaptics.addEventListener('change', () => {
    engine.settings.haptics = chkHaptics.checked;
    syncSettingsUI();
  });
  selAudio.addEventListener('change', () => {
    engine.settings.audioMode = selAudio.value as AudioMode;
    syncSettingsUI();
  });
  selArtLayer.addEventListener('change', () => {
    engine.settings.artLayer = selArtLayer.value as ArtLayerMode;
    syncSettingsUI();
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyF') {
      e.preventDefault();
      void setFullscreen(!isFullscreenMode);
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!settingsModal.classList.contains('hidden')) {
        settingsModal.classList.add('hidden');
      } else if (!mapModal.classList.contains('hidden')) {
        mapModal.classList.add('hidden');
      } else {
        engine.togglePause();
      }
    }
  });

  // Load Gemini Art Manifest & Register PWA Service Worker
  const overlayBanner = document.getElementById('overlay-banner') as HTMLImageElement | null;
  void assets.loadManifest().then(() => {
    renderArtSyncStatus();
    const banner = assets.getGeminiAsset('title_banner');
    if (overlayBanner && banner?.entry.url) {
      overlayBanner.src = resolvePublicUrl(banner.entry.url);
      overlayBanner.classList.remove('hidden');
    }
  });
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(resolvePublicUrl('sw.js')).catch(() => undefined);
    });
  }

  syncSettingsUI();
  syncOverlay(engine.phase);

  // Fixed-timestep 60 Hz game loop
  let lastTs = performance.now();
  const frame = (ts: number): void => {
    const dt = (ts - lastTs) / 1000;
    lastTs = ts;
    const polled = input.poll();
    engine.step(polled, dt);
    renderer.render(engine);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

boot();
