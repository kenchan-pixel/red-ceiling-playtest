// Manual carrier catapult launch, swept deck/island/hull collisions, real wire arrest scoring,
// unified PAPI approach math, and Black-Box crash root-cause analysis.

import * as THREE from '../vendor/three.module.min.js';
import { M_TO_FT } from './missions-data.js';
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

export const CRASH_REASONS = {
  GEAR_UP: 'GEAR UP TOUCHDOWN',
  EXCESSIVE_SINK: 'EXCESSIVE SINK RATE',
  WING_STRIKE: 'WING STRIKE ON LANDING',
  OVERSPEED: 'OVERSPEED TOUCHDOWN',
  BAD_ALIGNMENT: 'RUNWAY ALIGNMENT VIOLATION',
  CARRIER_ISLAND: 'CARRIER ISLAND IMPACT',
  CARRIER_HULL: 'CARRIER HULL IMPACT',
  INSUFFICIENT_ROTATION: 'INSUFFICIENT ROTATION AT LAUNCH',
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

export class RunwayLandingSystem {
  constructor() {
    this.catapultTimer = 0;
    this.launchGraceTimer = 0;
    this.bowClearTimer = 0;
    this.rotationAchieved = false;
    this.lastOutcome = null;
    this.prevPos = new THREE.Vector3();
    this.hasPrevPos = false;
  }

  reset() {
    this.catapultTimer = 0;
    this.launchGraceTimer = 0;
    this.bowClearTimer = 0;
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

  stepCatapultRoll(dt, physics, controls) {
    const deck = getCarrierDeckInfo();
    this.recordPrevPos(physics.position);
    this.catapultTimer += dt;

    const accelMs2 = 34.5;
    const targetSpeedMs = 79.7; // ~155 KTS
    const nextSpeed = Math.min(targetSpeedMs, physics.speedMs + accelMs2 * dt);
    physics.velocity.set(0, 0, -nextSpeed);
    physics.position.z -= nextSpeed * dt;
    physics.position.x = deck.catapultX;
    physics.position.y = deck.deckY + GEAR_CLEARANCE;

    const pwr = controls?.getEffectivePower ? controls.getEffectivePower() : { rawThrottle: controls.throttle, afterburner: controls.afterburner };
    physics.throttle = pwr.rawThrottle;
    physics.afterburner = pwr.afterburner;
    physics.updateTelemetry(deck.deckY);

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

  getActiveGroundInfo(x, z) {
    const deck = getCarrierDeckInfo();
    if (Math.abs(x - deck.x) <= deck.halfWidth && z >= deck.bowZ && z <= deck.sternZ) {
      return { surface: 'carrier', height: deck.deckY, name: 'CV-14 BOREALIS' };
    }
    const base = getAirbaseInfo();
    if (Math.abs(x - base.x) <= base.halfWidth + 2 && z >= base.northZ - 10 && z <= base.southZ + 10) {
      return { surface: 'airbase', height: base.elevation, name: 'BOREAL AIRBASE' };
    }
    const th = getTerrainHeight(x, z);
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
    const useCarrier = distCarrier <= distAirbase;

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
      alignOk: !wrongSide && Math.abs(headingErrDeg) <= 28 && Math.abs(lateralOffsetM) <= Math.max(30, Math.max(120, alongDist) * 0.14),
      gearOk: Boolean(physics.gearDown),
      flapsOk: Boolean(physics.flapsDown),
      speedOk: physics.iasKts <= 200 && physics.iasKts >= (physics.flapsDown ? 105 : 130),
      sinkOk: physics.sinkRateMs < 7.2,
      bankOk: Math.abs(physics.rollDeg) <= 16,
    };
  }

  scoreCarrierWire(aircraftX, aircraftZ) {
    const deck = getCarrierDeckInfo();
    if (Math.abs(aircraftX - deck.x) > 17.5) {
      return { wire: null, title: 'DECK ROLLOUT (OFF-CENTER)', label: 'off-center rollout' };
    }
    // Tailhook tip drags ~7.25m aft of aircraft center (matches deployed tailhook mesh).
    const hookZ = aircraftZ + 7.25;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < WIRE_WORLD_Z.length; i++) {
      const d = Math.abs(hookZ - WIRE_WORLD_Z[i]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    // Generous catch window across the arresting cable zone (wires at 748, 764, 780, 796).
    if (hookZ >= WIRE_WORLD_Z[0] - 18 && hookZ <= WIRE_WORLD_Z[3] + 22 && bestIdx >= 0) {
      const wireNum = bestIdx + 1;
      if (wireNum === 3) {
        return { wire: 3, title: '3-WIRE PERFECT ARREST', label: '#3 wire' };
      }
      return { wire: wireNum, title: `${wireNum}-WIRE ARRESTED`, label: `#${wireNum} wire` };
    }
    return { wire: null, title: 'DECK ROLLOUT (MISSED WIRES)', label: 'deck rollout' };
  }

  evaluateContact(dt, physics, systems, stats) {
    if (this.launchGraceTimer > 0) this.launchGraceTimer = Math.max(0, this.launchGraceTimer - dt);
    if (this.bowClearTimer > 0) this.bowClearTimer = Math.max(0, this.bowClearTimer - dt);

    const pos = physics.position;
    const prev = this.hasPrevPos ? this.prevPos : pos;
    const iasKts = Math.round(physics.iasKts);
    const sinkRateMs = Number(physics.sinkRateMs.toFixed(1));
    const rollDeg = Number(physics.rollDeg.toFixed(1));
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

    const ground = this.getActiveGroundInfo(pos.x, pos.z);
    const clearance = physics.gearDown ? GEAR_CLEARANCE : 0.95;
    const contactY = ground.height + clearance;
    baseReport.surface = ground.name;
    baseReport.altFt = Math.round(ground.height * M_TO_FT);

    // Ignore carrier contact while clearing bow edge right after catapult release.
    if (this.bowClearTimer > 0 && ground.surface === 'carrier') {
      return null;
    }

    if (pos.y > contactY) {
      return null;
    }

    // Runway / Carrier swept top-surface landing check (must descend from ABOVE the surface!).
    if (ground.surface === 'carrier' || ground.surface === 'airbase') {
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
      let wire = null;
      if (ground.surface === 'carrier') {
        const catchInfo = this.scoreCarrierWire(pos.x, pos.z);
        wire = catchInfo.wire;
        title = catchInfo.title;
        detail = `Caught ${catchInfo.label} aboard CV-14 Borealis (${iasKts} KTS, ${sinkRateMs} m/s, ${rollDeg}° bank).`;
      }

      this.lastOutcome = {
        ...baseReport,
        outcome: 'LANDED',
        title,
        detail,
        wire,
        missionSuccess: true,
        grade: this.computeGrade(wire, stats, systems),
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
    } else if (this.launchGraceTimer > 0 && ground.surface === 'water') {
      reason = CRASH_REASONS.INSUFFICIENT_ROTATION;
      detail = 'Aircraft departed CV-14 bow without rotating nose up (hold S to 10° pitch).';
    } else if (physics.stalling || iasKts < (physics.flapsDown ? 98 : 125)) {
      reason = CRASH_REASONS.LOW_SPEED_STALL;
      detail = `Lost lift below critical airspeed (${iasKts} KTS) prior to impact.`;
    }

    this.lastOutcome = this.makeCrash(reason, detail, baseReport);
    return this.lastOutcome;
  }

  makeCrash(title, detail, report) {
    return {
      ...report,
      outcome: 'CRASHED',
      missionSuccess: false,
      title,
      detail,
      grade: 'MIA',
    };
  }

  computeGrade(wire, stats, systems) {
    let score = 70;
    if (wire === 3) score += 20;
    else if (wire === 2 || wire === 4) score += 12;
    else if (wire === 1) score += 6;
    score += Math.min(10, stats.kills * 5);
    if (systems.hullPct < 70) score -= 10;
    if (score >= 92) return 'S';
    if (score >= 82) return 'A';
    if (score >= 70) return 'B';
    return 'C';
  }
}
