import type { InputState } from './types';

export class InputManager {
  private keys = new Set<string>();
  private touchDirs = { left: false, right: false, up: false, down: false };
  private touchJump = false;
  private touchUse = false;
  private prevJump = false;
  private prevUse = false;

  attachKeyboard(): void {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.resetAll);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }
    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  resetAll = (): void => {
    this.keys.clear();
    this.touchDirs = { left: false, right: false, up: false, down: false };
    this.touchJump = false;
    this.touchUse = false;
  };

  setTouchDirection(dir: 'left' | 'right' | 'up' | 'down', active: boolean): void {
    this.touchDirs[dir] = active;
  }

  setTouchDirections(dirs: { left: boolean; right: boolean; up: boolean; down: boolean }): void {
    this.touchDirs = { ...dirs };
  }

  setTouchAction(action: 'jump' | 'use', active: boolean): void {
    if (action === 'jump') this.touchJump = active;
    if (action === 'use') this.touchUse = active;
  }

  poll(): InputState {
    // Poll first connected Gamepad if present
    let gpLeft = false;
    let gpRight = false;
    let gpUp = false;
    let gpDown = false;
    let gpJump = false;
    let gpUse = false;
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads?.[0];
    if (pad) {
      gpLeft = (pad.axes[0] ?? 0) < -0.35 || Boolean(pad.buttons[14]?.pressed);
      gpRight = (pad.axes[0] ?? 0) > 0.35 || Boolean(pad.buttons[15]?.pressed);
      gpUp = (pad.axes[1] ?? 0) < -0.35 || Boolean(pad.buttons[12]?.pressed);
      gpDown = (pad.axes[1] ?? 0) > 0.35 || Boolean(pad.buttons[13]?.pressed);
      gpJump = Boolean(pad.buttons[0]?.pressed || pad.buttons[1]?.pressed);
      gpUse = Boolean(pad.buttons[2]?.pressed || pad.buttons[3]?.pressed);
    }

    const left = this.touchDirs.left || gpLeft || this.keys.has('ArrowLeft') || this.keys.has('KeyA');
    const right = this.touchDirs.right || gpRight || this.keys.has('ArrowRight') || this.keys.has('KeyD');
    const up = this.touchDirs.up || gpUp || this.keys.has('ArrowUp') || this.keys.has('KeyW');
    const down = this.touchDirs.down || gpDown || this.keys.has('ArrowDown') || this.keys.has('KeyS');
    const jump = this.touchJump || gpJump || this.keys.has('Space') || this.keys.has('KeyZ');
    const use = this.touchUse || gpUse || this.keys.has('KeyE') || this.keys.has('KeyX') || this.keys.has('ShiftLeft');

    const jumpJustPressed = jump && !this.prevJump;
    const useJustPressed = use && !this.prevUse;
    this.prevJump = jump;
    this.prevUse = use;

    return { left, right, up, down, jump, jumpJustPressed, use, useJustPressed };
  }
}
