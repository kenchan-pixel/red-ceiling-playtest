import { Hangar } from './hangar.js';
import { ORDERS } from './missions-data.js';
// Fixed 60Hz game loop, state machine, ACES Filmic sRGB WebGL renderer,
// hull destruction handling, mission success separation, modal pause, and smooth camera handoff.

import * as THREE from '../vendor/three.module.min.js';
import { FlightPhysics } from './aerodynamics.js';
import { SystemsManager } from './damage-fuel.js';
import { FlightControls } from './flight-controls.js';
import { CockpitInstruments } from './cockpit-instruments.js';
import { CameraRig } from './camera-rig.js';
import { AudioSynth } from './audio-synth.js';
import { CRASH_REASONS, RunwayLandingSystem } from './runway-landing.js';
import { MissionController } from './missions.js';
import { createPlayerAircraftMesh } from './aircraft-mesh.js';
import { AtmosphereSystem } from './atmosphere.js';
import { getRearMirrorRect, HudOverlay } from './hud-overlay.js';
import { AIRCRAFT_SPECS, getSortieById, M_TO_FT, WEATHER_PRESETS } from './missions-data.js';
import { GEAR_CLEARANCE, getCarrierDeckInfo, WorldTerrain } from './terrain-generator.js';

export class FlightGameLoop {
  constructor(glCanvas, hudCanvas, hooks = {}) {
    this.glCanvas = glCanvas;
    this.hudCanvas = hudCanvas;
    this.hooks = hooks;

    const params = new URLSearchParams(window.location.search);
    const keepBuffer = params.has('shot');

    this.renderer = new THREE.WebGLRenderer({
      canvas: glCanvas,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: keepBuffer,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();
    this.deckLight = new THREE.DirectionalLight(0xffebcf,2.2);
    this.deckLight.position.set(8,12,6);
    this.scene.add(this.deckLight);
    this.camera = new THREE.PerspectiveCamera(68, 16 / 10, 0.35, 32000);
    this.rearCamera = new THREE.PerspectiveCamera(74, 2.5, 0.5, 32000);
    this.lookBackHeld = false;

    this.spec = AIRCRAFT_SPECS['vx-17'];
    this.atmosphere = new AtmosphereSystem(this.scene);
    this.terrain = new WorldTerrain(this.scene);
    this.playerMesh = createPlayerAircraftMesh(this.spec);
    this.scene.add(this.playerMesh.root);

    this.cockpit = new CockpitInstruments(this.scene);
    this.cameraRig = new CameraRig(this.camera);
    this.hud = new HudOverlay(hudCanvas);
    this.controls = new FlightControls();
    this.controls.attach(glCanvas);
    this.physics = new FlightPhysics(this.spec);
    this.systems = new SystemsManager(this.spec);
    this.landing = new RunwayLandingSystem();
    this.mission = new MissionController(this.scene);
    this.audio = new AudioSynth();

    this.state = 'MENU';
    this.prevStateBeforePause = 'FLYING';
    this.stateBeforeModal = null;
    this.modalPauseDepth = 0;
    this.isStagedShot = false;
    this.stagedFrozen = false;
    this.stagedCameraOverride = null;
    this.currentSortie = getSortieById('sortie-01');
    this.elapsedSec = 0;
    this.fxSmokeTimer = 0;
    this.warnings = { stall: false, redCeiling: false, lowAlt: false, missileInbound: false };
    this.lastOutcome = null;
    this.fixedDt = 1 / 60;
    this.accumulator = 0;
    this.lastFrameTime = 0;
    this.rafId = null;

    this.applySettings();
    this.loadSortie(this.currentSortie.id, false);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 120));
  }

  get physicsMode() {
    return this.controls.settings.flightMode;
  }

  isTouchVisible() {
    const active = this.state === 'DECK_READY' || this.state === 'CATAPULT_ROLL' || this.state === 'FLYING';
    return active && this.controls.shouldShowTouchUI();
  }

  getGroundHeight(x, z) {
    return this.landing.getActiveGroundInfo(x, z, this.terrain.getLiveDeckY(z)).height;
  }

  setAircraft(aircraftId, nextSpec = AIRCRAFT_SPECS[aircraftId]) {
    if (!nextSpec) return false;
    const sameMesh = nextSpec.id === this.spec.id;
    this.spec = nextSpec;
    this.physics.spec = nextSpec;
    this.physics.wingSweepDeg = nextSpec.wingSweepMinDeg ?? 28;
    this.systems.spec = nextSpec;
    if (this.state === 'MENU' || this.state === 'DECK_READY') {
      this.systems.ammoGun = nextSpec.ammoGun;
      this.systems.ammoMissile = nextSpec.ammoMissile;
      this.systems.ammoFlare = nextSpec.ammoFlare;
    }

    if (sameMesh) return false;
    if (this.playerMesh?.root) {
      this.scene.remove(this.playerMesh.root);
      const geos = new Set();
      const mats = new Set();
      const texs = new Set();
      this.playerMesh.root.traverse?.((child) => {
        if (child.geometry && !geos.has(child.geometry)) {
          geos.add(child.geometry);
          child.geometry.dispose?.();
        }
        if (child.material) {
          const list = Array.isArray(child.material) ? child.material : [child.material];
          for (const m of list) {
            if (m && !mats.has(m)) {
              mats.add(m);
              if (m.map && !texs.has(m.map)) {
                texs.add(m.map);
                m.map.dispose?.();
              }
              m.dispose?.();
            }
          }
        }
      });
    }
    this.playerMesh = createPlayerAircraftMesh(this.spec);
    this.scene.add(this.playerMesh.root);
    this.syncPlayerMesh();
    this.cameraRig.update(this.fixedDt, this, true);
    this.hooks.onAircraftChange?.(this.spec);
    return true;
  }

  applySettings() {
    this.cameraRig.setBaseFov(this.controls.settings.fov);
    this.audio.setVolume(this.controls.settings.volume);
    this.hooks.onSettingsApplied?.(this.controls.settings);
  }

  resize() {
    const w = window.innerWidth || 1200;
    const h = window.innerHeight || 750;
    const dpr = Math.min(window.devicePixelRatio || 1, w < 700 ? 1.5 : 2);
    this.renderer.setSize(w, h, false);
    this.hud.resize(w, h, dpr);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.hooks.onResize?.();
  }

  pushRadio(callsign, text) {
    this.hooks.onRadio?.(callsign, text);
  }

  setCameraMode(mode) {
    const prev = this.cameraRig.mode;
    this.cameraRig.mode = mode;
    const showCockpit = mode === 'cockpit' && this.state !== 'LANDED' && this.state !== 'CRASHED';
    this.cockpit.setVisible(showCockpit);
    this.playerMesh.root.visible = !showCockpit;
    if (prev === 'cockpit' && mode !== 'cockpit') {
      this.cameraRig.snapChase(this.physics);
    }
    this.hooks.onCameraChange?.(mode);
  }

  setModalPaused(open) {
    this.controls.setModalOpen(open);
    if (open) {
      if (this.modalPauseDepth === 0) {
        this.stateBeforeModal = this.state;
        if (this.state === 'DECK_READY' || this.state === 'CATAPULT_ROLL' || this.state === 'FLYING') {
          this.prevStateBeforePause = this.state;
          this.state = 'PAUSED';
          this.audio.silenceAlerts();
        }
      }
      this.modalPauseDepth += 1;
    } else {
      this.modalPauseDepth = Math.max(0, this.modalPauseDepth - 1);
      if (this.modalPauseDepth === 0 && this.stateBeforeModal !== null) {
        const restoreState = this.stateBeforeModal;
        this.stateBeforeModal = null;
        if (this.state === 'PAUSED' && restoreState !== 'PAUSED') {
          this.controls.clearActions();
          this.state = restoreState;
        }
        this.hooks.onStateChange?.(this.state, this);
      }
    }
  }

  loadSortie(sortieId, startImmediately = true) {
    this.camera.clearViewOffset();
    this.currentSortie = getSortieById(sortieId);
    const weather = WEATHER_PRESETS[this.currentSortie.weather] ?? WEATHER_PRESETS.ARCTIC_DAWN;
    this.atmosphere.applyWeather(weather);
    this.terrain.applyWaterTheme(weather);
    this.physics.crosswindX = weather.crosswindX ?? 0;

    this.practiceFinal = false;
    this.arrestSpeed = 0;
    this.landing.reset();
    this.mission.loadSortie(this.currentSortie);
    this.systems.reset(this.currentSortie.fuelStart ?? 100);
    this.cameraRig.shake = 0;
    this.elapsedSec = 0;
    this.fxSmokeTimer = 0;
    this.lastOutcome = null;
    this.lookBackHeld = false;
    this.stateBeforeModal = null;
    this.modalPauseDepth = 0;
    this.isStagedShot = false;
    this.stagedFrozen = false;
    this.stagedCameraOverride = null;
    this.controls.setModalOpen(false);
    this.clearWarnings();

    if (this.currentSortie.id === 'sortie-12') this.systems.hullPct = 61;
    if (startImmediately && this.currentSortie.startMode === 'AIRBORNE' && this.currentSortie.startState) {
      const st = this.currentSortie.startState;
      this.physics.setState({
        x: st.x,
        y: st.y,
        z: st.z,
        headingDeg: st.headingDeg ?? 0,
        speedKts: st.speedKts ?? 340,
        gearDown: false,
        flapsDown: false,
      });
      this.landing.recordPrevPos(this.physics.position);
      this.controls.resetFlightInputs(0.76, false);
      this.physics.throttle = 0.76;
      this.physics.afterburner = false;
      this.physics.airbrake = false;
      this.state = startImmediately ? 'FLYING' : 'MENU';
    } else {
      this.landing.prepareDeckLaunch(this.physics);
      this.controls.resetFlightInputs(0.45, false);
      this.physics.throttle = 0.45;
      this.physics.afterburner = false;
      this.physics.airbrake = false;
      this.state = startImmediately ? 'DECK_READY' : 'MENU';
    }

    this.syncPlayerMesh();
    this.setCameraMode('chase');
    this.cameraRig.update(this.fixedDt, this, true);

    if (startImmediately && this.currentSortie.radioIntro) {
      this.pushRadio(this.currentSortie.radioIntro.callsign, this.currentSortie.radioIntro.text);
    }
    this.hooks.onStateChange?.(this.state, this);
  }

  breakStorm() {
    this.atmosphere.applyWeather(WEATHER_PRESETS.ARCTIC_DAWN);
    this.terrain.applyWaterTheme(WEATHER_PRESETS.ARCTIC_DAWN);
    this.physics.crosswindX = 0;
  }

  startFinalPractice() {
    this.loadSortie('free-flight', false);
    this.camera.clearViewOffset();
    this.practiceFinal = true;
    this.physics.crosswindX = 0;
    this.landing.reset();
    this.mission.phaseIndex = this.currentSortie.phases.length - 1;
    this.mission.startCurrentPhase();
    this.physics.setState({ x: 0, y: 102, z: 1980, headingDeg: 0, pitchDeg: -3.8,
      speedKts: 145, gearDown: true, flapsDown: true });
    this.controls.resetFlightInputs(0.17, false);
    this.physics.throttle = 0.17;
    this.state = 'FLYING';
    this.syncPlayerMesh();
    this.cameraRig.update(this.fixedDt, this, true);
    this.hooks.onStateChange?.(this.state, this);
  }

  clearWarnings() {
    this.warnings.stall = false;
    this.warnings.redCeiling = false;
    this.warnings.lowAlt = false;
    this.warnings.missileInbound = false;
  }

  start() {
    if (this.rafId !== null) return;
    this.lastFrameTime = performance.now();
    const tick = (now) => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = Math.min(0.05, Math.max(0, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      this.accumulator += rawDt;

      while (this.accumulator >= this.fixedDt) {
        this.stepFixed(this.fixedDt);
        this.accumulator -= this.fixedDt;
      }

      this.renderFrame();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  triggerCatapultFromUI() {
    this.audio.unlock();
    if (this.state !== 'DECK_READY') return;
    this.controls.setThrottle(Math.max(0.92, this.controls.throttle));
    this.controls.setAfterburner(true);
    const pwr = this.controls.getEffectivePower();
    this.physics.throttle = pwr.rawThrottle;
    this.physics.afterburner = pwr.afterburner;
    if (this.landing.tryTriggerCatapult(this.physics, this.controls)) {
      this.state = 'CATAPULT_ROLL';
      this.pushRadio('CAT 1 SHOOTER', 'Launch! Rotate nose up to 10° (S) on bow exit.');
      this.hooks.onStateChange?.(this.state, this);
    }
  }

  toggleCamera() {
    this.setCameraMode(this.cameraRig.mode === 'cockpit' ? 'chase' : 'cockpit');
  }

  toggleFlightMode() {
    const next = this.controls.settings.flightMode === 'EASY' ? 'PRO' : 'EASY';
    this.controls.updateSettings({ flightMode: next });
    this.applySettings();
    this.pushRadio('AVIONICS', next === 'PRO' ? 'PRO 6-DOF active — zero auto-level assist.' : 'EASY assist active.');
  }

  togglePause() {
    if (this.state === 'PAUSED') {
      this.controls.clearActions();
      this.state = this.prevStateBeforePause;
      this.hooks.onStateChange?.(this.state, this);
    } else if (this.state === 'DECK_READY' || this.state === 'CATAPULT_ROLL' || this.state === 'FLYING') {
      this.prevStateBeforePause = this.state;
      this.state = 'PAUSED';
      this.controls.clearActions();
      this.audio.silenceAlerts();
      this.hooks.onStateChange?.(this.state, this);
    }
  }

  finishEndedState(outcomeReport) {
    const order = ORDERS[this.currentSortie.id];
    if (outcomeReport.missionSuccess && order && !this.practiceFinal) {
      const earned = order[3](this, outcomeReport);
      Object.assign(outcomeReport, this.landing.scoreRecovery(outcomeReport.wire, outcomeReport, this.systems, earned));
      outcomeReport.challenge = order[2];
    }
    this.lastOutcome = outcomeReport;
    this.state = outcomeReport.outcome;
    this.lookBackHeld = false;
    this.clearWarnings();
    this.audio.silenceAlerts();
    this.controls.clearActions();

    // Always force exterior Chase orbit & restore aircraft mesh visibility (never hide ship on debrief!).
    this.setCameraMode('chase');
    this.cameraRig.update(this.fixedDt, this, true);

    if (outcomeReport.outcome === 'LANDED') {
      this.arrestSpeed = outcomeReport.wire ? outcomeReport.iasKts * 0.514444 : 0;
      this.audio.playArrest();
      this.systems.refuelAndRepair();
    } else {
      this.audio.playExplosion();
      this.mission.spawnExplosion(this.physics.position, 1.8);
    }
    this.hooks.onStateChange?.(this.state, this);
  }

  triggerAirframeDestroyed(carrierLost = false) {
    const p = this.physics;
    const report = {
      outcome: 'CRASHED',
      missionSuccess: false,
      title: carrierLost ? 'CV-14 LOST' : this.systems.hitCause || CRASH_REASONS.AIRFRAME_DESTROYED,
      detail: carrierLost ? "A strike reached the deck. Intercept the red threats before they cross CV-14." : `Airframe integrity reached 0% (${this.systems.hitCause || 'structural failure'}).`,
      grade: 'MIA',
      surface: 'IN-FLIGHT BREAKUP',
      iasKts: Math.round(p.iasKts),
      sinkRateMs: Number(p.sinkRateMs.toFixed(1)),
      rollDeg: Number(p.rollDeg.toFixed(1)),
      altFt: Math.round(p.altitudeFt),
      gearDown: p.gearDown,
      fuelPct: Math.round(this.systems.fuelPct),
      hullPct: 0,
      ringsCleared: this.mission.ringsCleared,
      kills: this.mission.kills,
      timeSec: Math.round(this.elapsedSec),
      coachTip: carrierLost ? 'Turn back toward CV-14 after the first wave. Prioritise the missiles.' : this.systems.hitCause === 'STRUCTURAL OVER-G'
        ? 'Ease stick pull below 8.8 G — manage corner speed (310–370 KTS) to prevent airframe fatigue.'
        : 'Stay below the radar ceiling, pop flares (X) on missile lock, and break hard across threat bearing.',
    };
    this.finishEndedState(report);
  }

  stepFixed(dt) {
    if (this.rotationBlocked) return;
    if (this.stagedFrozen) return;
    if (this.controls.consumeAction('settings')) {
      this.hooks.onToggleSettings?.();
      return;
    }

    if (this.controls.modalOpen || this.state === 'MENU' || this.state === 'PAUSED') {
      this.lookBackHeld = false;
      if (this.state === 'PAUSED' && this.controls.consumeAction('pause')) {
        this.togglePause();
      }
      this.controls.clearActions();
      if (this.state !== 'MENU') return;
      this.atmosphere.update(dt, this.camera.position);
      this.terrain.update(dt, this.physics.position, this.mission.radarCeilingFt, this.mission.forceRedCeilingGlow, Boolean(this.controls.settings.landingGuide));
      if (this.state === 'MENU') {
        {
          this.physics.position.y = this.terrain.getLiveDeckY(this.physics.position.z) + GEAR_CLEARANCE;
          this.playerMesh.root.position.y = this.physics.position.y;
        }
        this.cameraRig.orbitAngle += dt * 0.18;
        const a = 1.06 + Math.sin(this.cameraRig.orbitAngle)*0.38;
        const p = this.physics.position;
        const d = Math.max(19,32/this.camera.aspect);
        this.camera.position.set(p.x + Math.sin(a)*d, p.y+5.6, p.z+Math.cos(a)*d);
        this.camera.lookAt(p.x,p.y,p.z);
        this.camera.setViewOffset(this.hud.width,this.hud.height,-this.hud.width*0.15,this.hud.height*0.075,this.hud.width,this.hud.height);
      }
      return;
    }

    if (this.controls.consumeAction('pause')) {
      this.togglePause();
      return;
    }
    if (this.controls.consumeAction('camera')) this.toggleCamera();
    if (this.controls.consumeAction('toggleMode')) this.toggleFlightMode();
    if (this.controls.consumeAction('padlock')) {
      this.setCameraMode(this.cameraRig.mode === 'padlock' ? 'chase' : 'padlock');
    }

    const input = this.controls.sample(dt);
    this.lookBackHeld = Boolean(input.lookBack);

    if (this.controls.consumeAction('gear') && !this.landing.rollout && (this.state === 'FLYING' || this.state === 'DECK_READY')) {
      this.physics.gearDown = !this.physics.gearDown;
      this.physics.hookDown = this.physics.gearDown;
    }
    if (this.controls.consumeAction('flaps') && (this.state === 'FLYING' || this.state === 'DECK_READY')) {
      this.physics.flapsDown = !this.physics.flapsDown;
    }
    if (this.controls.consumeAction('cycleTarget')) this.mission.cycleTarget();
    if (this.controls.consumeAction('flare') && this.state === 'FLYING') {
      this.mission.spawnFlareBurst(this.physics, this.systems, this.audio);
    }
    if (this.controls.consumeAction('missile') && this.state === 'FLYING') {
      this.mission.fireMissile(this.playerMesh, this.physics, this.systems, this.audio, this);
    }

    const fireOrCat = this.controls.consumeAction('fireOrCatapult');

    if (this.state === 'DECK_READY') {
      this.physics.position.y = this.terrain.getLiveDeckY(this.physics.position.z) + GEAR_CLEARANCE;
      this.physics.throttle = input.throttle;
      this.physics.afterburner = input.afterburner;
      this.physics.airbrake = input.airbrake;
      if (fireOrCat) {
        this.audio.unlock();
        if (this.landing.tryTriggerCatapult(this.physics, this.controls)) {
          this.state = 'CATAPULT_ROLL';
          this.pushRadio('CAT 1 SHOOTER', 'Catapult fired — rotate nose up to 10° (S) on bow exit.');
          this.hooks.onStateChange?.(this.state, this);
        } else {
          this.pushRadio('DECK CREW', 'Throttle up to >= 85% (Shift or Tab AB) before firing catapult.');
        }
      }
      this.hooks.onChecklistTick?.(this);
    } else if (this.state === 'CATAPULT_ROLL') {
      this.elapsedSec += dt;
      this.fxSmokeTimer += dt;
      if (this.fxSmokeTimer >= 0.06) {
        this.fxSmokeTimer = 0;
        const steamPos = this.physics.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.4, -1.6, 2.2));
        this.mission.spawnSmokePuff(steamPos, '#eef6ff', 1.9, 1.35);
      }
      const departed = this.landing.stepCatapultRoll(dt, this.physics, this.controls, this.terrain.getLiveDeckY(this.physics.position.z));
      this.mission.updateEffects(dt);
      if (departed) {
        this.state = 'FLYING';
        this.hooks.onStateChange?.(this.state, this);
      }
    } else if (this.state === 'FLYING') {
      this.elapsedSec += dt;
      this.landing.recordPrevPos(this.physics.position);

      const groundH = this.getGroundHeight(this.physics.position.x, this.physics.position.z);
      if (this.landing.launchGraceTimer > 0 && (this.physics.pitchDeg >= 8.5 || this.physics.position.y >= 56)) {
        this.landing.rotationAchieved = true;
      }
      if (this.landing.rollout) {
        this.physics.throttle = input.throttle;
        this.physics.afterburner = input.afterburner;
      } else this.physics.step(
        dt,
        input,
        this.systems,
        groundH,
        this.landing.launchGraceTimer > 0 && !this.landing.rotationAchieved,
      );
      this.systems.update(dt, this.physics, true);

      if (this.systems.hullPct < 65) {
        this.fxSmokeTimer += dt;
        if (this.fxSmokeTimer >= 0.1) {
          this.fxSmokeTimer = 0;
          const right = this.physics.getRightVector(new THREE.Vector3());
          const dmgPos = this.physics.position.clone().addScaledVector(right, 1.3).add(new THREE.Vector3(0, 0.2, 4.5));
          const col = this.systems.hullPct < 35 ? '#ff7b3b' : '#4a535c';
          this.mission.spawnSmokePuff(dmgPos, col, this.systems.hullPct < 35 ? 2.1 : 1.7, 1.8);
        }
      }

      if (input.firingGun) {
        this.mission.fireGun(this.playerMesh, this.physics, this.systems, this.audio);
      }

      this.mission.update(dt, this, true);
      if (this.state !== 'FLYING') return;

      // C2 fix: zero hull integrity ALWAYS destroys the aircraft immediately!
      if (this.systems.hullPct <= 0) {
        this.triggerAirframeDestroyed();
        return;
      }

      this.warnings.stall = this.physics.stalling;
      this.warnings.redCeiling = Boolean(this.mission.radarCeilingFt && this.physics.altitudeFt > this.mission.radarCeilingFt);
      this.warnings.lowAlt = this.physics.radarAltFt < 85 && !this.physics.gearDown;
      this.warnings.missileInbound = this.mission.missileInbound;

      const contact = this.landing.evaluateContact(dt, this.physics, this.systems, {
        ringsCleared: this.mission.ringsCleared,
        kills: this.mission.kills,
        elapsedSec: this.elapsedSec,
      }, this.terrain.getLiveDeckY(this.physics.position.z));
      if (contact) {
        if (contact.outcome === 'BOLTER') {
          this.state = 'FLYING';
          this.spawnBolterSmoke(this.physics.position);
          this.audio.playBolter();
          this.pushRadio('LSO PADDLES', 'BOLTER! BOLTER! Full power — climb & re-enter carrier pattern!');
          this.cameraRig.addShake(0.45);
        } else {
          // C1 & H4 fix: separate landingSuccess from missionSuccess + enforce required carrier wire trap!
          if (contact.outcome === 'LANDED') {
            const activePhase = this.mission.getCurrentPhase();
            if (!this.mission.isReadyForRecovery()) {
              contact.missionSuccess = false;
              contact.title = 'SORTIE ABORTED — EARLY RTB';
              contact.grade = 'INC';
              contact.detail = `Safe recovery at ${contact.surface}, but mission incomplete. ${this.mission.getRemainingObjectivesText()}`;
              contact.coachTip = 'Complete all active sortie objectives before recovering, or divert only when fuel requires.';
            } else if ((activePhase?.requiredSite === 'carrier' || this.practiceFinal) && contact.surface !== 'CV-14 BOREALIS') {
              contact.missionSuccess = false;
              contact.title = 'WRONG RECOVERY SITE';
              contact.grade = 'INC';
              contact.detail = `Safe landing at ${contact.surface}, but orders require CV-14 Borealis carrier trap.`;
              contact.coachTip = 'Follow ICLS guidance south to CV-14 Borealis for the mandatory carrier wire trap.';
            } else if ((activePhase?.requireWire || this.practiceFinal) && contact.wire === null) {
              contact.missionSuccess = false;
              contact.title = 'MISSED WIRES — LOW POWER';
              contact.grade = 'INC';
              contact.detail = contact.missReason;
              contact.coachTip = 'Aim for the center stripe. Push power to 72% or more before the last wire to go around on a miss.';
            }
          }
          this.finishEndedState(contact);
        }
      }
    } else if (this.state === 'LANDED' || this.state === 'CRASHED') {
      if (this.state === 'LANDED' && this.lastOutcome?.surface === 'CV-14 BOREALIS') {
        const nextSpeed = Math.max(0, this.arrestSpeed - 42 * dt);
        this.physics.position.z -= (this.arrestSpeed + nextSpeed) * 0.5 * dt;
        this.arrestSpeed = nextSpeed;
        this.physics.position.y = this.terrain.getLiveDeckY(this.physics.position.z) + GEAR_CLEARANCE;
      }
      this.mission.updateEffects(dt);
      if (this.state === 'CRASHED' && Math.random() < 0.25) {
        this.mission.spawnSmokePuff(
          this.physics.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 2, (Math.random() - 0.5) * 4)),
          '#2b323a',
          3.4,
          3.6,
        );
      }
    }

    this.syncPlayerMesh(input);
    this.cockpit.update(this, dt);
    this.cameraRig.update(dt, this);
    this.atmosphere.update(dt, this.camera.position);
    this.terrain.update(dt, this.physics.position, this.mission.radarCeilingFt, this.mission.forceRedCeilingGlow, Boolean(this.controls.settings.landingGuide));
    this.audio.updateContinuous(this.state, this.physics, this.warnings);
  }

  spawnBolterSmoke(pos) {
    for (let i = 0; i < 4; i++) {
      this.mission.spawnSmokePuff(
        pos.clone().add(new THREE.Vector3((i - 1.5) * 1.4, -1.6, 1.5 + i * 0.8)),
        '#eef5fa',
        2.1,
        1.5,
      );
    }
  }

  syncPlayerMesh(input = { pitch: 0, roll: 0 }) {
    this.playerMesh.root.position.copy(this.physics.position);
    this.playerMesh.root.quaternion.copy(this.physics.quaternion);
    this.playerMesh.root.visible = this.cameraRig.mode !== 'cockpit' || this.state === 'LANDED' || this.state === 'CRASHED';
    this.cockpit.root.position.copy(this.physics.position);
    this.cockpit.root.quaternion.copy(this.physics.quaternion);
    this.playerMesh.updateVisuals({
      pitchCmd: input.pitch,
      rollCmd: input.roll,
      throttle: this.physics.throttle,
      afterburner: this.physics.afterburner,
      flapsDown: this.physics.flapsDown,
      gearDown: this.physics.gearDown,
      hookDown: this.physics.hookDown,
      airbrake: this.physics.airbrake,
      wingVortex: this.physics.wingVortex,
      wingSweepDeg: this.physics.wingSweepDeg,
      ammoMissile: this.systems.ammoMissile,
      radarAltFt: this.physics.radarAltFt,
    }, this.fixedDt);
  }

  shouldRenderRearMirror() {
    const baseOk = (
      this.cameraRig.mode === 'cockpit' &&
      Boolean(this.controls.settings.rearMirror) &&
      (this.state === 'DECK_READY' || this.state === 'CATAPULT_ROLL' || this.state === 'FLYING') &&
      !this.lookBackHeld
    );
    if (!baseOk) return false;
    // On narrow portrait phones, keep view clean unless a bandit is actually at 6 o'clock!
    if ((this.hud.width || 1200) < 560) {
      const fwd = this.physics.getForwardVector(new THREE.Vector3());
      for (const e of this.mission.enemies) {
        if (!e.alive) continue;
        const toE = e.mesh.root.position.clone().sub(this.physics.position);
        const dist = toE.length();
        if (dist > 10 && dist < 3500 && toE.multiplyScalar(1 / dist).dot(fwd) < -0.35) {
          return true;
        }
      }
      return false;
    }
    return true;
  }

  renderFrame() {
    if (this.inspecting && this.state==='MENU') {
      this.bay ??= new Hangar();
      this.bay.draw(this);
      return;
    }
    this.deckLight.visible = this.state === 'MENU';
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, this.hud.width, this.hud.height);
    this.renderer.render(this.scene, this.camera);

    if (this.shouldRenderRearMirror()) {
      const rect = getRearMirrorRect(this.hud.width, this.hud.height, this.isTouchVisible());
      const yBottom = Math.max(0, Math.round(this.hud.height - rect.y - rect.h));
      const prevCockpitVis = this.cockpit.root.visible;
      this.cockpit.root.visible = false;
      this.cameraRig.updateRearCamera(this.rearCamera, this);
      this.rearCamera.aspect = rect.w / rect.h;
      this.rearCamera.updateProjectionMatrix();

      this.renderer.setScissorTest(true);
      this.renderer.setViewport(Math.round(rect.x), yBottom, Math.round(rect.w), Math.round(rect.h));
      this.renderer.setScissor(Math.round(rect.x), yBottom, Math.round(rect.w), Math.round(rect.h));
      this.renderer.clearDepth();
      this.renderer.render(this.scene, this.rearCamera);
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, this.hud.width, this.hud.height);
      this.cockpit.root.visible = prevCockpitVis;
    }

    if (this.state !== 'MENU') this.hud.render(this);
    if (this.isTouchVisible()) this.hooks.onTouchStatusTick?.(this);
  }

  // Deterministic frozen live-3D showcase scenes for ?shot=1..4 (100% real engine + real HUD + zero localStorage pollution).
  stageScreenshot(shotId) {
    if (shotId === '1') {
      this.loadSortie('sortie-01', true);
      this.isStagedShot = true;
      this.state = 'FLYING';
      this.mission.forceRedCeilingGlow = true;
      this.physics.setState({
        x: -40,
        y: 136,
        z: 210,
        headingDeg: 0,
        pitchDeg: 1.8,
        rollDeg: -27,
        speedKts: 342,
        gearDown: false,
        flapsDown: false,
      });
      this.landing.recordPrevPos(this.physics.position);
      this.controls.resetFlightInputs(0.78, true);
      this.physics.throttle = 0.78;
      this.physics.afterburner = true;
      this.physics.wingVortex = 0.72;
      this.physics.gLoad = 3.8;
      this.systems.fuelPct = 78;
      this.systems.hullPct = 100;
      this.atmosphere.time = 1.4;
      this.stagedCameraOverride = {
        pos: new THREE.Vector3(-40 + 4.8, 136 + 5.6, 210 + 21.8),
        look: new THREE.Vector3(-40 + 2.8, 136 - 4.2, 210 - 52),
        fov: 61,
      };
      this.setCameraMode('chase');
    } else if (shotId === '2') {
      this.loadSortie('sortie-03', true);
      this.isStagedShot = true;
      this.state = 'FLYING';
      this.mission.phaseIndex = 1;
      this.mission.startCurrentPhase();
      this.mission.rings.forEach((r) => { r.mesh.visible = false; });
      this.mission.radarCeilingFt = 900;
      this.mission.forceRedCeilingGlow = false;
      this.physics.setState({
        x: -468,
        y: 76,
        z: -6888,
        headingDeg: 8,
        pitchDeg: -5.5,
        rollDeg: -31,
        speedKts: 368,
        gearDown: false,
        flapsDown: false,
      });
      this.landing.recordPrevPos(this.physics.position);
      this.controls.resetFlightInputs(0.92, true);
      this.physics.throttle = 0.92;
      this.physics.afterburner = true;
      this.physics.wingVortex = 0.76;
      this.physics.gLoad = 4.8;
      this.systems.fuelPct = 54;
      this.systems.hullPct = 92;
      this.systems.subsystems.fuelSys = 62;
      this.systems.subsystems.engine = 82;
      this.systems.fuelLeakRate = 0.08;
      this.atmosphere.time = 2.0;

      const radar = this.mission.strikeTargets[0];
      if (radar) {
        radar.hp = 45;
        this.mission.selectedTarget = radar;
        this.mission.lockedTarget = radar;
        this.mission.lockProgress = 1.0;
        this.mission.seekerLocked = true;
        const rTop = radar.mesh.position.clone().add(new THREE.Vector3(0, 18, 0));
        const blastPos = radar.mesh.position.clone().add(new THREE.Vector3(15, 16, 6));
        this.mission.spawnExplosion(blastPos, 1.55);
        this.mission.spawnSmokePuff(blastPos.clone().add(new THREE.Vector3(2, 13, -2)), '#2e2934', 6.2, 4.4);

        // Live player IR missile with continuous smoke ribbon streaking toward RADAR-ALPHA.
        const mPos = new THREE.Vector3(-456, 62, -6932);
        const mDir = rTop.clone().sub(mPos).normalize();
        const mMesh = this.mission.buildMissileMesh(true);
        mMesh.position.copy(mPos);
        mMesh.lookAt(mPos.clone().add(mDir));
        mMesh.rotateY(Math.PI);
        this.mission.group.add(mMesh);
        const pTrail = this.mission.createMissileTrail('#ffe8b8', 1.35);
        const pPts = [];
        for (let i = 0; i < 12; i++) {
          pPts.push(mPos.clone().addScaledVector(mDir, -i * 6.5));
        }
        pTrail.seedPoints(pPts);
        this.mission.missiles.push({
          mesh: mMesh,
          trail: pTrail,
          velocity: mDir.multiplyScalar(420),
          speed: 420,
          turnRate: 3.1,
          life: 6.0,
          fromPlayer: true,
          target: radar,
          smokeTimer: 0,
        });
      }

      // Ascending enemy SAM from nearby battery with warm orange-white ribbon trail.
      const samOrigin = new THREE.Vector3(-540, 26, -7650);
      const samPos = new THREE.Vector3(-502, 130, -7220);
      const samDir = new THREE.Vector3(0.14, 0.24, 0.96).normalize();
      const sMesh = this.mission.buildMissileMesh(false);
      sMesh.position.copy(samPos);
      sMesh.lookAt(samPos.clone().add(samDir));
      sMesh.rotateY(Math.PI);
      this.mission.group.add(sMesh);
      const sTrail = this.mission.createMissileTrail('#ffd0b2', 1.6);
      const sPts = [];
      for (let i = 0; i < 14; i++) {
        sPts.push(samPos.clone().lerp(samOrigin, i / 20));
      }
      sTrail.seedPoints(sPts);
      this.mission.missiles.push({
        mesh: sMesh,
        trail: sTrail,
        velocity: samDir.multiplyScalar(340),
        speed: 340,
        turnRate: 2.3,
        life: 6.0,
        fromPlayer: false,
        targetPlayer: true,
        smokeTimer: 0,
      });

      this.mission.spawnFlareBurst(this.physics, this.systems, null);
      this.stagedCameraOverride = {
        pos: new THREE.Vector3(-468 + 3.2, 76 + 6.8, -6888 + 23.8),
        look: new THREE.Vector3(-452, 46, -7025),
        fov: 60,
      };
      this.setCameraMode('chase');
    } else if (shotId === '3') {
      this.loadSortie('free-flight', true);
      this.isStagedShot = true;
      this.state = 'FLYING';
      this.mission.phaseIndex = 1;
      this.mission.rings.forEach((r) => { r.mesh.visible = false; });
      this.mission.radarCeilingFt = null;
      const deck = getCarrierDeckInfo();
      const dist = 165;
      this.physics.setState({
        x: 0,
        y: deck.deckY + GEAR_CLEARANCE + Math.tan(THREE.MathUtils.degToRad(3.8)) * dist,
        z: deck.touchdownZ + dist,
        headingDeg: 0,
        pitchDeg: -2.4,
        rollDeg: 0,
        speedKts: 142,
        gearDown: true,
        flapsDown: true,
      });
      this.physics.hookDown = true;
      this.landing.recordPrevPos(this.physics.position);
      this.controls.resetFlightInputs(0.56, false);
      this.physics.throttle = 0.56;
      this.systems.fuelPct = 68;
      this.systems.hullPct = 92;
      this.atmosphere.time = 1.1;
      this.stagedCameraOverride = null;
      this.setCameraMode('cockpit');
      this.cockpit.updateTimer = 1;
    } else if (shotId === '4') {
      this.loadSortie('sortie-04', true);
      this.isStagedShot = true;
      // Advance Sortie 04 genuinely past the ace duel into RUNWAY_RECOVERY before real evaluateContact().
      for (const e of this.mission.enemies) {
        e.alive = false;
        e.mesh.root.visible = false;
      }
      this.mission.kills = 1;
      this.mission.phaseIndex = 1;
      this.mission.startCurrentPhase();
      this.systems.fuelPct = 19;
      this.systems.hullPct = 86;
      this.elapsedSec = 164;

      this.terrain.resetDeckMotion();
      const deck = getCarrierDeckInfo();
      // Place hook tip exactly on Wire #3 (z = 780 -> aircraft z = 772.75) descending from above!
      this.physics.setState({
        x: 0,
        y: deck.deckY + GEAR_CLEARANCE - 0.04,
        z: deck.touchdownZ - 7.25,
        headingDeg: 0,
        pitchDeg: 0,
        rollDeg: 1.8,
        speedKts: 138,
        gearDown: true,
        flapsDown: true,
      });
      this.physics.velocity.set(0, -2.7, -71);
      this.physics.updateTelemetry(deck.deckY);
      this.landing.prevPos.set(0, deck.deckY + GEAR_CLEARANCE + 1.0, deck.touchdownZ - 7.25 + 4.5);
      this.landing.hasPrevPos = true;
      this.controls.resetFlightInputs(0.1, false);
      this.physics.throttle = 0.1;

      const contact = this.landing.evaluateContact(this.fixedDt, this.physics, this.systems, {
        ringsCleared: 0,
        kills: 1,
        elapsedSec: 164,
      });
      this.finishEndedState(contact);
      this.atmosphere.time = 1.6;
      this.atmosphere.update(0.25, new THREE.Vector3(-12, deck.deckY + 7.2, deck.touchdownZ + 12));
      this.stagedCameraOverride = {
        pos: new THREE.Vector3(-14.5, deck.deckY + 7.2, deck.touchdownZ + 14.5),
        look: new THREE.Vector3(3.6, deck.deckY + 1.8, deck.touchdownZ - 4.0),
        fov: 56,
      };
    }

    this.stagedFrozen = true;
    this.syncPlayerMesh();
    this.cockpit.update(this, 0.1);
    this.cameraRig.update(this.fixedDt, this, true);
    this.atmosphere.update(0.05, this.camera.position);
    this.terrain.update(this.fixedDt, this.physics.position, this.mission.radarCeilingFt, this.mission.forceRedCeilingGlow, Boolean(this.controls.settings.landingGuide));
    this.hooks.onStateChange?.(this.state, this);
    document.getElementById('radio-banner')?.classList.add('hidden');
    this.renderFrame();
  }
}
