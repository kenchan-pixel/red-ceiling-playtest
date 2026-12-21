// Keyboard (non-modifier Z throttle down to avoid Chrome Ctrl+W/R/S), mouse assist,
// mobile touch controls, modal input guard, and unified effective throttle/AB state.

const SETTINGS_KEY = 'red_ceiling_settings_v1';

export const DEFAULT_SETTINGS = {
  flightMode: 'EASY',
  pitchSensitivity: 1.0,
  rollSensitivity: 1.0,
  yawSensitivity: 1.0,
  deadzone: 0.08,
  invertY: false,
  mouseAssist: false,
  fov: 68,
  touchMode: 'auto',
  volume: 0.65,
  autoLock: true,
  rearMirror: true,
  takeoffGuide: true,
  landingGuide: true,
};

export class FlightControls {
  constructor() {
    this.settings = this.loadSettings();
    this.keys = new Set();
    this.actions = new Set();
    this.pointer = { x: 0, y: 0, active: false, lmb: false, rmb: false };
    this.touch = {
      activeId: null,
      originX: 0,
      originY: 0,
      pitch: 0,
      roll: 0,
      yaw: 0,
      brkHold: false,
      fireHold: false,
    };
    this.throttle = 0.55;
    this.afterburner = false;
    this.airbrake = false;
    this.abHoldFromShift = 0;
    this.modalOpen = false;

    this._onKeyDown = this.handleKeyDown.bind(this);
    this._onKeyUp = this.handleKeyUp.bind(this);
    this._onWheel = this.handleWheel.bind(this);
    this._onMouseMove = this.handleMouseMove.bind(this);
    this._onMouseDown = this.handleMouseDown.bind(this);
    this._onMouseUp = this.handleMouseUp.bind(this);
    this._onContextMenu = (e) => e.preventDefault();
    this._onBlur = () => this.clearHeldInputs();
  }

  loadSettings() {
    try {
      const raw = globalThis.localStorage?.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  saveSettings() {
    try {
      globalThis.localStorage?.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage errors in sandboxed contexts.
    }
  }

  updateSettings(partial) {
    this.settings = { ...this.settings, ...partial };
    this.saveSettings();
  }

  resetSettings() {
    this.settings = { ...DEFAULT_SETTINGS };
    this.saveSettings();
    return this.settings;
  }

  setModalOpen(flag) {
    this.modalOpen = Boolean(flag);
    if (this.modalOpen) {
      this.clearHeldInputs();
      this.clearActions();
    }
  }

  clearHeldInputs() {
    this.keys.clear();
    this.pointer.lmb = false;
    this.pointer.rmb = false;
    this.touch.fireHold = false;
    this.touch.brkHold = false;
    this.touch.yaw = 0;
    this.touch.pitch = 0;
    this.touch.roll = 0;
    this.touch.activeId = null;
    this.abHoldFromShift = 0;
    const stickKnob = document.getElementById('touch-stick-knob');
    if (stickKnob) stickKnob.style.transform = 'translate(0px, 0px)';
    document.getElementById('touch-stick-base')?.classList.remove('dragging');
  }

  clearActions() {
    this.actions.clear();
  }

  resetFlightInputs(throttle = 0.55, afterburner = false) {
    this.clearHeldInputs();
    this.clearActions();
    this.airbrake = false;
    this.setAfterburner(afterburner);
    this.setThrottle(throttle);
    document.getElementById('tbtn-brk')?.classList.remove('active');
    document.getElementById('tbtn-fire')?.classList.remove('active');
  }

  setAfterburner(enabled) {
    this.afterburner = Boolean(enabled);
    if (this.afterburner && this.throttle < 0.85) {
      this.setThrottle(0.85);
    }
    this.syncPowerUI();
  }

  getEffectivePower() {
    const abActive = this.afterburner && this.throttle >= 0.72;
    return {
      throttle: abActive ? 1.0 : this.throttle,
      rawThrottle: this.throttle,
      afterburner: abActive,
    };
  }

  syncPowerUI() {
    const pct = Math.round(this.throttle * 100);
    const slider = document.getElementById('touch-throttle-slider');
    const valEl = document.getElementById('touch-throttle-val');
    const trackWrap = document.getElementById('touch-throttle-track');
    const fill = document.getElementById('touch-throttle-fill');
    const thumb = document.getElementById('touch-throttle-thumb');
    if (slider) slider.value = String(pct);
    if (valEl) valEl.textContent = this.afterburner ? 'AB' : `${pct}%`;
    trackWrap?.setAttribute('aria-valuenow', String(pct));
    if (fill) {
      fill.style.height = `${pct}%`;
      fill.classList.toggle('ab', this.afterburner);
    }
    if (thumb) {
      thumb.style.bottom = `${pct}%`;
      thumb.classList.toggle('ab', this.afterburner);
    }
    document.getElementById('tbtn-ab')?.classList.toggle('active', this.afterburner);
  }

  attach(canvas) {
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('blur', this._onBlur);
    if (canvas) {
      canvas.addEventListener('mousedown', this._onMouseDown);
      canvas.addEventListener('contextmenu', this._onContextMenu);
    }
    this.attachTouchUI();
  }

  attachTouchUI() {
    const stickZone = document.getElementById('touch-stick-zone');
    const stickBase = document.getElementById('touch-stick-base');
    const stickKnob = document.getElementById('touch-stick-knob');
    const throttleWrap = document.getElementById('touch-throttle-track');
    const slider = document.getElementById('touch-throttle-slider');

    if (stickZone && stickKnob) {
      let maxR = 40;
      const updateKnob = (dx, dy) => {
        const dist = Math.hypot(dx, dy);
        const clamped = dist > maxR ? maxR / dist : 1;
        const cx = dx * clamped;
        const cy = dy * clamped;
        stickKnob.style.transform = `translate(${cx}px, ${cy}px)`;
        this.touch.roll = cx / maxR;
        this.touch.pitch = cy / maxR;
      };

      stickZone.addEventListener('pointerdown', (e) => {
        if (this.modalOpen) return;
        e.preventDefault();
        maxR = Math.max(28, (stickBase?.getBoundingClientRect().width || 110) * 0.36);
        this.touch.activeId = e.pointerId;
        try { stickZone.setPointerCapture?.(e.pointerId); } catch {}
        stickBase?.classList.add('dragging');
        const rect = stickZone.getBoundingClientRect();
        this.touch.originX = rect.left + rect.width * 0.5;
        this.touch.originY = rect.top + rect.height * 0.5;
        updateKnob(e.clientX - this.touch.originX, e.clientY - this.touch.originY);
      });

      stickZone.addEventListener('pointermove', (e) => {
        if (this.modalOpen || e.pointerId !== this.touch.activeId) return;
        e.preventDefault();
        updateKnob(e.clientX - this.touch.originX, e.clientY - this.touch.originY);
      });

      const releaseStick = (e) => {
        if (e.pointerId !== this.touch.activeId) return;
        this.touch.activeId = null;
        this.touch.pitch = 0;
        this.touch.roll = 0;
        stickKnob.style.transform = 'translate(0px, 0px)';
        stickBase?.classList.remove('dragging');
      };
      stickZone.addEventListener('pointerup', releaseStick);
      stickZone.addEventListener('pointercancel', releaseStick);
    }

    if (throttleWrap) {
      let thrPointerId = null;
      const trackEl = throttleWrap.querySelector('.throttle-track') || throttleWrap;
      const setFromPointer = (clientY) => {
        const rect = trackEl.getBoundingClientRect();
        if (rect.height <= 0) return;
        const v = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
        this.setThrottle(v);
      };
      throttleWrap.addEventListener('pointerdown', (e) => {
        if (this.modalOpen) return;
        e.preventDefault();
        thrPointerId = e.pointerId;
        try { throttleWrap.setPointerCapture?.(e.pointerId); } catch {}
        setFromPointer(e.clientY);
      });
      throttleWrap.addEventListener('pointermove', (e) => {
        if (this.modalOpen || e.pointerId !== thrPointerId) return;
        e.preventDefault();
        setFromPointer(e.clientY);
      });
      const releaseThr = (e) => {
        if (e.pointerId === thrPointerId) thrPointerId = null;
      };
      throttleWrap.addEventListener('pointerup', releaseThr);
      throttleWrap.addEventListener('pointercancel', releaseThr);
    }

    if (slider) {
      slider.addEventListener('input', () => {
        const v = Number(slider.value) / 100;
        this.setThrottle(v);
      });
    }

    const bindHold = (id, onDown, onUp) => {
      const el = document.getElementById(id);
      if (!el) return;
      let activeId = null;
      const start = (e) => {
        if (this.modalOpen) return;
        e.preventDefault();
        activeId = e.pointerId;
        try { el.setPointerCapture?.(e.pointerId); } catch {}
        el.classList.add('active');
        onDown();
      };
      const end = (e) => {
        if (activeId !== null && e.pointerId !== activeId) return;
        activeId = null;
        el.classList.remove('active');
        onUp();
      };
      el.addEventListener('pointerdown', start);
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    };

    const bindTap = (id, fn) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        if (this.modalOpen) return;
        e.preventDefault();
        fn();
      });
    };

    bindHold('tbtn-fire', () => {
      this.touch.fireHold = true;
      this.actions.add('fireOrCatapult');
    }, () => { this.touch.fireHold = false; });

    bindHold('tbtn-yaw-l', () => { this.touch.yaw = 1; }, () => { this.touch.yaw = 0; });
    bindHold('tbtn-yaw-r', () => { this.touch.yaw = -1; }, () => { this.touch.yaw = 0; });
    bindHold('tbtn-brk', () => { this.touch.brkHold = true; }, () => { this.touch.brkHold = false; });

    bindTap('tbtn-ab', () => this.setAfterburner(!this.afterburner));
    bindTap('tbtn-msl', () => this.actions.add('missile'));
    bindTap('tbtn-lock', () => this.actions.add('cycleTarget'));
    bindTap('tbtn-flare', () => this.actions.add('flare'));
    bindTap('tbtn-gear', () => this.actions.add('gear'));
    bindTap('tbtn-flap', () => this.actions.add('flaps'));

    this.syncPowerUI();
  }

  shouldShowTouchUI() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('touch') === '1') return true;
    if (this.settings.touchMode === 'on') return true;
    if (this.settings.touchMode === 'off') return false;
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }

  isFormFocused() {
    const tag = document.activeElement?.tagName;
    return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
  }

  handleKeyDown(e) {
    if (document.querySelector('dialog[open]')) return;
    const code = e.code;
    if (code === 'Escape') {
      e.preventDefault();
      this.actions.add('settings');
      return;
    }

    if (this.modalOpen || this.isFormFocused()) {
      return;
    }

    // Never interfere with browser Ctrl+W / Ctrl+R / Ctrl+S / Ctrl+Tab shortcuts!
    if (e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) {
      e.preventDefault();
    }
    const isRepeat = this.keys.has(code);
    this.keys.add(code);

    if (isRepeat) return;
    if (code === 'Space') this.actions.add('fireOrCatapult');
    if (code === 'Tab') this.setAfterburner(!this.afterburner);
    if (code === 'KeyF') this.actions.add('flaps');
    if (code === 'KeyG') this.actions.add('gear');
    if (code === 'KeyB') this.airbrake = !this.airbrake;
    if (code === 'KeyT') this.actions.add('cycleTarget');
    if (code === 'KeyR') this.actions.add('missile');
    if (code === 'KeyX') this.actions.add('flare');
    if (code === 'KeyC') this.actions.add('camera');
    if (code === 'KeyV') this.actions.add('padlock');
    if (code === 'KeyP') this.actions.add('pause');
    if (code === 'KeyM') this.actions.add('toggleMode');
    if (/^Digit[1-4]$/.test(code)) this.actions.add('wing'+code.at(-1));
    if (code === 'KeyH') this.actions.add('isolate');
  }

  handleKeyUp(e) {
    this.keys.delete(e.code);
  }

  handleWheel(e) {
    if (this.modalOpen || this.isFormFocused()) return;
    const delta = e.deltaY < 0 ? 0.05 : -0.05;
    this.setThrottle(this.throttle + delta);
  }

  handleMouseMove(e) {
    if (this.modalOpen) return;
    const w = window.innerWidth || 1200;
    const h = window.innerHeight || 750;
    this.pointer.x = ((e.clientX / w) * 2 - 1);
    this.pointer.y = ((e.clientY / h) * 2 - 1);
    this.pointer.active = true;
  }

  handleMouseDown(e) {
    if (this.modalOpen || e.target?.closest?.('button,dialog,input,select,summary')) return;
    if (e.button === 0) {
      this.pointer.lmb = true;
      this.actions.add('fireOrCatapult');
    } else if (e.button === 2) {
      this.pointer.rmb = true;
      this.actions.add('missile');
    }
  }

  handleMouseUp(e) {
    if (e.button === 0) this.pointer.lmb = false;
    if (e.button === 2) this.pointer.rmb = false;
  }

  setThrottle(value) {
    this.throttle = Math.max(0, Math.min(1, value));
    if (this.throttle < 0.72 && this.afterburner) {
      this.afterburner = false;
    }
    this.syncPowerUI();
  }

  applyDeadzone(value) {
    const dz = this.settings.deadzone;
    const abs = Math.abs(value);
    if (abs <= dz) return 0;
    return Math.sign(value) * ((abs - dz) / (1 - dz));
  }

  consumeAction(name) {
    if (!this.actions.has(name)) return false;
    this.actions.delete(name);
    return true;
  }

  queueAction(name) {
    this.actions.add(name);
  }

  sample(dt) {
    if (this.modalOpen) {
      return {
        pitch: 0,
        roll: 0,
        yaw: 0,
        throttle: this.throttle,
        afterburner: false,
        airbrake: this.airbrake,
        firingGun: false,
        lookBack: false,
        flightMode: this.settings.flightMode,
      };
    }

    // Shift throttles UP (hold past 100% engages AB); Z / Minus throttles DOWN (safe in Chrome!).
    const throttleUp = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const throttleDown = this.keys.has('KeyZ') || this.keys.has('Minus');

    if (throttleUp) {
      if (this.throttle >= 0.995) {
        this.abHoldFromShift += dt;
        if (this.abHoldFromShift > 0.25 && !this.afterburner) this.setAfterburner(true);
      } else {
        this.setThrottle(this.throttle + dt * 0.62);
        this.abHoldFromShift = 0;
      }
    } else {
      this.abHoldFromShift = 0;
    }

    if (throttleDown) {
      if (this.afterburner) {
        this.setAfterburner(false);
      } else {
        this.setThrottle(this.throttle - dt * 0.68);
      }
    }

    let pitch = 0;
    let roll = 0;
    let yaw = 0;

    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) pitch += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) pitch -= 1;
    if (this.settings.invertY) pitch = -pitch;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) roll += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) roll -= 1;

    if (this.keys.has('KeyQ')) yaw += 1;
    if (this.keys.has('KeyE')) yaw -= 1;

    pitch += this.applyDeadzone(this.touch.pitch);
    roll -= this.applyDeadzone(this.touch.roll);
    yaw += this.touch.yaw;

    if (this.settings.mouseAssist && this.pointer.active && pitch === 0 && roll === 0) {
      pitch += this.applyDeadzone(this.pointer.y) * 0.55 * (this.settings.invertY ? -1 : 1);
      roll -= this.applyDeadzone(this.pointer.x) * 0.55;
    }

    pitch = Math.max(-1, Math.min(1, pitch)) * this.settings.pitchSensitivity;
    roll = Math.max(-1, Math.min(1, roll)) * this.settings.rollSensitivity;
    yaw = Math.max(-1, Math.min(1, yaw)) * this.settings.yawSensitivity;

    const power = this.getEffectivePower();
    const brakeActive = this.airbrake || this.touch.brkHold;
    const firingGun = this.keys.has('Space') || this.pointer.lmb || this.touch.fireHold;
    const lookBack = this.keys.has('KeyL');

    return {
      pitch: Math.max(-1.25, Math.min(1.25, pitch)),
      roll: Math.max(-1.25, Math.min(1.25, roll)),
      yaw: Math.max(-1.25, Math.min(1.25, yaw)),
      throttle: power.rawThrottle,
      afterburner: power.afterburner,
      airbrake: brakeActive,
      firingGun,
      lookBack,
      flightMode: this.settings.flightMode,
    };
  }
}
