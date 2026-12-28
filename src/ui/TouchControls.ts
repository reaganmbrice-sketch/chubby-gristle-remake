import type { InputManager } from '../game/input';
import type { ControlStyle } from '../game/types';

export interface TouchControlsOptions {
  input: InputManager;
  onAnyInteraction: () => void;
  getHapticsEnabled: () => boolean;
}

/**
 * Ergonomic mobile touch controller supporting both a slide-across 4-way D-Pad
 * and a floating analog thumbstick, plus multi-touch JUMP and USE arcade buttons.
 */
export class TouchControls {
  private input: InputManager;
  private onAnyInteraction: () => void;
  private getHapticsEnabled: () => boolean;
  private deckEl: HTMLElement;
  private dpadEl: HTMLElement;
  private stickZoneEl: HTMLElement;
  private stickKnobEl: HTMLElement;
  private stickPointerId: number | null = null;
  private dpadPointerId: number | null = null;

  constructor(opts: TouchControlsOptions) {
    this.input = opts.input;
    this.onAnyInteraction = opts.onAnyInteraction;
    this.getHapticsEnabled = opts.getHapticsEnabled;
    this.deckEl = document.getElementById('touch-deck')!;
    this.dpadEl = document.getElementById('dpad-pad')!;
    this.stickZoneEl = document.getElementById('thumbstick-zone')!;
    this.stickKnobEl = document.getElementById('thumbstick-knob')!;

    this.bindDpad();
    this.bindThumbstick();
    this.bindActionButton('touch-jump', 'jump');
    this.bindActionButton('touch-use', 'use');
  }

  private vibrate(ms = 12): void {
    if (this.getHapticsEnabled() && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore on unsupported browsers
      }
    }
  }

  setStyle(style: ControlStyle, leftHanded: boolean): void {
    this.dpadEl.classList.toggle('hidden', style !== 'dpad');
    this.stickZoneEl.classList.toggle('hidden', style !== 'stick');
    this.deckEl.classList.toggle('left-handed', leftHanded);
  }

  private bindDpad(): void {
    const updateFromPoint = (clientX: number, clientY: number): void => {
      const rect = this.dpadEl.getBoundingClientRect();
      const dx = clientX - (rect.left + rect.width / 2);
      const dy = clientY - (rect.top + rect.height / 2);
      const dead = 14;
      const dirs = {
        left: dx < -dead && Math.abs(dx) >= Math.abs(dy) * 0.55,
        right: dx > dead && Math.abs(dx) >= Math.abs(dy) * 0.55,
        up: dy < -dead && Math.abs(dy) >= Math.abs(dx) * 0.55,
        down: dy > dead && Math.abs(dy) >= Math.abs(dx) * 0.55,
      };
      this.input.setTouchDirections(dirs);
      this.syncDpadVisuals(dirs);
    };

    const release = (): void => {
      this.dpadPointerId = null;
      const cleared = { left: false, right: false, up: false, down: false };
      this.input.setTouchDirections(cleared);
      this.syncDpadVisuals(cleared);
    };

    this.dpadEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.onAnyInteraction();
      this.vibrate(10);
      this.dpadPointerId = e.pointerId;
      this.dpadEl.setPointerCapture?.(e.pointerId);
      updateFromPoint(e.clientX, e.clientY);
    });

    this.dpadEl.addEventListener('pointermove', (e) => {
      if (this.dpadPointerId !== e.pointerId) return;
      e.preventDefault();
      updateFromPoint(e.clientX, e.clientY);
    });

    this.dpadEl.addEventListener('pointerup', (e) => {
      if (this.dpadPointerId === e.pointerId) release();
    });
    this.dpadEl.addEventListener('pointercancel', release);
  }

  private syncDpadVisuals(dirs: { left: boolean; right: boolean; up: boolean; down: boolean }): void {
    document.getElementById('touch-up')?.classList.toggle('pressed', dirs.up);
    document.getElementById('touch-down')?.classList.toggle('pressed', dirs.down);
    document.getElementById('touch-left-btn')?.classList.toggle('pressed', dirs.left);
    document.getElementById('touch-right-btn')?.classList.toggle('pressed', dirs.right);
  }

  private bindThumbstick(): void {
    const maxRadius = 42;
    const updateStick = (clientX: number, clientY: number): void => {
      const rect = this.stickZoneEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      this.stickKnobEl.style.transform = `translate(${dx}px, ${dy}px)`;
      const dead = 12;
      this.input.setTouchDirections({
        left: dx < -dead,
        right: dx > dead,
        up: dy < -dead,
        down: dy > dead,
      });
    };

    const release = (): void => {
      this.stickPointerId = null;
      this.stickKnobEl.style.transform = 'translate(0px, 0px)';
      this.input.setTouchDirections({ left: false, right: false, up: false, down: false });
    };

    this.stickZoneEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.onAnyInteraction();
      this.vibrate(10);
      this.stickPointerId = e.pointerId;
      this.stickZoneEl.setPointerCapture?.(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    this.stickZoneEl.addEventListener('pointermove', (e) => {
      if (this.stickPointerId !== e.pointerId) return;
      e.preventDefault();
      updateStick(e.clientX, e.clientY);
    });
    this.stickZoneEl.addEventListener('pointerup', (e) => {
      if (this.stickPointerId === e.pointerId) release();
    });
    this.stickZoneEl.addEventListener('pointercancel', release);
  }

  private bindActionButton(elementId: string, action: 'jump' | 'use'): void {
    const btn = document.getElementById(elementId);
    if (!btn) return;
    let activePointer: number | null = null;

    const release = (): void => {
      activePointer = null;
      btn.classList.remove('pressed');
      this.input.setTouchAction(action, false);
    };

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.onAnyInteraction();
      this.vibrate(action === 'jump' ? 14 : 10);
      activePointer = e.pointerId;
      btn.setPointerCapture?.(e.pointerId);
      btn.classList.add('pressed');
      this.input.setTouchAction(action, true);
    });
    btn.addEventListener('pointerup', (e) => {
      if (activePointer === e.pointerId) release();
    });
    btn.addEventListener('pointercancel', release);
  }
}
