// Manual carrier catapult launch, swept deck/island/hull collisions, real wire arrest scoring,
// unified PAPI approach math, and Black-Box crash root-cause analysis.

import * as THREE from '../vendor/three.module.min.js';
import { M_TO_FT } from './missions-data.js';
import { relayHeight } from './coastal-radar.js';
import {
  GEAR_CLEARANCE,
  getAirbaseInfo,
  getApproachReference,
  getCarrierDeckInfo,
  getCarrierHullBox,
  getCarrierIslandBox,
  getTerrainHeight,
  WIRE_WORLD_Z,
} from './terrain-generator.js';

// Advisory only. Freeze the current deck attitude and descent rate, refine
// height at the intercept, then test the same wire crossings as the wheels.
function predictCarrierTouchdown(p, terrain, rolling) {
  rolling = Boolean(rolling);
  const deck = getCarrierDeckInfo();
  const v = p.groundVelocity || p.velocity;
  if (v.z >= -5 || p.position.z < deck.bowZ || p.position.z > deck.sternZ + 2500) return null;
  let seconds = 0;
  if (!rolling) {
    if (v.y >= -0.4) return null;
    let aimZ = deck.touchdownZ;
    for (let i = 0; i < 3; i++) {
      const height = terrain?.getLiveDeckY?.(aimZ) ?? deck.deckY;
      seconds = (p.position.y - height - GEAR_CLEARANCE) / -v.y;
      if (seconds < 0 || seconds > 30) return null;
      aimZ = p.position.z + seconds * v.z;
    }
  }
  const x = p.position.x + seconds * v.x;
  const z = p.position.z + seconds * v.z;
  let issue = '';
  if (z > deck.sternZ) issue = 'SHORT';
  else if (z < deck.bowZ) issue = 'LONG';
  else if (Math.abs(x - deck.x) > deck.halfWidth) issue = x > deck.x ? 'RIGHT' : 'LEFT';
  else if (!p.gearDown) issue = 'GEAR UP';
  else if (Math.abs(headingDiffDeg(p.headingDeg, 0)) > 28) issue = 'ALIGN';
  else if (!rolling && -v.y >= 7.2) issue = 'SINK';
  else if (Math.abs(p.rollDeg) > 16) issue = 'BANK';
  else if (p.iasKts > 200) issue = 'FAST';
  const catchPoint = !issue && firstWire(x, z, p.velocity.x, p.velocity.z);
  if (!issue && !catchPoint) issue = z + HOOK_OFFSET < WIRE_WORLD_Z[0] ? 'LONG' : 'OFF LINE';
  return { x, z, seconds, issue, wire: catchPoint?.wire ?? null, catchX: catchPoint?.x, rolling };
}

// The gear follows the ground track in the air. Once grounded, the wheels
// follow the fuselage and the hook trails the contact reference by 7.25 m.
const HOOK_OFFSET = 7.25;
const WIRE_HALF_SPAN = 17.5;

function firstWire(x, z, vx, vz, limit = Infinity) {
  if (vz >= 0) return null;
  const deck = getCarrierDeckInfo();
  for (let i = WIRE_WORLD_Z.length - 1; i >= 0; i--) {
    const dt = (WIRE_WORLD_Z[i] - (z + HOOK_OFFSET)) / vz;
    if (dt < -1e-7 || dt > limit + 1e-7) continue;
    const crossX = x + vx * dt;
    // A projected ground track can accumulate a few ulps at the cable end.
    if (Math.abs(crossX - deck.x) <= WIRE_HALF_SPAN + 1e-7) {
      return { wire: i + 1, x: crossX, z: WIRE_WORLD_Z[i] - HOOK_OFFSET, dt };
    }
  }
  return null;
}

const CRASH_REASONS = {
  GEAR_UP: 'GEAR UP TOUCHDOWN',
  EXCESSIVE_SINK: 'EXCESSIVE SINK RATE',
  WING_STRIKE: 'WING STRIKE ON LANDING',
  OVERSPEED: 'OVERSPEED TOUCHDOWN',
  BAD_ALIGNMENT: 'RUNWAY ALIGNMENT VIOLATION',
  CARRIER_ISLAND: 'CARRIER ISLAND IMPACT',
  CARRIER_HULL: 'CARRIER HULL IMPACT',
  INSUFFICIENT_ROTATION: 'INSUFFICIENT ROTATION AT LAUNCH',
  DIVE_AFTER_LAUNCH: 'DIVED INTO SEA AFTER LAUNCH',
  TERRAIN_CFIT: 'TERRAIN IMPACT (CFIT)',
  WATER_IMPACT: 'WATER IMPACT',
  LOW_SPEED_STALL: 'LOW-SPEED AERODYNAMIC STALL',
  FUEL_EXHAUSTED: 'FUEL EXHAUSTED',
  AIRFRAME_DESTROYED: 'AIRFRAME DESTROYED',
};

function pointInBox(p, b, margin = 0) {
  return (
    p.x >= b.minX - margin &&
    p.x <= b.maxX + margin &&
    p.y >= b.minY - margin &&
    p.y <= b.maxY + margin &&
    p.z >= b.minZ - margin &&
    p.z <= b.maxZ + margin
  );
}

function headingDiffDeg(a, b) {
  let d = ((a - b + 540) % 360) - 180;
  if (d < -180) d += 360;
  return d;
}

class RunwayLandingSystem {
  constructor() {
    this.catapultTimer = 0;
    this.launchGraceTimer = 0;
    this.bowClearTimer = 0;
    this.bolterGraceTimer = 0;
    this.bolterCount = 0;
    this.rotationAchieved = false;
    this.lastOutcome = null;
    this.prevPos = new THREE.Vector3();
    this.hasPrevPos = false;
  }

  reset() {
    this.rollout = null;
    this.catapultTimer = 0;
    this.launchGraceTimer = 0;
    this.bowClearTimer = 0;
    this.bolterGraceTimer = 0;
    this.bolterCount = 0;
    this.rotationAchieved = false;
    this.lastOutcome = null;
    this.hasPrevPos = false;
  }

  recordPrevPos(pos) {
    this.prevPos.copy(pos);
    this.hasPrevPos = true;
  }

  prepareDeckLaunch(physics) {
    this.reset();
    const deck = getCarrierDeckInfo();
    physics.setState({
      x: deck.catapultX,
      y: deck.deckY + GEAR_CLEARANCE,
      z: deck.catapultStartZ,
      headingDeg: 0,
      pitchDeg: 0,
      rollDeg: 0,
      speedKts: 0,
      gearDown: true,
      flapsDown: true,
    });
    this.recordPrevPos(physics.position);
  }

  tryTriggerCatapult(physics, controls) {
    const pwr = controls?.getEffectivePower ? controls.getEffectivePower() : { rawThrottle: physics.throttle, afterburner: physics.afterburner };
    if (pwr.rawThrottle >= 0.85 || pwr.afterburner) {
      this.catapultTimer = 0;
      return true;
    }
    return false;
  }

  stepCatapultRoll(dt, physics, controls, liveDeckY = null) {
    const deck = getCarrierDeckInfo();
    const deckY = liveDeckY ?? deck.deckY;
    this.recordPrevPos(physics.position);
    this.catapultTimer += dt;

    const accelMs2 = 34.5;
    const targetSpeedMs = 79.7; // ~155 KTS
    const nextSpeed = Math.min(targetSpeedMs, physics.speedMs + accelMs2 * dt);
    physics.velocity.set(0, 0, -nextSpeed);
    physics.position.z -= nextSpeed * dt;
    physics.position.x = deck.catapultX;
    physics.position.y = deckY + GEAR_CLEARANCE;

    const pwr = controls?.getEffectivePower ? controls.getEffectivePower() : { rawThrottle: controls.throttle, afterburner: controls.afterburner };
    physics.throttle = pwr.rawThrottle;
    physics.afterburner = pwr.afterburner;
    physics.updateTelemetry(deckY);

    // Release strictly PAST bow edge (bowZ - 8.0 = 532) with safe vertical clearance so frame 1 never false-lands!
    if (physics.position.z <= deck.bowZ - 8.0) {
      physics.velocity.set(0, -0.35, -Math.max(76.0, physics.speedMs));
      this.launchGraceTimer = 6.5;
      this.bowClearTimer = 0.65;
      this.recordPrevPos(physics.position);
      physics.updateTelemetry(0);
      return true;
    }
    return false;
  }

  getActiveGroundInfo(x, z, liveDeckY = null) {
    const deck = getCarrierDeckInfo();
    if (Math.abs(x - deck.x) <= deck.halfWidth && z >= deck.bowZ && z <= deck.sternZ) {
      return { surface: 'carrier', height: liveDeckY ?? deck.deckY, name: 'CV-14 BOREALIS' };
    }
    const base = getAirbaseInfo();
    if (Math.abs(x - base.x) <= base.halfWidth + 2 && z >= base.northZ - 10 && z <= base.southZ + 10) {
      return { surface: 'airbase', height: base.elevation, name: 'BOREAL AIRBASE' };
    }
    const th = Math.max(getTerrainHeight(x, z),relayHeight(x,z));
    if (th <= 0.2) {
      return { surface: 'water', height: 0, name: 'BOREAL STRAIT' };
    }
    return { surface: 'terrain', height: th, name: 'BASALT RIDGE' };
  }

  getNearestApproachMetrics(physics, preferredSite = 'carrier') {
    const ref = getApproachReference(preferredSite);
    const alongDist = Math.max(10, physics.position.z - ref.touchdownZ);
    const glideDeg = Math.atan2(physics.position.y - ref.aimY, alongDist) * (180 / Math.PI);
    return {
      site: ref.label,
      distKm: Math.hypot(physics.position.x - ref.x, physics.position.z - ref.touchdownZ) / 1000,
      glideDeg,
      deltaX: physics.position.x - ref.x,
      deltaZ: physics.position.z - ref.touchdownZ,
    };
  }

  getActiveApproachData(physics, mission) {
    const phase = mission?.getCurrentPhase?.();
    const isRecoveryPhase = phase?.type === 'RUNWAY_RECOVERY';
    const ready = isRecoveryPhase || Boolean(mission?.isReadyForRecovery?.());
    if (!ready) return null;

    const pos = physics.position;
    const carrierRef = getApproachReference('carrier');
    const airbaseRef = getApproachReference('airbase');
    const airbase = getAirbaseInfo();
    const deck = getCarrierDeckInfo();

    const distCarrier = Math.hypot(pos.x - carrierRef.x, pos.z - carrierRef.touchdownZ);
    const distAirbase = Math.hypot(pos.x - airbaseRef.x, pos.z - airbase.z);
    const requiredSite = phase?.requiredSite ?? null;
    const useCarrier = requiredSite === 'carrier'
      ? true
      : requiredSite === 'airbase'
        ? false
        : distCarrier <= distAirbase;

    const useSouthbound = !useCarrier && pos.z < airbase.z;
    const ref = useCarrier ? carrierRef : getApproachReference('airbase', useSouthbound);
    const distKm = (useCarrier ? distCarrier : distAirbase) / 1000;
    if (!isRecoveryPhase && distKm > 5.5) return null;

    // Suppress departure nagging right after a northbound CV-14 catapult launch.
    if (
      useCarrier &&
      pos.z < deck.bowZ &&
      pos.z > deck.bowZ - 1600 &&
      !physics.gearDown &&
      Math.abs(headingDiffDeg(physics.headingDeg, 0)) < 65
    ) {
      return null;
    }

    const targetHeadingDeg = ref.approachHeadingDeg;
    const dirZ = ref.dirZ ?? -1;
    const touchdownZ = ref.touchdownZ;

    const alongDist = dirZ === -1 ? (pos.z - touchdownZ) : (touchdownZ - pos.z);
    const wrongSide = useCarrier && alongDist < -90;
    const lateralOffsetM = dirZ === -1 ? (pos.x - ref.x) : (ref.x - pos.x);
    const headingErrDeg = headingDiffDeg(physics.headingDeg, targetHeadingDeg);
    const idealAltM = ref.aimY + Math.max(0, alongDist) * Math.tan(THREE.MathUtils.degToRad(ref.glideSlopeDeg));
    const altErrM = pos.y - idealAltM;
    const locNorm = THREE.MathUtils.clamp(-lateralOffsetM / Math.max(42, Math.max(200, alongDist) * 0.16), -1, 1);
    const gsNorm = THREE.MathUtils.clamp(-altErrM / Math.max(12, Math.max(200, alongDist) * 0.045), -1, 1);

    return {
      site: ref.site,
      label: ref.label,
      surfaceY: ref.surfaceY,
      aimY: ref.aimY,
      deckAltFt: Math.round(ref.surfaceY * M_TO_FT),
      relAltFt: Math.round((pos.y - ref.surfaceY) * M_TO_FT),
      x: ref.x,
      targetHeadingDeg,
      touchdownZ,
      dirZ,
      distKm,
      alongDist,
      wrongSide,
      lateralOffsetM,
      headingErrDeg,
      idealAltM,
      altErrM,
      locNorm,
      gsNorm,
      ipWorld: { x: ref.x, y: ref.aimY + 120, z: carrierRef.touchdownZ + 1150 },
      alignOk: !wrongSide && Math.abs(headingErrDeg) <= 28 && Math.abs(lateralOffsetM) <= Math.max(useCarrier ? 17.5 : 30, Math.max(0, alongDist) * 0.14),
      gearOk: Boolean(physics.gearDown),
      flapsOk: Boolean(physics.flapsDown),
      speedOk: physics.iasKts <= 200 && physics.iasKts >= (physics.flapsDown ? 105 : 130),
      sinkOk: physics.sinkRateMs < 7.2,
      bankOk: Math.abs(physics.rollDeg) <= 16,
    };
  }

  // Northbound final. Sweep the hook across each cable in travel order.
  advanceRollout(dt, physics, liveDeckY) {
    const roll = this.rollout;
    const pos = physics.position;
    const dx = physics.velocity.x * dt;
    const dz = Math.min(-1, physics.velocity.z) * dt;
    const deck = getCarrierDeckInfo();
    const hit = firstWire(pos.x, pos.z, physics.velocity.x, Math.min(-1, physics.velocity.z), dt);
    if (hit) {
      pos.x = hit.x;
      pos.z = hit.z;
      roll.wire = hit.wire;
    }
    if (!roll.wire) {
      pos.x += dx;
      pos.z += dz;
    }
    pos.y = liveDeckY + GEAR_CLEARANCE;
    if (!roll.wire && pos.z + HOOK_OFFSET > WIRE_WORLD_Z[0] && Math.abs(pos.x - deck.x) <= deck.halfWidth) return null;
    this.rollout = null;
    return roll;
  }

  evaluateContact(dt, physics, systems, stats, liveDeckY = null) {
    if (this.launchGraceTimer > 0) this.launchGraceTimer = Math.max(0, this.launchGraceTimer - dt);
    if (this.bowClearTimer > 0) this.bowClearTimer = Math.max(0, this.bowClearTimer - dt);
    if (this.bolterGraceTimer > 0) this.bolterGraceTimer = Math.max(0, this.bolterGraceTimer - dt);

    const pos = physics.position;
    const prev = this.hasPrevPos ? this.prevPos : pos;
    const rolling = this.rollout;
    const completed = rolling && this.advanceRollout(dt, physics, liveDeckY ?? getCarrierDeckInfo().deckY);
    if (rolling && !completed) return null;
    const iasKts = completed?.report.iasKts ?? Math.round(physics.iasKts);
    const sinkRateMs = completed?.report.sinkRateMs ?? Number(physics.sinkRateMs.toFixed(1));
    const rollDeg = completed?.report.rollDeg ?? Number(physics.rollDeg.toFixed(1));
    const baseReport = {
      surface: 'BOREAL STRAIT',
      iasKts,
      sinkRateMs,
      rollDeg,
      altFt: Math.round(pos.y * M_TO_FT),
      gearDown: physics.gearDown,
      fuelPct: Math.round(systems.fuelPct),
      hullPct: Math.round(systems.hullPct),
      ringsCleared: stats.ringsCleared,
      kills: stats.kills,
      timeSec: Math.round(stats.elapsedSec),
      missionSuccess: false,
    };

    // Solid CV-14 Island superstructure collision (prevents ghosting through the tower!).
    if (this.bowClearTimer <= 0 && pointInBox(pos, getCarrierIslandBox(), 2.5)) {
      baseReport.surface = 'CV-14 ISLAND';
      return this.makeCrash(CRASH_REASONS.CARRIER_ISLAND, 'Aircraft struck the starboard island superstructure.', baseReport);
    }

    // Solid CV-14 Hull side / under-deck collision (prevents landing from underwater or sideways!).
    const hull = getCarrierHullBox();
    const deck = getCarrierDeckInfo();
    if (this.bowClearTimer <= 0 && pointInBox(pos, hull, 1.8) && prev.y < deck.deckY + 0.5) {
      baseReport.surface = 'CV-14 HULL';
      return this.makeCrash(CRASH_REASONS.CARRIER_HULL, 'Aircraft collided with the hull below flight deck level.', baseReport);
    }

    if (completed) Object.assign(baseReport, completed.report);
    const ground = this.getActiveGroundInfo(pos.x, pos.z, liveDeckY);
    const clearance = physics.gearDown ? GEAR_CLEARANCE : 0.95;
    const contactY = ground.height + clearance;
    baseReport.surface = ground.name;
    baseReport.altFt = Math.round(ground.height * M_TO_FT);

    // Ignore carrier contact while clearing bow edge after catapult release or active bolter go-around.
    if ((this.bowClearTimer > 0 || this.bolterGraceTimer > 0) && ground.surface === 'carrier') {
      return null;
    }

    if (pos.y > contactY) {
      return null;
    }

    // Runway / Carrier swept top-surface landing check (must descend from ABOVE the surface!).
    if (ground.surface === 'carrier' || ground.surface === 'airbase') {
      if (!completed) baseReport.touchdown = { x: pos.x, z: pos.z, site: ground.surface };
      const approachedFromAbove = prev.y >= ground.height + 0.85;
      if (!approachedFromAbove) {
        return this.makeCrash(
          ground.surface === 'carrier' ? CRASH_REASONS.CARRIER_HULL : CRASH_REASONS.TERRAIN_CFIT,
          `Aircraft impacted ${ground.name} from below surface elevation.`,
          baseReport,
        );
      }

      // Check runway heading alignment (±28° of northbound 000°, or southbound 180° at Boreal Airbase).
      const diffN = Math.abs(headingDiffDeg(physics.headingDeg, 0));
      const diffS = Math.abs(headingDiffDeg(physics.headingDeg, 180));
      const headingErr = ground.surface === 'airbase' ? Math.min(diffN, diffS) : diffN;
      if (headingErr > 28) {
        return this.makeCrash(
          CRASH_REASONS.BAD_ALIGNMENT,
          `Heading offset ${Math.round(headingErr)}° exceeded ±28° runway alignment limit.`,
          baseReport,
        );
      }

      if (!physics.gearDown) {
        return this.makeCrash(CRASH_REASONS.GEAR_UP, 'Aircraft touched deck with landing gear retracted.', baseReport);
      }
      if (sinkRateMs >= 7.2) {
        return this.makeCrash(
          CRASH_REASONS.EXCESSIVE_SINK,
          `Touchdown sink rate ${sinkRateMs} m/s exceeded 7.2 m/s structural gear limit.`,
          baseReport,
        );
      }
      if (Math.abs(rollDeg) > 16) {
        return this.makeCrash(
          CRASH_REASONS.WING_STRIKE,
          `Bank angle ${Math.abs(rollDeg)}° exceeded 16° wing-tip clearance limit.`,
          baseReport,
        );
      }
      if (iasKts > 200) {
        return this.makeCrash(
          CRASH_REASONS.OVERSPEED,
          `Touchdown speed ${iasKts} KTS exceeded 200 KTS arrestment limit.`,
          baseReport,
        );
      }

      // Preserve pre-touchdown kinetic energy so Bolter go-around reflects actual approach speed!
      const preTouchSpeedMs = Math.max(physics.speedMs || 0, iasKts * (1 / 1.943844));

      let wire = completed?.wire ?? null;
      if (ground.surface === 'carrier' && !completed) {
        const hookZ = pos.z + HOOK_OFFSET;
        const immediate = firstWire(pos.x, pos.z, 0, -1, .001);
        if (immediate) wire = immediate.wire;
        else if (hookZ > WIRE_WORLD_Z[0]) {
          this.rollout = { report: baseReport, wire: null };
          pos.y = contactY;
          physics.velocity.y = 0;
          physics.velocity.z = Math.min(-1, physics.velocity.z);
          physics.hookDown = true;
          physics.euler.x = physics.euler.z = 0;
          physics.quaternion.setFromEuler(physics.euler);
          physics.updateTelemetry(ground.height);
          return null;
        }
      }

      // Valid safe touchdown! Snap wheels cleanly flush onto deck/runway surface (y = height + GEAR_CLEARANCE).
      physics.position.y = ground.height + GEAR_CLEARANCE;
      physics.velocity.set(0, 0, 0);
      physics.euler.set(0, ground.surface === 'airbase' && diffS < diffN ? Math.PI : 0, 0, 'YXZ');
      physics.quaternion.setFromEuler(physics.euler);
      physics.iasKts = 0;
      physics.sinkRateMs = 0;
      physics.rollDeg = 0;
      physics.pitchDeg = 0;
      physics.stalling = false;
      physics.hookDown = ground.surface === 'carrier';
      physics.speedMs = 0;

      let title = 'SMOOTH RUNWAY TOUCHDOWN';
      let detail = `Recovered cleanly at ${ground.name} (${iasKts} KTS, sink ${sinkRateMs} m/s, bank ${rollDeg}°).`;

      if (ground.surface === 'carrier') {

        // Real Bolter go-around: missed arresting wires with power >= 72% or AB launches cleanly back off deck!
        if (wire === null && (physics.throttle >= 0.72 || physics.afterburner)) {
          this.bolterGraceTimer = 1.4;
          this.bolterCount += 1;
          physics.position.y = ground.height + GEAR_CLEARANCE + 0.45;
          const goMs = Math.max(66, Math.min(108, preTouchSpeedMs));
          physics.velocity.set(0, 5.2, -goMs);
          physics.euler.set(THREE.MathUtils.degToRad(6.5), 0, 0, 'YXZ');
          physics.quaternion.setFromEuler(physics.euler);
          physics.hookDown = true;
          physics.updateTelemetry(ground.height);
          return {
            outcome: 'BOLTER',
            surface: 'CV-14 BOREALIS',
            title: 'BOLTER — GO AROUND',
            bolterCount: this.bolterCount,
          };
        }
        title = wire === 3 && sinkRateMs < 3.4 ? '3-WIRE PERFECT ARREST'
          : wire ? wire + '-WIRE ARRESTED' : 'NO WIRE';
        detail = !wire ? 'Hook cleared all four cables without arrestment.' : `Caught #${wire} wire aboard CV-14 Borealis (${iasKts} KTS, ${sinkRateMs} m/s, ${rollDeg}° bank).`;
      }

      this.lastOutcome = {
        ...baseReport,
        outcome: 'LANDED',
        title,
        detail,
        wire,
        missReason: wire || ground.surface!=='carrier' ? null : completed
          ? 'Hook missed to the side. Last offset was ' + Math.abs(pos.x - deck.x).toFixed(1) + ' m (limit 17.5 m).'
          : 'Late touchdown. The hook was already past the last cable.',
        bolterCount: this.bolterCount,
        missionSuccess: true,
        ...this.scoreRecovery(wire, baseReport, systems),
        coachTip: this.generateCoachTip('LANDED', { title, sinkRateMs, rollDeg, wire, iasKts, fuelPct: systems.fuelPct }, systems),
      };
      return this.lastOutcome;
    }

    // Non-runway impact Black-Box root-cause analysis.
    pos.y = ground.height + 0.85;
    physics.velocity.set(0, 0, 0);
    physics.stalling = false;

    let reason = ground.surface === 'water' ? CRASH_REASONS.WATER_IMPACT : CRASH_REASONS.TERRAIN_CFIT;
    let detail = `Impacted ${ground.name} at ${iasKts} KTS (${sinkRateMs} m/s sink rate).`;

    if (systems.fuelPct <= 0.1) {
      reason = CRASH_REASONS.FUEL_EXHAUSTED;
      detail = 'Engine flameout after fuel exhaustion led to forced impact.';
    } else if (this.launchGraceTimer > 0 && ground.surface === 'water' && !this.rotationAchieved) {
      reason = CRASH_REASONS.INSUFFICIENT_ROTATION;
      detail = 'Aircraft departed CV-14 bow without rotating nose up (hold S to 10° pitch).';
    } else if (physics.stalling || iasKts < (physics.flapsDown ? 98 : 125)) {
      reason = CRASH_REASONS.LOW_SPEED_STALL;
      detail = `Lost lift below critical airspeed (${iasKts} KTS) prior to impact.`;
    } else if (this.launchGraceTimer > 0 && ground.surface === 'water') {
      reason = CRASH_REASONS.DIVE_AFTER_LAUNCH;
      detail = `Climbed off CV-14, then descended into the sea with the nose at ${Math.round(physics.pitchDeg)}° pitch at impact.`;
    }

    this.lastOutcome = this.makeCrash(reason, detail, baseReport);
    return this.lastOutcome;
  }

  generateCoachTip(outcome, report, systems) {
    if (outcome === 'LANDED') {
      if (report.wire === 3) {
        return systems.hullPct < 80
          ? 'Textbook #3 wire under battle damage — watch peak G-loads during egress.'
          : report.fuelPct <= 22
            ? 'Caught #3 below bingo fuel. Cut afterburner earlier to keep a reserve for a second approach.'
            : report.sinkRateMs >= 3.4
              ? 'Good #3 wire. Ease the descent just over the deck. Under 3.4 m/s earns a perfect arrest.'
              : report.fuelPct <= 30
              ? 'Crisp #3 wire right above bingo fuel — tight throttle discipline!'
              : 'Smooth #3 wire. Try the same approach in PRO with manual roll control.';
      }
      // On northbound CV-14 approach, WIRE_WORLD_Z = [748, 764, 780, 796]: #4 is stern/short, #1/#2 are bow/long!
      if (report.wire === 4) {
        return 'Slightly low/short over stern ramp — fly 3.8° glideslope (2 white / 2 red PAPI) for #3 wire.';
      }
      if (report.wire === 1 || report.wire === 2) {
        return 'Long touchdown down-deck — reduce approach power slightly to settle onto #3 wire.';
      }
      if (this.bolterCount > 0) {
        return `Recovered after ${this.bolterCount} bolter(s) — hold 135–145 KTS on final center.`;
      }
      return report.sinkRateMs > 4.5
        ? 'Firm touchdown — flare gently below 30 FT AGL for smoother gear contact.'
        : 'Smooth recovery! Try reducing afterburner early to maximize fuel reserve.';
    }
    const t = report.title || '';
    if (t.includes('GEAR UP')) return 'Press G on final approach and verify 3 green gear LEDs before touchdown.';
    if (t.includes('SINK RATE')) return 'Keep descent under 7.2 m/s (add throttle to arrest sink rate on final).';
    if (t.includes('WING STRIKE')) return 'Level wings below ±16° bank before main wheels touch deck.';
    if (t.includes('OVERSPEED')) return 'Deploy flaps (F) and airbrake (B) to cross threshold below 200 KTS.';
    if (t.includes('AFTER LAUNCH')) return 'After the climb, level the nose at the horizon. Do not keep pushing it down.';
    if (t.includes('ROTATION')) return 'Hold S on catapult bow exit until +10° pitch, then climb past 200 FT before leveling.';
    if (t.includes('FUEL')) return 'Throttle out of afterburner (Tab) during cruise and divert to Boreal Base on low reserve.';
    if (t.includes('STALL')) return 'Lower nose and add full power when airspeed approaches red stall band.';
    if (t.includes('ISLAND') || t.includes('HULL')) return 'Stay aligned with yellow centerline and descend smoothly above ramp.';
    return 'Monitor terrain clearance (RALT), Red Ceiling limit, and flare (X) on missile lock.';
  }

  makeCrash(title, detail, report) {
    return {
      ...report,
      outcome: 'CRASHED',
      missionSuccess: false,
      title,
      detail,
      grade: 'MIA',
      coachTip: this.generateCoachTip('CRASHED', { title, ...report }, { hullPct: report.hullPct }),
    };
  }

  scoreRecovery(wire, stats, systems, bonus = null) {
    const base=stats.touchdown?.site==='airbase';
    const hullLost = (systems.launchHullPct ?? 100) - systems.hullPct;
    const precision=base?(Math.abs(stats.touchdown.x)<=9?8:4)+(stats.sinkRateMs<3.4?8:4):0;
    const points = { Recovery: 70, [base?'Runway':'Wire ' + (wire || '—')]: base?precision:[0,6,12,20,12][wire || 0],
      Kills: Math.min(10, stats.kills * 5), 'Hull loss >30': hullLost > 30 ? -10 : 0 };
    if (bonus !== null) points.Bonus = bonus ? 10 : 0;
    if(stats.chain>=2)points['Clean ×'+stats.chain]=Math.min(5,stats.chain-1);
    const score = Object.values(points).reduce((sum,n) => sum+n,0);
    return { points, score, grade: score >= 92 && bonus!==false ? 'S' : score >= 82 ? 'A' : score >= 70 ? 'B' : 'C' };
  }
}

export {
  predictCarrierTouchdown, HOOK_OFFSET, WIRE_HALF_SPAN, CRASH_REASONS,
  RunwayLandingSystem,
};
