// Horizon-stabilized chase camera, aspect-adaptive 3D cockpit camera, target padlock,
// smooth camera handoff (zero 878m jump!), and debrief slow-orbit camera.

import * as THREE from '../vendor/three.module.min.js';

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'chase'; // 'chase' | 'cockpit' | 'padlock'
    this.smoothPos = new THREE.Vector3(0, 26, 725);
    this.smoothLook = new THREE.Vector3(0, 22, 600);
    this.orbitAngle = 0.65;
    this.shake = 0;
    this.baseFov = 68;

    this._fwd = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._desiredPos = new THREE.Vector3();
    this._desiredLook = new THREE.Vector3();
    this._worldUp = new THREE.Vector3(0, 1, 0);
  }

  setBaseFov(fov) {
    this.baseFov = THREE.MathUtils.clamp(fov, 55, 85);
  }

  addShake(amount) {
    this.shake = Math.min(1.0, this.shake + amount);
  }

  snapChase(physics) {
    physics.getForwardVector(this._fwd);
    this.smoothPos.copy(physics.position).addScaledVector(this._fwd, -21.5).add(new THREE.Vector3(0, 5.4, 0));
    this.smoothLook.copy(physics.position).addScaledVector(this._fwd, 65).add(new THREE.Vector3(0, 1.4, 0));
    this.camera.position.copy(this.smoothPos);
    this.camera.up.copy(this._worldUp);
    this.camera.lookAt(this.smoothLook);
  }

  update(dt, sim, snap = false) {
    const p = sim.physics;
    this.shake = Math.max(0, this.shake - dt * 3.5);
    const report=sim.state==='LANDED' || sim.state==='CRASHED';
    if (!report && this.camera.view?.enabled) this.camera.clearViewOffset();

    if (sim.stagedCameraOverride) {
      const ov = sim.stagedCameraOverride;
      this.camera.fov = ov.fov ?? this.baseFov;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(ov.pos);
      this.camera.up.copy(ov.up ?? this._worldUp);
      this.camera.lookAt(ov.look);
      return;
    }

    const aspect = this.camera.aspect || 1.6;
    const speedBoost = THREE.MathUtils.clamp((p.iasKts - 220) / 420, 0, 1) * 7.5 + (p.afterburner ? 3.5 : 0);
    const cockpitFov = aspect < 1.0 ? Math.min(82, this.baseFov + 10) : Math.max(72, this.baseFov + 4);
    const targetFov = this.mode === 'cockpit' ? cockpitFov : this.baseFov + speedBoost;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, snap ? 1 : 1 - Math.exp(-dt * 5));
    this.camera.updateProjectionMatrix();

    if (report) {
      // Leave the aircraft centred in the unobscured part of the viewport
      // throughout the orbit, even when the report fills half a phone.
      const w=sim.hud.width, h=sim.hud.height;
      const panel=w<=1000||h<=620?Math.min(394,w*.55):Math.min(422,w*.4);
      if (w>0 && h>0) this.camera.setViewOffset(w,h,Math.floor(panel*.5+w*.01),0,w,h);
      if (snap) this.orbitAngle=-.72;
      this.orbitAngle += dt * 0.16;
      const dist = sim.state === 'LANDED' ? 19.6 : 38;
      const height = sim.state === 'LANDED' ? 6.6 : 16;
      const tx = p.position.x + Math.sin(this.orbitAngle) * dist;
      const tz = p.position.z + Math.cos(this.orbitAngle) * dist;
      const ty = p.position.y + height;
      const lookTarget = p.position.clone().add(new THREE.Vector3(0, 1.0, -1.45));
      if (snap) {
        this.smoothPos.set(tx, ty, tz);
        this.smoothLook.copy(lookTarget);
      } else {
        const lerpF = 1 - Math.exp(-dt * 3.2);
        this.smoothPos.lerp(new THREE.Vector3(tx, ty, tz), lerpF);
        this.smoothLook.lerp(lookTarget, lerpF);
      }
      this.camera.position.copy(this.smoothPos);
      this.camera.up.copy(this._worldUp);
      this.camera.lookAt(this.smoothLook);
      return;
    }

    if (this.mode === 'cockpit') {
      p.getForwardVector(this._fwd);
      p.getUpVector(this._up);
      // Raised eye & level sightline over the low-slung glare shield for panoramic visibility.
      const eyeZ = aspect < 1.0 ? -1.48 : -1.70;
      const eyeLocal = new THREE.Vector3(0, 1.46, eyeZ).applyQuaternion(p.quaternion);
      this.camera.position.copy(p.position).add(eyeLocal);
      if (sim.lookBackHeld) {
        this._desiredLook.copy(this.camera.position).addScaledVector(this._fwd, -40).addScaledVector(this._up, 2.5);
      } else {
        this._desiredLook.copy(this.camera.position).addScaledVector(this._fwd, 40).addScaledVector(this._up, -2.2);
      }
      this.camera.up.copy(this._up);
      this.camera.lookAt(this._desiredLook);

      // Keep smooth chase anchors synchronized so switching back to Chase never jumps 800m!
      this.smoothPos.copy(p.position).addScaledVector(this._fwd, -21.5).add(new THREE.Vector3(0, 5.4, 0));
      this.smoothLook.copy(p.position).addScaledVector(this._fwd, 65).add(new THREE.Vector3(0, 1.4, 0));
      return;
    }

    p.getForwardVector(this._fwd);
    p.getUpVector(this._up);
    p.getRightVector(this._right);

    if (sim.lookBackHeld) {
      this.camera.position.copy(p.position).addScaledVector(this._fwd, 18).add(new THREE.Vector3(0, 4.4, 0));
      this._desiredLook.copy(p.position).addScaledVector(this._fwd, -45).add(new THREE.Vector3(0, 1.0, 0));
      this.camera.up.copy(this._worldUp);
      this.camera.lookAt(this._desiredLook);
      // Keep chase anchor synced so releasing KeyL never causes a large camera snap.
      const chaseDist = sim.state === 'DECK_READY' ? 19.5 : 21.5;
      const chaseH = sim.state === 'DECK_READY' ? 5.6 : 5.4;
      this.smoothPos.copy(p.position).addScaledVector(this._fwd, -chaseDist).add(new THREE.Vector3(0, chaseH, 0));
      const cg = sim.getGroundHeight(this.smoothPos.x, this.smoothPos.z);
      if (this.smoothPos.y < cg + 4.0) this.smoothPos.y = cg + 4.0;
      this.smoothLook.copy(p.position).addScaledVector(this._fwd, 65).add(new THREE.Vector3(0, 1.4, 0));
      return;
    }

    const dist = sim.state === 'DECK_READY' ? 19.5 : 21.5;
    const heightOff = sim.state === 'DECK_READY' ? 5.6 : 5.4;

    this._desiredPos.copy(p.position)
      .addScaledVector(this._fwd, -dist)
      .add(new THREE.Vector3(0, heightOff, 0));

    const camGround = sim.getGroundHeight(this._desiredPos.x, this._desiredPos.z);
    if (this._desiredPos.y < camGround + 4.0) {
      this._desiredPos.y = camGround + 4.0;
    }

    const activeTarget = sim.mission.selectedTarget;
    if (this.mode === 'padlock' && activeTarget && activeTarget.alive) {
      this._desiredLook.copy(p.position).lerp(sim.mission.getTargetPos(activeTarget), 0.55);
    } else {
      this._desiredLook.copy(p.position).addScaledVector(this._fwd, 65).add(new THREE.Vector3(0, 1.4, 0));
    }

    const posLerp = snap ? 1 : 1 - Math.exp(-dt * 9.5);
    const lookLerp = snap ? 1 : 1 - Math.exp(-dt * 12.0);
    this.smoothPos.lerp(this._desiredPos, posLerp);
    this.smoothLook.lerp(this._desiredLook, lookLerp);

    this.camera.position.copy(this.smoothPos);
    if (this.shake > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.7;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.7;
    }

    const subtleUp = this._worldUp.clone().lerp(this._up, sim.physicsMode === 'PRO' ? 0.14 : 0.22).normalize();
    this.camera.up.copy(subtleUp);
    this.camera.lookAt(this.smoothLook);
  }

  updateRearCamera(rearCamera, sim) {
    const p = sim.physics;
    p.getForwardVector(this._fwd);
    p.getUpVector(this._up);
    rearCamera.position.copy(p.position).addScaledVector(this._up, 2.1).addScaledVector(this._fwd, -1.4);
    rearCamera.up.copy(this._up);
    this._desiredLook.copy(rearCamera.position).addScaledVector(this._fwd, -120);
    rearCamera.lookAt(this._desiredLook);
  }
}
