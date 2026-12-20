// Fuel burn curve, sustained Over-G structural fatigue, blackout vignette, and hull damage model.

import { PHYSICS_CONSTANTS } from './aerodynamics.js';
import { RECOVERY_SITES } from './missions-data.js';

export class SystemsManager {
  constructor(spec) {
    this.spec = spec;
    this.fuelPct = 100;
    this.hullPct = 100;
    this.bingoFuel = false;
    this.overG = false;
    this.overGTimer = 0;
    this.gBlackout = 0;
    this.damageFlash = 0;
    this.ammoGun = spec.ammoGun;
    this.ammoMissile = spec.ammoMissile;
    this.ammoFlare = spec.ammoFlare;
    this.hitCause = null;
  }

  reset(fuelStart = 100) {
    this.fuelPct = fuelStart;
    this.hullPct = 100;
    this.bingoFuel = fuelStart <= 22;
    this.overG = false;
    this.overGTimer = 0;
    this.gBlackout = 0;
    this.damageFlash = 0;
    this.ammoGun = this.spec.ammoGun;
    this.ammoMissile = this.spec.ammoMissile;
    this.ammoFlare = this.spec.ammoFlare;
    this.hitCause = null;
  }

  refuelAndRepair() {
    this.fuelPct = 100;
    this.hullPct = 100;
    this.bingoFuel = false;
    this.overG = false;
    this.overGTimer = 0;
    this.gBlackout = 0;
    this.ammoGun = this.spec.ammoGun;
    this.ammoMissile = this.spec.ammoMissile;
    this.ammoFlare = this.spec.ammoFlare;
  }

  applyDamage(amount, cause = 'COMBAT HIT') {
    if (amount <= 0) return;
    this.hullPct = Math.max(0, this.hullPct - amount);
    this.damageFlash = Math.min(1, this.damageFlash + 0.65);
    this.hitCause = cause;
  }

  update(dt, physics, isActiveFlight) {
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);

    if (!isActiveFlight) {
      this.overG = false;
      this.gBlackout = Math.max(0, this.gBlackout - dt * 2.0);
      return;
    }

    // Realistic fuel consumption curve rewarding throttle discipline over constant AB.
    let burnPerSec;
    if (physics.afterburner && this.fuelPct > 0) {
      burnPerSec = 1.65;
    } else if (physics.throttle > 0.72) {
      burnPerSec = 0.34 + ((physics.throttle - 0.72) / 0.28) * 0.21;
    } else {
      burnPerSec = 0.14 + (physics.throttle / 0.72) * 0.2;
    }
    this.fuelPct = Math.max(0, this.fuelPct - burnPerSec * this.spec.fuelBurnScale * dt);
    this.bingoFuel = this.fuelPct <= 22;

    // Sustained Over-G damage above 8.8 G threshold.
    const absG = Math.abs(physics.gLoad);
    if (absG > PHYSICS_CONSTANTS.overGThreshold) {
      this.overG = true;
      this.overGTimer += dt;
      const excess = absG - PHYSICS_CONSTANTS.overGThreshold;
      if (this.overGTimer > 0.6) {
        this.hullPct = Math.max(0, this.hullPct - (2.2 + excess * 2.5) * dt);
        this.hitCause = 'STRUCTURAL OVER-G';
      }
      this.gBlackout = Math.min(0.68, this.gBlackout + dt * (0.35 + excess * 0.18));
    } else {
      this.overG = false;
      this.overGTimer = Math.max(0, this.overGTimer - dt * 1.4);
      const recoverRate = absG < 6.0 ? 0.65 : 0.2;
      this.gBlackout = Math.max(0, this.gBlackout - dt * recoverRate);
    }
  }

  getFuelDecision(physics, preferredSite = null) {
    const carrier = RECOVERY_SITES.carrier;
    const base = RECOVERY_SITES.airbase;
    const dCarrier = Math.hypot(physics.position.x - carrier.x, physics.position.z - carrier.z);
    const dBase = Math.hypot(physics.position.x - base.x, physics.position.z - base.z);
    const useCarrier = preferredSite === 'carrier'
      ? true
      : preferredSite === 'airbase'
        ? false
        : dCarrier <= dBase;
    const distM = useCarrier ? dCarrier : dBase;
    const distKm = distM / 1000;
    const siteLabel = useCarrier ? 'CV-14' : 'BASE';
    const cruiseSpeedMs = Math.max(125, Math.min(220, physics.speedMs || 165));
    const cruiseBurnPerSec = 0.34 * this.spec.fuelBurnScale;
    const neededPct = cruiseBurnPerSec * (distM / cruiseSpeedMs) + 4.0;
    const reservePct = Math.round(this.fuelPct - neededPct);
    const abDraining = Boolean(physics.afterburner && this.fuelPct > 0);

    let statusText = `RSV ${reservePct >= 0 ? '+' : ''}${reservePct}%`;
    let level = 'ok';
    if (this.bingoFuel || reservePct < 5) {
      statusText = reservePct < 0 ? `DEFICIT ${reservePct}%` : 'BINGO · RTB NOW';
      level = 'crit';
    } else if (abDraining) {
      statusText = `AB · RSV ${reservePct >= 0 ? '+' : ''}${reservePct}%`;
      level = 'warn';
    }
    return { siteLabel, distKm, reservePct, abDraining, statusText, level };
  }
}
