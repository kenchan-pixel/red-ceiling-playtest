// Energy-maneuverability aerodynamics supporting closed-loop EASY assist and unassisted PRO 6-DOF.
// Basis-derived attitude eliminates Euler gimbal lock; thrust calibrated to exact MIL 485 / AB 640 KTS.

import * as THREE from '../vendor/three.module.min.js';
import { KTS_TO_MS, M_TO_FT, MS_TO_KTS } from './missions-data.js';

function turnEfficiency(iasKts, spec) {
  const peak = spec.cornerSpeedKts ?? PHYSICS_CONSTANTS.cornerPeakKts;
  if (iasKts < 95) return 0.16;
  if (iasKts < peak - 30) {
    const t = (iasKts - 95) / (peak - 30 - 95);
    return 0.16 + 0.80 * Math.pow(t, 0.85);
  }
  if (iasKts <= peak + 30) {
    const d = Math.abs(iasKts - peak) / 30;
    return 1.0 - d * 0.04;
  }
  const excess = Math.min(1, (iasKts - peak - 30) / 290);
  return 0.96 - excess * 0.42;
}

const PHYSICS_CONSTANTS = {
  cleanStallKts: 125,
  flapsStallKts: 98,
  cornerMinKts: 310,
  cornerPeakKts: 340,
  cornerMaxKts: 370,
  milMaxKts: 485,
  abMaxKts: 640,
  highSpeedStiffKts: 520,
  overGThreshold: 8.8,
  gravity: 9.81,
};

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const LOCAL_FORWARD = new THREE.Vector3(0, 0, -1);
const LOCAL_RIGHT = new THREE.Vector3(1, 0, 0);
const LOCAL_UP = new THREE.Vector3(0, 1, 0);
const BASE_DRAG_COEFF = 0.00048;

class FlightPhysics {
  constructor(spec) {
    this.spec = spec;
    this.position = new THREE.Vector3(0, 200, 0);
    this.velocity = new THREE.Vector3(0, 0, -160);
    this.groundVelocity = new THREE.Vector3(0, 0, -160);
    this.quaternion = new THREE.Quaternion();
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ');

    this.angularRate = new THREE.Vector3(); // pitch, yaw, roll rad/s
    this.throttle = 0.6;
    this.afterburner = false;
    this.flapsDown = false;
    this.gearDown = false;
    this.hookDown = false;
    this.airbrake = false;

    this.speedMs = 160;
    this.iasKts = 311;
    this.mach = 0.48;
    this.altitudeFt = 656;
    this.radarAltFt = 656;
    this.vsiFpm = 0;
    this.sinkRateMs = 0;
    this.headingDeg = 0;
    this.pitchDeg = 0;
    this.rollDeg = 0;
    this.aoaDeg = 2.0;
    this.gLoad = 1.0;
    this.turnEfficiency = 1.0;
    this.stalling = false;
    this.wingVortex = 0;
    this.wingSweepDeg = spec.wingSweepMinDeg ?? 28;
    this.crosswindX = 0;
    this.simTime = 0;

    this._tmpFwd = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._tmpUp = new THREE.Vector3();
    this._tmpVelDir = new THREE.Vector3();
    this._tmpQPitch = new THREE.Quaternion();
    this._tmpQYaw = new THREE.Quaternion();
    this._tmpQRoll = new THREE.Quaternion();
    this._tmpQWorld = new THREE.Quaternion();
  }

  setState({ x, y, z, headingDeg = 0, pitchDeg = 0, rollDeg = 0, speedKts = 320, gearDown = false, flapsDown = false }) {
    this.position.set(x, y, z);
    const yawRad = THREE.MathUtils.degToRad(-headingDeg);
    const pitchRad = THREE.MathUtils.degToRad(pitchDeg);
    const rollRad = THREE.MathUtils.degToRad(rollDeg);
    this.euler.set(pitchRad, yawRad, rollRad, 'YXZ');
    this.quaternion.setFromEuler(this.euler);

    const speedMs = speedKts * KTS_TO_MS;
    this._tmpFwd.copy(LOCAL_FORWARD).applyQuaternion(this.quaternion).normalize();
    this.velocity.copy(this._tmpFwd).multiplyScalar(speedMs);
    this.groundVelocity.copy(this.velocity);
    this.groundVelocity.x += this.crosswindX;
    this.angularRate.set(0, 0, 0);

    this.gearDown = gearDown;
    this.hookDown = gearDown;
    this.flapsDown = flapsDown;
    this.stalling = false;
    this.gLoad = 1.0;
    this.wingSweepDeg = this.spec.wingSweepMinDeg ?? 28;
    this.simTime = 0;
    this.updateTelemetry(0);
    this.turnEfficiency = this.computeTurnEfficiency(speedKts);
  }

  computeTurnEfficiency(iasKts) {
    return turnEfficiency(iasKts, this.spec);
  }

  getBasisAttitude() {
    this._tmpFwd.copy(LOCAL_FORWARD).applyQuaternion(this.quaternion).normalize();
    this._tmpRight.copy(LOCAL_RIGHT).applyQuaternion(this.quaternion).normalize();
    this._tmpUp.copy(LOCAL_UP).applyQuaternion(this.quaternion).normalize();

    const pitchRad = Math.asin(THREE.MathUtils.clamp(this._tmpFwd.y, -1, 1));
    // Positive rollRad = left wing down (matches roll > 0 input = A/Left around +Z!).
    const rollRad = Math.atan2(this._tmpRight.y, this._tmpUp.y);
    return { pitchRad, rollRad };
  }

  step(dt, input, systemsState, groundHeight, launchGraceActive = false) {
    this.simTime += dt;
    const isEasy = input.flightMode !== 'PRO';
    const perf = systemsState.getPerformanceFactors?.() ?? {
      thrustScale: 1.0,
      abAllowed: systemsState.fuelPct > 0,
      controlScale: 1.0,
      rollDrift: 0,
      lockRateScale: 1.0,
    };
    this.throttle = input.throttle;
    this.afterburner = input.afterburner && perf.abAllowed && systemsState.fuelPct > 0;
    this.airbrake = input.airbrake;

    const stallSpeedKts = this.flapsDown ? this.spec.flapsStallKts : this.spec.cleanStallKts;
    const prevSpeedMs = Math.max(0.1, this.velocity.length());
    const iasKts = prevSpeedMs * MS_TO_KTS;
    this.turnEfficiency = this.computeTurnEfficiency(iasKts);

    // Variable-sweep wing interpolation (e.g. IX-24 sweeps 20 deg slow -> 64 deg supersonic).
    const minSw = this.spec.wingSweepMinDeg ?? 28;
    const maxSw = this.spec.wingSweepMaxDeg ?? minSw;
    const targetSweep = maxSw > minSw
      ? (this.gearDown || this.flapsDown
          ? minSw
          : THREE.MathUtils.lerp(minSw, maxSw, THREE.MathUtils.clamp((iasKts - 220) / 260, 0, 1)))
      : minSw;
    this.wingSweepDeg = THREE.MathUtils.lerp(this.wingSweepDeg, targetSweep, 1 - Math.exp(-dt * 4.5));

    const lowSpeedRatio = Math.max(0, Math.min(1, (iasKts - stallSpeedKts * 0.65) / (stallSpeedKts * 0.9)));
    const authScale = Math.max(0.24, this.turnEfficiency) * perf.controlScale * (systemsState.hullPct < 45 ? 0.86 : 1.0);
    const machStiff = iasKts > PHYSICS_CONSTANTS.highSpeedStiffKts
      ? Math.max(0.62, 1.0 - ((iasKts - PHYSICS_CONSTANTS.highSpeedStiffKts) / 190) * 0.35)
      : 1.0;

    // Gentle low-speed takeoff rotation scaling so holding S off the carrier produces a crisp 10–14° climb, not a loop!
    const launchAuth = iasKts < 210 ? THREE.MathUtils.lerp(0.46, 1.0, THREE.MathUtils.clamp((iasKts - 135) / 75, 0, 1)) : 1.0;

    let targetPitchRate = input.pitch * this.spec.maxPitchRate * authScale * machStiff * launchAuth;
    let targetRollRate = input.roll * this.spec.maxRollRate * (0.45 + 0.55 * lowSpeedRatio) * machStiff + perf.rollDrift;
    let targetYawRate = input.yaw * this.spec.maxYawRate * (0.5 + 0.5 * lowSpeedRatio);

    if (systemsState.hullPct < 50 && perf.rollDrift === 0) {
      targetRollRate += (50 - systemsState.hullPct) * 0.0045;
    }

    const { pitchRad: currentPitchRad, rollRad: currentRollRad } = this.getBasisAttitude();

    // EASY mode: true closed-loop bank angle target & WORLD_UP coordinated turning (zero dive when holding A/D!).
    // PRO mode: strictly ZERO auto-level, ZERO bank angle limit, full unassisted 360° loops/rolls/Split-S.
    let worldTurnRate = 0;
    if (isEasy) {
      // Closed-loop bank target: holding A/D smoothly levels into a clean 62° bank and holds it without overshoot.
      const maxBankRad = THREE.MathUtils.degToRad(62);
      const targetBankRad = THREE.MathUtils.clamp(input.roll, -1, 1) * maxBankRad;
      const bankErr = targetBankRad - currentRollRad;
      targetRollRate = THREE.MathUtils.clamp(bankErr * 4.4, -this.spec.maxRollRate, this.spec.maxRollRate);

      // Coordinated horizontal turn around WORLD_UP proportional to sin(bank) — never dives into the sea!
      worldTurnRate = Math.sin(currentRollRad) * 0.88 * Math.max(0.35, this.turnEfficiency);

      // Smooth pitch ceiling/floor limits so holding S never flips inverted.
      const maxPitchUp = THREE.MathUtils.degToRad(46);
      const maxPitchDown = THREE.MathUtils.degToRad(-40);
      if (currentPitchRad > maxPitchUp && targetPitchRate > 0) {
        targetPitchRate = Math.max(-0.2, (maxPitchUp - currentPitchRad) * 3.0);
      } else if (currentPitchRad < maxPitchDown && targetPitchRate < 0) {
        targetPitchRate = Math.min(0.2, (maxPitchDown - currentPitchRad) * 3.0);
      }
      // Subtle pitch auto-trim during level banked turns so nose stays on horizon.
      if (Math.abs(input.pitch) < 0.05 && Math.abs(currentRollRad) > 0.12 && iasKts >= 175) {
        targetPitchRate += (THREE.MathUtils.degToRad(0.8) - currentPitchRad) * 0.85;
      }
    }

    // Unequal thrust pushes the nose towards the failed starboard powerplant.
    // EASY trims most of the deflection. PRO leaves counter-rudder to the pilot.
    const asymmetric = systemsState.engineIsolated ? 1 : Math.max(0,70-(systemsState.subsystems?.engine??100))/175;
    targetYawRate -= asymmetric * this.throttle * (isEasy?.006:.046);
    targetRollRate -= asymmetric * this.throttle * (isEasy?.024:.044);

    // Deterministic stall physics driven by simulation clock (never performance.now()).
    this.stalling = iasKts < stallSpeedKts && this.position.y > groundHeight + 2.5;
    if (this.stalling) {
      const deficit = Math.min(1, (stallSpeedKts - iasKts) / 42);
      if (isEasy) {
        targetPitchRate = Math.min(targetPitchRate, -0.35 * deficit);
      } else {
        targetPitchRate -= 0.72 * deficit;
        targetRollRate += Math.sin(this.simTime * 8.0) * 0.65 * deficit;
      }
    }

    const angLerp = 1 - Math.exp(-dt * (isEasy ? 9.5 : 6.8));
    this.angularRate.x = THREE.MathUtils.lerp(this.angularRate.x, targetPitchRate, angLerp);
    this.angularRate.z = THREE.MathUtils.lerp(this.angularRate.z, targetRollRate, angLerp);
    this.angularRate.y = THREE.MathUtils.lerp(this.angularRate.y, targetYawRate, angLerp);

    // Apply EASY horizontal coordinated turn around WORLD_UP BEFORE body-frame attitude rates.
    if (isEasy && Math.abs(worldTurnRate) > 0.0001) {
      // Positive rollRad (left bank) turns LEFT (+Y yaw around WORLD_UP).
      this._tmpQWorld.setFromAxisAngle(WORLD_UP, worldTurnRate * dt);
      this.quaternion.premultiply(this._tmpQWorld);
    }

    this._tmpQPitch.setFromAxisAngle(LOCAL_RIGHT, this.angularRate.x * dt);
    this._tmpQYaw.setFromAxisAngle(LOCAL_UP, this.angularRate.y * dt);
    this._tmpQRoll.setFromAxisAngle(LOCAL_FORWARD, -this.angularRate.z * dt);

    this.quaternion.multiply(this._tmpQYaw);
    this.quaternion.multiply(this._tmpQPitch);
    this.quaternion.multiply(this._tmpQRoll);
    this.quaternion.normalize();

    this._tmpFwd.copy(LOCAL_FORWARD).applyQuaternion(this.quaternion).normalize();
    this._tmpUp.copy(LOCAL_UP).applyQuaternion(this.quaternion).normalize();
    this._tmpRight.copy(LOCAL_RIGHT).applyQuaternion(this.quaternion).normalize();

    // Thrust calibrated directly to MIL 485 KTS and AB 640 KTS equilibrium, scaled by engine subsystem health!
    const engineHealth = systemsState.fuelPct > 0
      ? Math.max(0.42, ((systemsState.hullPct / 100) * 0.40 + 0.60) * perf.thrustScale)
      : 0;
    const baseMaxMs = (this.afterburner ? this.spec.abMaxKts : this.spec.milMaxKts) * KTS_TO_MS;
    const power = this.afterburner ? 1.0 : this.throttle;
    let dragCoeff = BASE_DRAG_COEFF;
    if (this.flapsDown) dragCoeff += 0.00028;
    if (this.gearDown) dragCoeff += 0.00022;
    if (this.airbrake) dragCoeff += 0.00072;

    const speedSq = prevSpeedMs * prevSpeedMs;
    const maxThrustAccel = baseMaxMs * baseMaxMs * BASE_DRAG_COEFF;
    const thrust = maxThrustAccel * power * engineHealth;
    // Scale excess thrust only, preserving top speed and idle glide.
    const thrustAccel = thrust + Math.max(0, thrust - speedSq * BASE_DRAG_COEFF) * (this.spec.acceleration - 1);
    const gTurnDrag = Math.abs(this.angularRate.x) * 4.5 + Math.abs(this.gLoad - 1.0) * 0.85;
    const dragAccel = speedSq * dragCoeff + gTurnDrag;

    const alignRate = this.stalling ? 1.8 : 4.4 * Math.max(0.35, lowSpeedRatio);
    this._tmpVelDir.copy(this.velocity).normalize();
    const prevAoACos = THREE.MathUtils.clamp(this._tmpVelDir.dot(this._tmpFwd), -1, 1);
    this.aoaDeg = THREE.MathUtils.radToDeg(Math.acos(prevAoACos));

    const speedAfterAxial = Math.max(
      14,
      prevSpeedMs + (thrustAccel - dragAccel - this._tmpFwd.y * PHYSICS_CONSTANTS.gravity * 0.92) * dt,
    );

    const newDir = this._tmpVelDir.lerp(this._tmpFwd, 1 - Math.exp(-dt * alignRate)).normalize();
    this.velocity.copy(newDir).multiplyScalar(speedAfterAxial);

    // Real ballistic bow sink if pilot fails to rotate nose up off the carrier catapult!
    if (this.stalling) {
      const sinkExtra = (stallSpeedKts - iasKts) * 0.24;
      this.velocity.y -= Math.max(2.0, sinkExtra) * dt * 2.2;
    } else if (launchGraceActive && THREE.MathUtils.radToDeg(currentPitchRad) < 4.5 && this.position.y < 60) {
      // Unrotated bow exit drops toward Boreal Strait unless pilot pulls nose up (~10 deg).
      this.velocity.y = Math.min(this.velocity.y - 12.0 * dt, -8.5);
    }

    // Natural low-speed gravity sink factor when below safe lift margin.
    const liftFactor = THREE.MathUtils.clamp(iasKts / stallSpeedKts, 0, 1.02);
    const netVertGravity = (1.0 - liftFactor * liftFactor) * PHYSICS_CONSTANTS.gravity * 0.78;
    if (netVertGravity > 0) this.velocity.y -= netVertGravity * dt;

    // Air-mass crosswind transport: keeps air-relative velocity pure for IAS/AOA/lift while drifting ground track.
    this.groundVelocity.copy(this.velocity);
    this.groundVelocity.x += this.crosswindX;
    this.position.addScaledVector(this.groundVelocity, dt);

    // G-load combines body vertical acceleration + EASY horizontal turn centripetal load.
    const centripG = ((Math.abs(this.angularRate.x) * Math.sign(this.angularRate.x) + Math.abs(worldTurnRate) * 0.35) * prevSpeedMs) / PHYSICS_CONSTANTS.gravity;
    const rawG = this._tmpUp.y + centripG * (isEasy ? 0.92 : 1.15);
    this.gLoad = THREE.MathUtils.lerp(this.gLoad, THREE.MathUtils.clamp(rawG, -4.0, 11.5), 1 - Math.exp(-dt * 10));

    const targetVortex = this.gLoad > 4.2 && iasKts > 190 ? Math.min(1, (this.gLoad - 4.2) / 3.8) : 0;
    this.wingVortex = THREE.MathUtils.lerp(this.wingVortex, targetVortex, 1 - Math.exp(-dt * 7));

    this.updateTelemetry(groundHeight);
  }

  updateTelemetry(groundHeight) {
    this.euler.setFromQuaternion(this.quaternion, 'YXZ');
    const { pitchRad, rollRad } = this.getBasisAttitude();
    this.speedMs = this.velocity.length();
    this.iasKts = this.speedMs * MS_TO_KTS;
    this.mach = this.iasKts / 661.47;
    this.altitudeFt = this.position.y * M_TO_FT;
    this.radarAltFt = Math.max(0, (this.position.y - groundHeight) * M_TO_FT);
    this.vsiFpm = this.velocity.y * M_TO_FT * 60;
    this.sinkRateMs = Math.max(0, -this.velocity.y);
    this.pitchDeg = THREE.MathUtils.radToDeg(pitchRad);
    // Display roll positive = right wing down OR keep consistent with horizon roll sign used by HUD/PFD:
    this.rollDeg = THREE.MathUtils.radToDeg(rollRad);

    this._tmpFwd.copy(LOCAL_FORWARD).applyQuaternion(this.quaternion);
    let hdg = THREE.MathUtils.radToDeg(Math.atan2(this._tmpFwd.x, -this._tmpFwd.z));
    if (hdg < 0) hdg += 360;
    this.headingDeg = hdg;
  }

  getForwardVector(out = new THREE.Vector3()) {
    return out.copy(LOCAL_FORWARD).applyQuaternion(this.quaternion).normalize();
  }

  getUpVector(out = new THREE.Vector3()) {
    return out.copy(LOCAL_UP).applyQuaternion(this.quaternion).normalize();
  }

  getRightVector(out = new THREE.Vector3()) {
    return out.copy(LOCAL_RIGHT).applyQuaternion(this.quaternion).normalize();
  }

  getWorldUp() {
    return WORLD_UP;
  }
}

export { turnEfficiency, PHYSICS_CONSTANTS, FlightPhysics };
