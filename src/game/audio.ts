import { resolvePublicUrl } from './assets';
import type { AudioMode } from './types';

export type SfxId =
  | 'chime'
  | 'munch'
  | 'jump'
  | 'pickup'
  | 'step'
  | 'boing'
  | 'voice_a'
  | 'burp'
  | 'hurt';

const SFX_URLS: Record<SfxId, string> = {
  chime: resolvePublicUrl('assets/audio/sfx_00_chime.wav'),
  munch: resolvePublicUrl('assets/audio/sfx_01_munch.wav'),
  jump: resolvePublicUrl('assets/audio/sfx_02_jump.wav'),
  pickup: resolvePublicUrl('assets/audio/sfx_03_pickup.wav'),
  step: resolvePublicUrl('assets/audio/sfx_04_step.wav'),
  boing: resolvePublicUrl('assets/audio/sfx_05_boing.wav'),
  voice_a: resolvePublicUrl('assets/audio/sfx_06_voice_a.wav'),
  burp: resolvePublicUrl('assets/audio/sfx_09_burp.wav'),
  hurt: resolvePublicUrl('assets/audio/sfx_10_hurt.wav'),
};

// Cheerful 1988 British brass/arcade melody inspired by Ben Daglish's Chubby Gristle
const MELODY_HZ = [
  261.63, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66, 349.23,
  392.0, 523.25, 493.88, 440.0, 392.0, 329.63, 293.66, 261.63,
];
const BASS_HZ = [
  130.81, 130.81, 196.0, 196.0, 146.83, 146.83, 196.0, 196.0,
  174.61, 174.61, 164.81, 164.81, 146.83, 196.0, 130.81, 130.81,
];

export class GameAudio {
  private ctx: AudioContext | null = null;
  private buffers = new Map<SfxId, AudioBuffer>();
  private loading = false;
  private mode: AudioMode = 'amiga';
  private musicTimer: number | null = null;
  private musicStep = 0;

  setMode(mode: AudioMode): void {
    this.mode = mode;
    if (mode === 'amiga') {
      this.startMusic();
    } else {
      this.stopMusic();
    }
  }

  getMode(): AudioMode {
    return this.mode;
  }

  /** Unlock Web Audio on first user touch/click and preload the 11 extracted Amiga PCM WAVs. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.loading && this.buffers.size === 0) {
      this.loading = true;
      void this.preloadAll();
    }
    if (this.mode === 'amiga') {
      this.startMusic();
    }
  }

  private async preloadAll(): Promise<void> {
    if (!this.ctx) return;
    await Promise.all(
      (Object.entries(SFX_URLS) as [SfxId, string][]).map(async ([id, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const buf = await this.ctx!.decodeAudioData(arr);
          this.buffers.set(id, buf);
        } catch {
          // Graceful fallback to Web Audio synth if offline/blocked
        }
      })
    );
  }

  play(id: SfxId, volume = 0.55): void {
    if (this.mode === 'muted' || !this.ctx || this.ctx.state !== 'running') return;
    const buf = this.buffers.get(id);
    if (buf) {
      const src = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      src.buffer = buf;
      gain.gain.value = volume;
      src.connect(gain);
      gain.connect(this.ctx.destination);
      src.start();
      return;
    }
    this.playSynthFallback(id, volume * 0.4);
  }

  private playSynthFallback(id: SfxId, volume: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = id === 'hurt' ? 'sawtooth' : 'triangle';
    const f0 = id === 'jump' ? 240 : id === 'munch' ? 420 : id === 'hurt' ? 180 : 520;
    const f1 = id === 'jump' ? 520 : id === 'munch' ? 660 : id === 'hurt' ? 75 : 780;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f1, now + 0.12);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  startMusic(): void {
    if (typeof window === 'undefined' || this.musicTimer !== null || this.mode !== 'amiga') return;
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.mode !== 'amiga') return;
      const now = this.ctx.currentTime;
      const idx = this.musicStep % MELODY_HZ.length;
      this.musicStep++;

      // Bouncy brass lead
      const lead = this.ctx.createOscillator();
      const leadGain = this.ctx.createGain();
      lead.type = 'square';
      lead.frequency.setValueAtTime(MELODY_HZ[idx], now);
      leadGain.gain.setValueAtTime(0.032, now);
      leadGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      lead.connect(leadGain);
      leadGain.connect(this.ctx.destination);
      lead.start(now);
      lead.stop(now + 0.19);

      // Oompah tuba bass
      const bass = this.ctx.createOscillator();
      const bassGain = this.ctx.createGain();
      bass.type = 'triangle';
      bass.frequency.setValueAtTime(BASS_HZ[idx], now);
      bassGain.gain.setValueAtTime(0.055, now);
      bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      bass.connect(bassGain);
      bassGain.connect(this.ctx.destination);
      bass.start(now);
      bass.stop(now + 0.22);
    }, 220);
  }

  stopMusic(): void {
    if (this.musicTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}
