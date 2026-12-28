import type { ArtAssetEntry, ArtManifest } from './types';

export interface LoadedAsset {
  entry: ArtAssetEntry;
  image: HTMLImageElement;
}

const BASE = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';

export function resolvePublicUrl(path: string): string {
  const clean = path.replace(/^\/+/, '');
  return BASE.endsWith('/') ? `${BASE}${clean}` : `${BASE}/${clean}`;
}

export class AssetStore {
  manifest: ArtManifest | null = null;
  private geminiImages = new Map<string, LoadedAsset>();
  private romRoomImages = new Map<number, HTMLImageElement>();

  async loadManifest(url = resolvePublicUrl('assets/manifest.json')): Promise<ArtManifest | null> {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return null;
      const data = (await res.json()) as ArtManifest;
      this.manifest = data;

      // Preload all synced Gemini HD images in background
      const entries = Object.values(data.assets).filter((a) => a.status === 'SYNCED' && a.url);
      await Promise.all(
        entries.map(
          (entry) =>
            new Promise<void>((resolve) => {
              const img = new Image();
              img.onload = () => {
                this.geminiImages.set(entry.id, { entry, image: img });
                resolve();
              };
              img.onerror = () => resolve();
              img.src = resolvePublicUrl(entry.url!);
            })
        )
      );
      return data;
    } catch {
      return null;
    }
  }

  getGeminiAsset(id: string): LoadedAsset | null {
    return this.geminiImages.get(id) ?? null;
  }

  /** Lazily load an original 1988 Amiga ROM reference render for a room (0..19). */
  getRomRoomImage(roomId: number): HTMLImageElement | null {
    const existing = this.romRoomImages.get(roomId);
    if (existing) {
      return existing.complete && existing.naturalWidth > 0 ? existing : null;
    }
    if (typeof Image === 'undefined') return null;
    const img = new Image();
    img.src = resolvePublicUrl(`assets/rom_rooms/room_${String(roomId).padStart(2, '0')}.png`);
    this.romRoomImages.set(roomId, img);
    return null;
  }
}
