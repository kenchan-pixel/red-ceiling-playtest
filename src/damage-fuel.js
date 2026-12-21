// Fuel burn curve, 4-subsystem damage model, Over-G fatigue, leak tracking & alternate-field RTB decisions.

import { PHYSICS_CONSTANTS } from './aerodynamics.js';
import { RECOVERY_SITES } from './missions-data.js';

class AirframeDamageAndFuel {
  constructor(spec) {
    this.spec = spec;
    this.engineIsolated = false;
    this.fuelPct = 100;
    this.hullPct = this.launchHullPct = 100;
    this.subsystems = { engine: 100, control: 100, fuelSys: 100, radar: 100 };
    this.fuelLeakRate = 0;
    this.maxGSeen = 1.0;
    this.hitCount = 0;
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
    this.engineIsolated = false;
    this.fuelPct = fuelStart;
    this.hullPct = this.launchHullPct = 100;
    this.subsystems = { engine: 100, control: 100, fuelSys: 100, radar: 100 };
    this.fuelLeakRate = 0;
    this.maxGSeen = 1.0;
    this.hitCount = 0;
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
    this.engineIsolated = false;
    this.fuelPct = 100;
    this.hullPct = this.launchHullPct = 100;
    this.subsystems = { engine: 100, control: 100, fuelSys: 100, radar: 100 };
    this.fuelLeakRate = 0;
    this.bingoFuel = false;
    this.overG = false;
    this.overGTimer = 0;
    this.gBlackout = 0;
    this.ammoGun = this.spec.ammoGun;
    this.ammoMissile = this.spec.ammoMissile;
    this.ammoFlare = this.spec.ammoFlare;
  }

  startDamaged() {
    // Inherited damage affects flight, but only new losses count against the pilot.
    this.hullPct = this.launchHullPct = 61;
    this.subsystems.engine=54;
    this.subsystems.control=72;
    this.subsystems.fuelSys=36;
    this.refreshLeak();
  }

  refreshLeak(){
    this.fuelLeakRate=this.engineIsolated?0:Math.max(0,65-this.subsystems.fuelSys)*.36/65*(this.spec.leakScale??1);
  }

  get canIsolate(){return !this.engineIsolated && this.fuelLeakRate>0}

  isolateFeed(){
    if(!this.canIsolate)return false;
    this.engineIsolated=true;
    this.refreshLeak();
    return true;
  }

  get fuelScale(){
    return this.spec.fuelBurnScale*100/this.spec.tank*(this.engineIsolated?.65:1);
  }

  applyDamage(amount, cause = 'COMBAT HIT', targetSub = null) {
    if (amount <= 0) return;
    if (cause.startsWith("ENEMY") || cause === "COMBAT HIT") amount *= this.spec.armour;
    this.hullPct = Math.max(0, this.hullPct - amount);
    this.damageFlash = Math.min(1, this.damageFlash + 0.65);
    this.hitCause = cause;
    const clampSub = (k, amt) => {
      this.subsystems[k] = Math.max(0, this.subsystems[k] - amt);
    };
    if (targetSub && this.subsystems[targetSub] !== undefined) {
      clampSub(targetSub, amount * 1.4);
    } else if (cause === 'STRUCTURAL OVER-G') {
      clampSub('control', amount * 1.2);
      clampSub('engine', amount * 0.6);
    } else if (cause === 'ENEMY MISSILE IMPACT') {
      clampSub('engine', amount * 1.0);
      clampSub('fuelSys', amount * 0.85);
      clampSub('radar', amount * 0.7);
    } else if (cause === 'ENEMY CANNON FIRE') {
      const k = CANNON_SUB_CYCLE[this.hitCount % CANNON_SUB_CYCLE.length];
      this.hitCount += 1;
      clampSub(k, amount * 1.35);
    } else {
      clampSub('engine', amount * 0.6);
      clampSub('control', amount * 0.6);
    }
    this.refreshLeak();
  }

  getPerformanceFactors() {
    const s = this.subsystems;
    return {
      thrustScale: this.engineIsolated ? .65 : s.engine >= 70 ? 1.0 : 0.62 + (s.engine / 70) * 0.38,
      abAllowed: !this.engineIsolated && s.engine >= 40 && this.fuelPct > 0,
      controlScale: s.control >= 70 ? 1.0 : 0.66 + (s.control / 70) * 0.34,
      rollDrift: s.control < 60 ? ((60 - s.control) / 60) * 0.22 : 0,
      lockRateScale: (s.radar >= 60 ? 1.0 : 0.52 + (s.radar / 60) * 0.48)*(this.spec.seekerScale??1),
    };
  }

  // Percent of the fitted tank consumed per second. Also drives the recovery
  // estimates, so a leak, feed cut, engine choice or tank refit changes both.
  burnRate(throttle,ab=false) {
    const power=Math.max(0,Math.min(1,throttle));
    const engine=ab?1.65:power>.72?.34+(power-.72)*.75:.14+power/.72*.2;
    return engine*this.fuelScale+this.fuelLeakRate;
  }

  recoveryFuel(physics,seconds) {
    const trap=this.fuelPct-this.burnRate(physics.throttle,physics.afterburner)*Math.max(0,seconds);
    // One estimated 45-second carrier pattern. 8 s climb, 27 s turn, 10 s final.
    const circuit=8*this.burnRate(1)+27*this.burnRate(.72)+10*this.burnRate(.38);
    return {trap,second:trap-circuit,circuit};
  }

  update(dt, physics, isActiveFlight) {
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);

    if (!isActiveFlight) {
      this.overG = false;
      this.gBlackout = Math.max(0, this.gBlackout - dt * 2.0);
      return;
    }
    this.refreshLeak();
    this.fuelPct=Math.max(0,this.fuelPct-this.burnRate(physics.throttle,physics.afterburner)*dt);
    this.bingoFuel = this.fuelPct <= 22;

    // Sustained Over-G structural & subsystem fatigue above 8.8 G threshold.
    const absG = Math.abs(physics.gLoad);
    this.maxGSeen = Math.max(this.maxGSeen, absG);
    if (absG > PHYSICS_CONSTANTS.overGThreshold) {
      this.overG = true;
      this.overGTimer += dt;
      const excess = absG - PHYSICS_CONSTANTS.overGThreshold;
      if (this.overGTimer > 0.6) {
        const dmg = (2.2 + excess * 2.5) * dt;
        this.hullPct = Math.max(0, this.hullPct - dmg);
        const subDmg = (2.0 + excess * 2.2) * dt;
        this.subsystems.control = Math.max(0, this.subsystems.control - subDmg);
        this.subsystems.engine = Math.max(0, this.subsystems.engine - subDmg * 0.6);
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
    const cruiseSpeedMs = Math.max(125, Math.min(220, physics.speedMs || 165));
    const cruiseBurnPerSec = this.burnRate(.72);
    const rsvCarrier = Math.round(this.fuelPct - (cruiseBurnPerSec * (dCarrier / cruiseSpeedMs) + 4.0));
    const rsvBase = Math.round(this.fuelPct - (cruiseBurnPerSec * (dBase / cruiseSpeedMs) + 4.0));

    const useCarrier = preferredSite === 'carrier'
      ? true
      : preferredSite === 'airbase'
        ? false
        : dCarrier <= dBase;
    const distKm = (useCarrier ? dCarrier : dBase) / 1000;
    const siteLabel = useCarrier ? 'CV-14' : 'BASE';
    const reservePct = useCarrier ? rsvCarrier : rsvBase;
    const altReservePct = useCarrier ? rsvBase : rsvCarrier;
    const divertLabel = reservePct < 0 && altReservePct >= 0
      ? (useCarrier ? 'DIVERT BASE' : 'DIVERT CV-14')
      : null;
    const abDraining = Boolean(physics.afterburner && this.fuelPct > 0);
    const leaking = this.fuelLeakRate > 0.05;

    let statusText = `RSV ${reservePct >= 0 ? '+' : ''}${reservePct}%`;
    let level = 'ok';
    if (divertLabel) {
      statusText = divertLabel;
      level = 'crit';
    } else if (leaking) {
      statusText = `LEAK · RSV ${reservePct >= 0 ? '+' : ''}${reservePct}%`;
      level = 'crit';
    } else if (this.bingoFuel || reservePct < 5) {
      statusText = reservePct < 0 ? `DEFICIT ${reservePct}%` : 'BINGO · RTB NOW';
      level = 'crit';
    } else if (abDraining) {
      statusText = `AB · RSV ${reservePct >= 0 ? '+' : ''}${reservePct}%`;
      level = 'warn';
    }
    return {
      siteLabel,
      distKm,
      reservePct,
      rsvCarrier,
      rsvBase,
      divertLabel,
      leaking,
      abDraining,
      statusText,
      level,
    };
  }
}

const CANNON_SUB_CYCLE = ['control', 'fuelSys', 'engine', 'radar'];
export { AirframeDamageAndFuel, AirframeDamageAndFuel as SystemsManager };
