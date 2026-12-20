// Responsive tactical 2D HUD overlay:
// - Exact 3D-projected gun boresight & FOV-calibrated pitch ladder
// - Rear-view DAS 6-o'clock optical mirror bezel with bandit warning
// - Toggleable takeoff rotation cue & F/A-18-style ICLS landing guidance card
// - Touch-aware & viewport-adaptive safe zones (1200x750, 1920x1080, 844x390, 667x375, 390x844, 360x780).

import * as THREE from '../vendor/three.module.min.js';
import { WORLD_BOUNDS } from './terrain-generator.js';

export function getRearMirrorRect(w, h, touchActive) {
  if (w >= 900 && h >= 500) {
    return { x: w - 224, y: 44, w: 208, h: 74 };
  }
  if (h < 500) {
    const rightPad = touchActive ? 68 : 10;
    return { x: w - rightPad - 122, y: 38, w: 122, h: 40 };
  }
  if (w < 560) {
    return { x: Math.round((w - 136) / 2), y: 174, w: 136, h: 44 };
  }
  return { x: w - 180, y: 44, w: 164, h: 60 };
}

export class HudOverlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this._projV = new THREE.Vector3();
    this._leadTmp = new THREE.Vector3();
  }

  resize(width, height, dpr = 1) {
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  projectToScreen(worldPos, camera) {
    this._projV.copy(worldPos).project(camera);
    const inFront = this._projV.z >= -1 && this._projV.z <= 1;
    return {
      x: (this._projV.x * 0.5 + 0.5) * this.width,
      y: (-this._projV.y * 0.5 + 0.5) * this.height,
      inFront,
      z: this._projV.z,
    };
  }

  computeLayout(w, h, touchActive) {
    const isShort = h < 500;
    const isPortrait = w < 560;
    const rightRailReserve = (touchActive && !isPortrait) ? 68 : 0;
    const leftMargin = isPortrait ? 10 : Math.max(24, w * 0.045);
    const rightMargin = (isPortrait ? 10 : Math.max(24, w * 0.045)) + rightRailReserve;
    const tapeW = isPortrait ? 60 : 76;
    const tapeH = isShort ? Math.min(148, h * 0.38) : isPortrait ? Math.min(196, h * 0.23) : Math.min(280, h * 0.42);
    const tapeCy = isPortrait ? h * 0.34 : isShort ? h * 0.39 : h * 0.46;
    const topY = isShort ? 38 : 50;
    return { isShort, isPortrait, touchActive, leftMargin, rightMargin, tapeW, tapeH, tapeCy, topY };
  }

  render(sim) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    if (sim.state === 'MENU') return;

    const isCockpit = sim.cameraRig.mode === 'cockpit';
    const isEnded = sim.state === 'LANDED' || sim.state === 'CRASHED';
    const touchActive = Boolean(sim.isTouchVisible?.());
    const layout = this.computeLayout(w, h, touchActive);

    if (!isEnded && sim.systems.gBlackout > 0.02) {
      const gGrad = ctx.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.72);
      gGrad.addColorStop(0, 'rgba(0,0,0,0)');
      gGrad.addColorStop(1, `rgba(0,0,0,${sim.systems.gBlackout})`);
      ctx.fillStyle = gGrad;
      ctx.fillRect(0, 0, w, h);
    }
    if (!isEnded && sim.systems.damageFlash > 0.02) {
      ctx.fillStyle = `rgba(255,40,56,${sim.systems.damageFlash * 0.28})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.save();
    ctx.shadowColor = 'rgba(0, 6, 12, 0.88)';
    ctx.shadowBlur = 2;

    this.drawHeadingTape(ctx, w, layout, sim);
    if (!isEnded) {
      this.drawSpeedTape(ctx, w, h, layout, sim);
      this.drawAltitudeTape(ctx, w, h, layout, sim);
      this.drawPitchLadderAndFPV(ctx, w, h, layout, sim);
      if (sim.state === 'FLYING') this.drawTargetsAndWaypoints(ctx, w, h, layout, sim);
      if (sim.controls.settings.landingGuide) {
        this.drawLandingGuidance(ctx, w, h, layout, sim);
      }
      if (sim.controls.settings.takeoffGuide) {
        this.drawTakeoffCue(ctx, w, h, layout, sim);
      }
      if (sim.shouldRenderRearMirror?.()) {
        this.drawRearMirrorBezel(ctx, w, h, layout, sim);
      }
      this.drawWarnings(ctx, w, h, layout, sim);

      // Show responsive avionics strip in Chase/Padlock view OR on narrow portrait Cockpit (H8 fallback!).
      if (!isCockpit || layout.isPortrait) {
        this.drawChaseAvionicsConsole(ctx, w, h, layout, sim);
      }
    }

    ctx.restore();
  }

  drawHeadingTape(ctx, w, layout, sim) {
    const hdg = sim.physics.headingDeg;
    const cx = layout.touchActive && layout.isShort ? (w - 64) / 2 : w / 2;
    const topY = layout.topY;
    const span = layout.isPortrait ? Math.min(240, w - 32) : Math.min(360, w * 0.34);

    ctx.fillStyle = 'rgba(6, 16, 26, 0.56)';
    ctx.fillRect(cx - span / 2 - 6, topY - 12, span + 12, 28);

    ctx.strokeStyle = 'rgba(94, 255, 200, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - span / 2, topY + 12);
    ctx.lineTo(cx + span / 2, topY + 12);
    ctx.stroke();

    ctx.font = 'bold 11px Consolas, monospace';
    ctx.textAlign = 'center';
    const pxPerDeg = span / 90;
    const startDeg = Math.floor((hdg - 45) / 5) * 5;
    for (let d = startDeg; d <= hdg + 45; d += 5) {
      const dx = (d - hdg) * pxPerDeg;
      if (Math.abs(dx) > span / 2) continue;
      const tickX = cx + dx;
      const major = d % 15 === 0;
      ctx.beginPath();
      ctx.moveTo(tickX, topY + 12);
      ctx.lineTo(tickX, topY + (major ? 3 : 8));
      ctx.stroke();
      if (major) {
        const norm = ((d % 360) + 360) % 360;
        const lbl = norm === 0 ? 'N' : norm === 90 ? 'E' : norm === 180 ? 'S' : norm === 270 ? 'W' : String(norm).padStart(3, '0');
        ctx.fillStyle = '#d7f7ee';
        ctx.fillText(lbl, tickX, topY);
      }
    }

    const boxW = layout.isShort ? 96 : 112;
    const boxH = layout.isShort ? 24 : 30;
    ctx.fillStyle = 'rgba(5, 16, 24, 0.88)';
    ctx.strokeStyle = '#5effc8';
    ctx.lineWidth = 2;
    ctx.fillRect(cx - boxW / 2, topY + 16, boxW, boxH);
    ctx.strokeRect(cx - boxW / 2, topY + 16, boxW, boxH);

    ctx.fillStyle = '#5effc8';
    ctx.font = `bold ${layout.isShort ? 16 : 20}px Consolas, monospace`;
    ctx.fillText(`HDG ${String(Math.round(hdg) % 360).padStart(3, '0')}`, cx, topY + (layout.isShort ? 34 : 38));

    const phase = sim.mission.getCurrentPhase();
    if (phase && sim.state !== 'LANDED' && sim.state !== 'CRASHED' && this.height >= 340) {
      const p = sim.physics;
      const app = sim.controls.settings.landingGuide && sim.landing.getActiveApproachData(p, sim.mission);
      let cue = sim.practiceFinal ? 'PRACTICE / TRAP ON CV-14' : phase.label;
      if (!sim.isStagedShot && sim.currentSortie.id === 'sortie-02' && phase.type === 'AIR_INTERCEPT' && sim.elapsedSec < 100)
        cue = 'INTERCEPT '+sim.mission.kills+'/5 · BONUS '+Math.ceil(100-sim.elapsedSec)+'s';
      if (sim.currentSortie.id === 'sortie-03' && phase.type === 'STRIKE_TARGET' && !sim.mission.kills) cue = 'RADAR FIRST · DELAY SAM 20s';
      if (sim.state === 'DECK_READY' && sim.controls.settings.takeoffGuide) cue = p.throttle >= 0.85 || p.afterburner ? '02  /  LAUNCH READY' : '01  /  THROTTLE 85%+';
      else if (sim.state === 'FLYING' && sim.controls.settings.flightMode === 'EASY' && !sim.isStagedShot && ['AIR_INTERCEPT','STRIKE_TARGET'].includes(phase.type)) {
        const fire = layout.touchActive ? 'TAP MSL' : 'PRESS R';
        if (sim.mission.missileInbound) cue = layout.touchActive ? 'MISSILE · TAP FLARE + TURN' : 'MISSILE · X + TURN';
        else if (sim.mission.seekerLocked && sim.systems.ammoMissile > 0) cue = 'LOCKED · ' + fire;
        else if (sim.mission.lockProgress > 0 && sim.mission.lockProgress < 1) cue = 'TRACK TARGET · ' + Math.floor(sim.mission.lockProgress * 100) + '%';
      }
      else if (app && app.distKm < 2.5 && app.site === 'carrier') {
        const offset = Math.round(Math.abs(app.lateralOffsetM));
        cue = sim.landing.rollout ? 'HOOK DOWN  /  POWER UP'
          : app.wrongSide ? 'FLY SOUTH OF CV-14 · TURN NORTH'
          : !app.gearOk ? 'LOWER GEAR + HOOK' + (layout.touchActive ? '' : '  [G]')
          : !app.flapsOk ? 'LOWER FLAPS' + (layout.touchActive ? '' : '  [F]')
          : !app.sinkOk ? 'PULL UP · SINK TOO FAST'
          : !app.bankOk ? 'LEVEL WINGS'
          : offset > 15 ? 'MOVE ' + (app.lateralOffsetM > 0 ? 'LEFT ' : 'RIGHT ') + offset + ' M'
          : p.iasKts > 180 ? 'SLOW TO 150 KT'
          : p.iasKts < 120 ? 'ADD POWER · 150 KT'
          : app.alongDist < 75 ? 'HOLD CENTER · POWER UP'
          : app.altErrM > 6 ? 'HIGH · LOWER NOSE'
          : app.altErrM < -6 ? 'LOW · RAISE NOSE'
          : 'ON GLIDE · HOLD 140–160 KT';
      }
      if (sim.state === 'FLYING' && !sim.isStagedShot) {
        const m=sim.mission;
        if (sim.currentSortie.id==='endless') cue='WAVE '+m.wave+'  /  '+m.kills+' KILLS  ·  '+cue;
        if (sim.currentSortie.id==='sortie-09' && phase.type==='AIR_INTERCEPT') {
          const range=Math.min(...m.enemies.filter(e=>e.alive && (e.inbound || e.personality==='PATROL')).map(e=>e.mesh.root.position.distanceTo({x:0,y:100,z:700})));
          if (Number.isFinite(range)) cue='CV-14 '+(range/1000).toFixed(1)+' KM  /  '+cue;
        }
        const units = phase.type==='AIR_INTERCEPT' ? m.enemies : phase.type==='STRIKE_TARGET' ? m.strikeTargets : [];
        const count=units.length || sim.currentSortie.phases.length;
        const done=units.length ? units.filter(e=>!e.alive).length : m.phaseIndex;
        const stride=Math.min(28,160/count);
        for(let i=0;i<count;i++) {
          ctx.fillStyle=i<done?'#5fffd2':i===done?'#ffb653':'#31475c';
          ctx.fillRect(cx+(i-count/2)*stride,topY+(layout.isShort?61:70),stride-3,3);
        }
      }
      ctx.font = `bold ${layout.isShort ? 11 : 13}px Consolas, monospace`;
      const width = Math.min(w * 0.72, ctx.measureText(cue).width + 20);
      const y = topY + (layout.isShort ? 54 : 63);
      ctx.fillStyle = 'rgba(4,16,27,0.89)';
      ctx.fillRect(cx - width/2, y - 13, width, 18);
      ctx.fillStyle = cue.startsWith('ON GLIDE') ? '#62ffd8' : '#ffd08c';
      ctx.fillText(cue, cx, y, width - 12);
    }
  }

  drawSpeedTape(ctx, w, h, layout, sim) {
    const p = sim.physics;
    const x = layout.leftMargin;
    const cy = layout.tapeCy;
    const tapeW = layout.tapeW;
    const tapeH = layout.tapeH;

    ctx.fillStyle = 'rgba(6, 16, 26, 0.44)';
    ctx.fillRect(x, cy - tapeH / 2, tapeW, tapeH);

    const pxPerKts = tapeH / 220;
    const bandTop = cy - (370 - p.iasKts) * pxPerKts;
    const bandBot = cy - (310 - p.iasKts) * pxPerKts;
    const clampedTop = Math.max(cy - tapeH / 2, Math.min(cy + tapeH / 2, bandTop));
    const clampedBot = Math.max(cy - tapeH / 2, Math.min(cy + tapeH / 2, bandBot));
    if (clampedBot > clampedTop) {
      ctx.fillStyle = 'rgba(64, 255, 162, 0.75)';
      ctx.fillRect(x + tapeW - 5, clampedTop, 5, clampedBot - clampedTop);
    }

    const stallKts = p.flapsDown ? sim.spec.flapsStallKts : sim.spec.cleanStallKts;
    const stallY = cy - (stallKts - p.iasKts) * pxPerKts;
    if (stallY > cy - tapeH / 2 && stallY < cy + tapeH / 2) {
      ctx.fillStyle = '#ff4757';
      ctx.fillRect(x + tapeW - 8, stallY, 8, cy + tapeH / 2 - stallY);
    }

    ctx.strokeStyle = 'rgba(94, 255, 200, 0.8)';
    ctx.lineWidth = 1.4;
    ctx.font = `bold ${layout.isPortrait ? 10 : 12}px Consolas, monospace`;
    ctx.textAlign = 'right';
    const step = layout.isShort ? 40 : 20;
    const startKts = Math.floor((p.iasKts - 110) / step) * step;
    for (let k = startKts; k <= p.iasKts + 110; k += step) {
      if (k < 0) continue;
      const ty = cy - (k - p.iasKts) * pxPerKts;
      if (ty < cy - tapeH / 2 + 8 || ty > cy + tapeH / 2 - 8) continue;
      ctx.beginPath();
      ctx.moveTo(x + tapeW - 18, ty);
      ctx.lineTo(x + tapeW - 6, ty);
      ctx.stroke();
      ctx.fillStyle = '#d7f7ee';
      ctx.fillText(String(k), x + tapeW - 21, ty + 4);
    }

    const boxW = layout.isPortrait ? 70 : 96;
    const boxH = layout.isShort ? 40 : 48;
    ctx.fillStyle = 'rgba(5, 16, 24, 0.90)';
    ctx.strokeStyle = p.stalling ? '#ff4757' : '#5effc8';
    ctx.lineWidth = 2.2;
    ctx.fillRect(x - 4, cy - boxH / 2, boxW, boxH);
    ctx.strokeRect(x - 4, cy - boxH / 2, boxW, boxH);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#8beed0';
    ctx.font = 'bold 9px Consolas, monospace';
    ctx.fillText('SPD KTS', x + 2, cy - 8);
    ctx.fillStyle = p.stalling ? '#ff4757' : '#5effc8';
    ctx.font = `bold ${layout.isPortrait ? 20 : 25}px Consolas, monospace`;
    ctx.fillText(String(Math.round(p.iasKts)).padStart(3, '0'), x + 2, cy + (layout.isShort ? 13 : 15));

    // Only draw Mach/Throttle bar below tape when clear of touch joystick & portrait cockpit MFDs.
    if ((!layout.isShort || !layout.touchActive) && !(layout.isPortrait && sim.cameraRig.mode === 'cockpit')) {
      ctx.font = 'bold 11px Consolas, monospace';
      ctx.fillStyle = '#eaf6ff';
      ctx.fillText(`M ${p.mach.toFixed(2)}  G ${p.gLoad.toFixed(1)}`, x - 2, cy + tapeH / 2 + 16);
      const thrLabel = p.afterburner ? 'AB ON' : `THR ${Math.round(p.throttle * 100)}%`;
      ctx.fillStyle = p.afterburner ? '#ffb84d' : '#5effc8';
      ctx.fillText(thrLabel, x - 2, cy + tapeH / 2 + 32);
      ctx.strokeStyle = 'rgba(94,255,200,0.6)';
      ctx.strokeRect(x - 2, cy + tapeH / 2 + 37, tapeW, 7);
      ctx.fillRect(x, cy + tapeH / 2 + 39, (tapeW - 4) * (p.afterburner ? 1 : p.throttle), 3);
    }
  }

  drawAltitudeTape(ctx, w, h, layout, sim) {
    const p = sim.physics;
    const tapeW = layout.tapeW;
    const tapeH = layout.tapeH;
    const x = w - layout.rightMargin - tapeW;
    const cy = layout.tapeCy;

    ctx.fillStyle = 'rgba(6, 16, 26, 0.44)';
    ctx.fillRect(x, cy - tapeH / 2, tapeW, tapeH);

    const pxPerFt = tapeH / 1000;
    const ceilFt = sim.mission.radarCeilingFt;
    if (ceilFt) {
      const ceilY = cy - (ceilFt - p.altitudeFt) * pxPerFt;
      if (ceilY >= cy - tapeH / 2 && ceilY <= cy + tapeH / 2) {
        ctx.fillStyle = 'rgba(255, 71, 87, 0.85)';
        ctx.fillRect(x, ceilY - 2, tapeW, 4);
        ctx.font = 'bold 9px Consolas, monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`CEIL ${ceilFt}`, x - 4, ceilY + 3);
      }
    }

    ctx.strokeStyle = 'rgba(94, 255, 200, 0.8)';
    ctx.lineWidth = 1.4;
    ctx.font = `bold ${layout.isPortrait ? 10 : 12}px Consolas, monospace`;
    ctx.textAlign = 'left';
    const step = layout.isShort ? 200 : 100;
    const startFt = Math.floor((p.altitudeFt - 500) / step) * step;
    for (let ft = startFt; ft <= p.altitudeFt + 500; ft += step) {
      if (ft < 0) continue;
      const ty = cy - (ft - p.altitudeFt) * pxPerFt;
      if (ty < cy - tapeH / 2 + 8 || ty > cy + tapeH / 2 - 8) continue;
      ctx.beginPath();
      ctx.moveTo(x + 5, ty);
      ctx.lineTo(x + 17, ty);
      ctx.stroke();
      ctx.fillStyle = ceilFt && ft >= ceilFt ? '#ff7c88' : '#d7f7ee';
      ctx.fillText(String(ft), x + 20, ty + 4);
    }

    const aboveCeil = ceilFt && p.altitudeFt > ceilFt;
    const boxW = layout.isPortrait ? 74 : 98;
    const boxH = layout.isShort ? 40 : 48;
    const boxX = x + tapeW - boxW + 4;
    ctx.fillStyle = 'rgba(5, 16, 24, 0.90)';
    ctx.strokeStyle = aboveCeil ? '#ff4757' : '#5effc8';
    ctx.lineWidth = 2.2;
    ctx.fillRect(boxX, cy - boxH / 2, boxW, boxH);
    ctx.strokeRect(boxX, cy - boxH / 2, boxW, boxH);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#8beed0';
    ctx.font = 'bold 9px Consolas, monospace';
    ctx.fillText('ALT FT', boxX + 6, cy - 8);
    ctx.fillStyle = aboveCeil ? '#ff4757' : '#5effc8';
    ctx.font = `bold ${layout.isPortrait ? 19 : 25}px Consolas, monospace`;
    ctx.fillText(String(Math.round(p.altitudeFt)).padStart(4, '0'), boxX + 6, cy + (layout.isShort ? 13 : 15));

    if ((!layout.isShort || !layout.touchActive) && !(layout.isPortrait && sim.cameraRig.mode === 'cockpit')) {
      ctx.font = 'bold 11px Consolas, monospace';
      ctx.fillStyle = '#eaf6ff';
      ctx.fillText(`RALT ${Math.round(p.radarAltFt)} FT`, boxX + 2, cy + tapeH / 2 + 16);
      const vsiSign = p.vsiFpm >= 0 ? '+' : '';
      ctx.fillStyle = p.sinkRateMs >= 6.8 ? '#ff4757' : '#9eead6';
      ctx.fillText(`VSI ${vsiSign}${Math.round(p.vsiFpm)}`, boxX + 2, cy + tapeH / 2 + 32);
      if (sim.mission.radarAlert > 1) {
        ctx.fillStyle = '#ff4757';
        ctx.fillText(`RDR ${Math.round(sim.mission.radarAlert)}%`, boxX + 2, cy + tapeH / 2 + 48);
      }
    }
  }

  drawPitchLadderAndFPV(ctx, w, h, layout, sim) {
    const p = sim.physics;
    const fwd = p.getForwardVector(new THREE.Vector3());

    // Exact 3D-projected gun boresight matching actual forward bullet trajectory at ANY aspect/FOV!
    const boreWorld = p.position.clone().addScaledVector(fwd, 2000);
    const boreScr = this.projectToScreen(boreWorld, sim.camera);
    const cx = boreScr.inFront ? THREE.MathUtils.clamp(boreScr.x, 60, w - 60) : w / 2;
    const cy = boreScr.inFront ? THREE.MathUtils.clamp(boreScr.y, 60, h - 60) : h * 0.46;

    // FOV-calibrated pixels-per-degree so pitch ladder stays geometrically true to horizon & terrain!
    const vFovRad = THREE.MathUtils.degToRad(sim.camera.fov || 68);
    const pxPerDeg = ((h * 0.5) / Math.tan(vFovRad * 0.5)) * (Math.PI / 180);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(THREE.MathUtils.degToRad(p.rollDeg));

    ctx.strokeStyle = 'rgba(94, 255, 200, 0.42)';
    ctx.lineWidth = 1.4;
    const maxSpan = layout.isShort ? 85 : 135;
    for (let deg = -30; deg <= 30; deg += 10) {
      const y = (p.pitchDeg - deg) * pxPerDeg;
      if (Math.abs(y) > maxSpan) continue;
      const half = deg === 0 ? (layout.isPortrait ? 50 : 78) : (layout.isPortrait ? 24 : 34);
      ctx.beginPath();
      if (deg < 0) ctx.setLineDash([6, 4]);
      else ctx.setLineDash([]);
      ctx.moveTo(-half, y);
      ctx.lineTo(-14, y);
      ctx.moveTo(14, y);
      ctx.lineTo(half, y);
      ctx.stroke();
      if (deg !== 0) {
        ctx.setLineDash([]);
        ctx.font = 'bold 10px Consolas, monospace';
        ctx.fillStyle = 'rgba(94,255,200,0.75)';
        ctx.textAlign = 'left';
        ctx.fillText(String(deg), half + 4, y + 3);
      }
    }
    ctx.setLineDash([]);
    ctx.restore();

    // Exact projected gun boresight cross (hidden during CORRIDOR_RINGS to reduce clutter!).
    const activePhaseType = sim.mission.getCurrentPhase()?.type;
    if (activePhaseType !== 'CORRIDOR_RINGS' && activePhaseType !== 'RUNWAY_RECOVERY') {
      ctx.strokeStyle = '#5effc8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 22, cy); ctx.lineTo(cx - 7, cy);
      ctx.moveTo(cx + 7, cy); ctx.lineTo(cx + 22, cy);
      ctx.moveTo(cx, cy - 6); ctx.lineTo(cx, cy - 2);
      ctx.stroke();
    }

    // Flight path vector (actual velocity direction).
    const fpvWorld = p.position.clone().addScaledVector(p.velocity.clone().normalize(), 400);
    const fpv = this.projectToScreen(fpvWorld, sim.camera);
    if (fpv.inFront) {
      const fx = THREE.MathUtils.clamp(fpv.x, 70, w - 70);
      const fy = THREE.MathUtils.clamp(fpv.y, 70, h - 70);
      ctx.strokeStyle = 'rgba(255, 224, 102, 0.9)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(fx, fy, 7, 0, Math.PI * 2);
      ctx.moveTo(fx - 14, fy); ctx.lineTo(fx - 7, fy);
      ctx.moveTo(fx + 7, fy); ctx.lineTo(fx + 14, fy);
      ctx.moveTo(fx, fy - 7); ctx.lineTo(fx, fy - 12);
      ctx.stroke();
    }
  }

  drawEdgeArrow(ctx, w, h, scr, color, label) {
    const dirX = scr.inFront ? scr.x - w / 2 : w / 2 - scr.x;
    const dirY = scr.inFront ? scr.y - h / 2 : h / 2 - scr.y;
    const ang = Math.atan2(dirY, dirX);
    const rx = w / 2 + Math.cos(ang) * Math.min(w * 0.36, 260);
    const ry = h / 2 + Math.sin(ang) * Math.min(h * 0.32, 185);
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-7, -6);
    ctx.lineTo(-7, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (label) {
      ctx.font = 'bold 9px Consolas, monospace';
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.fillText(label, rx, ry - 11);
    }
  }

  drawTargetsAndWaypoints(ctx, w, h, layout, sim) {
    const phase = sim.mission.getCurrentPhase();
    const wp = phase && phase.type !== 'AIR_INTERCEPT' && phase.type !== 'STRIKE_TARGET' && phase.type !== 'ESCORT_ASSET' && phase.type !== 'RECON_HOLD'
      ? sim.mission.getActiveWaypoint(sim.physics.position)
      : null;
    if (wp) {
      const wpPos = new THREE.Vector3(wp.x, wp.y, wp.z);
      const scr = this.projectToScreen(wpPos, sim.camera);
      const distKmVal = wpPos.distanceTo(sim.physics.position) / 1000;
      const distKm = distKmVal.toFixed(1);
      const isCloseFinal = phase?.type === 'RUNWAY_RECOVERY' && distKmVal < 1.2;
      const isVisibleRing = phase?.type === 'CORRIDOR_RINGS' && scr.inFront && scr.x > 60 && scr.x < w - 60 && scr.y > 50 && scr.y < h - 50;
      if (isCloseFinal) {
        // Keep CV-14 deck & runway sightline clean on short final; ICLS/Approach card guides alignment.
      } else if (isVisibleRing) {
        // Ring geometry is clearly visible in 3D — show only a compact outer-rim distance tag!
        ctx.font = 'bold 10px Consolas, monospace';
        ctx.fillStyle = wp.color;
        ctx.textAlign = 'center';
        ctx.fillText(`${wp.label} · ${distKm}KM`, scr.x, Math.max(46, scr.y - 52));
      } else if (scr.inFront && scr.x > 20 && scr.x < w - 20 && scr.y > 40 && scr.y < h - 40) {
        const px = scr.x;
        const py = scr.y;
        ctx.strokeStyle = wp.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, py - 12); ctx.lineTo(px + 12, py);
        ctx.lineTo(px, py + 12); ctx.lineTo(px - 12, py);
        ctx.closePath();
        ctx.stroke();
        ctx.font = 'bold 11px Consolas, monospace';
        ctx.fillStyle = wp.color;
        ctx.textAlign = 'center';
        ctx.fillText(`${wp.label} ${distKm}KM`, px, py - 16);
      } else {
        this.drawEdgeArrow(ctx, w, h, scr, wp.color, `${wp.label} ${distKm}KM`);
      }
    }

    for (const enemy of sim.mission.enemies) {
      if (!enemy.alive) continue;
      const ePos = enemy.mesh.root.position;
      const distM = ePos.distanceTo(sim.physics.position);
      const scr = this.projectToScreen(ePos, sim.camera);
      const isSelected = sim.mission.selectedTarget === enemy;

      if (scr.inFront && scr.x > 0 && scr.x < w && scr.y > 0 && scr.y < h) {
        const box = isSelected ? 22 : 16;
        const locked = isSelected && sim.mission.seekerLocked;
        ctx.strokeStyle = locked ? '#ff4757' : isSelected ? '#ffb84d' : 'rgba(255,71,87,0.85)';
        ctx.lineWidth = isSelected ? 2.4 : 1.6;
        ctx.strokeRect(scr.x - box, scr.y - box, box * 2, box * 2);

        ctx.font = 'bold 11px Consolas, monospace';
        ctx.fillStyle = '#ff6b78';
        ctx.textAlign = 'center';
        ctx.fillText(`${enemy.callsign} ${(distM / 1000).toFixed(1)}KM`, scr.x, scr.y - box - 6);

        if (isSelected && sim.mission.lockProgress > 0.2) {
          ctx.fillStyle = locked ? '#ff4757' : '#ffb84d';
          ctx.fillText(locked ? 'LOCK / SHOOT' : 'ACQUIRING', scr.x, scr.y + box + 14);
        }

        // Exact quadratic gun lead pipper (hidden whenever target is beyond real projectile lifetime!).
        if (isSelected) {
          const leadPt = sim.mission.computeGunLeadPoint(
            sim.physics.position,
            sim.physics.velocity,
            ePos,
            enemy.velocity,
            this._leadTmp,
          );
          if (leadPt) {
            const leadScr = this.projectToScreen(leadPt, sim.camera);
            if (leadScr.inFront) {
              ctx.strokeStyle = '#ffea80';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(leadScr.x, leadScr.y, 13, 0, Math.PI * 2);
              ctx.moveTo(leadScr.x - 18, leadScr.y); ctx.lineTo(leadScr.x - 8, leadScr.y);
              ctx.moveTo(leadScr.x + 8, leadScr.y); ctx.lineTo(leadScr.x + 18, leadScr.y);
              ctx.stroke();
              ctx.fillStyle = '#ffea80';
              ctx.fillText('LEAD', leadScr.x, leadScr.y - 17);
            }
          }
        }
      } else {
        this.drawEdgeArrow(ctx, w, h, scr, '#ff4757', null);
      }
    }

    for (const tgt of sim.mission.strikeTargets) {
      if (!tgt.alive) continue;
      const tPos = tgt.mesh.position;
      const distM = tPos.distanceTo(sim.physics.position);
      const scr = this.projectToScreen(new THREE.Vector3(tPos.x, tPos.y + 14, tPos.z), sim.camera);
      const isSelected = sim.mission.selectedTarget === tgt;

      if (scr.inFront && scr.x > 0 && scr.x < w && scr.y > 0 && scr.y < h) {
        const box = isSelected ? 22 : 16;
        const locked = isSelected && sim.mission.seekerLocked;
        ctx.strokeStyle = locked ? '#ff4757' : '#ffb84d';
        ctx.lineWidth = isSelected ? 2.4 : 1.7;
        ctx.strokeRect(scr.x - box, scr.y - box, box * 2, box * 2);

        // Ground target HP bar.
        const hpRatio = THREE.MathUtils.clamp((tgt.hp ?? 0) / Math.max(1, tgt.maxHp ?? 100), 0, 1);
        ctx.fillStyle = 'rgba(10,16,24,0.75)';
        ctx.fillRect(scr.x - box, scr.y + box + 3, box * 2, 4);
        ctx.fillStyle = hpRatio > 0.45 ? '#ffb84d' : '#ff4757';
        ctx.fillRect(scr.x - box, scr.y + box + 3, box * 2 * hpRatio, 4);

        ctx.font = 'bold 10px Consolas, monospace';
        ctx.fillStyle = '#ffd166';
        ctx.textAlign = 'center';
        ctx.fillText(`${tgt.callsign} ${(distM / 1000).toFixed(1)}KM`, scr.x, scr.y - box - 6);

        if (isSelected && sim.mission.lockProgress > 0.2) {
          ctx.fillStyle = locked ? '#ff4757' : '#ffb84d';
          ctx.fillText(locked ? 'LOCK / SHOOT' : 'ACQUIRING', scr.x, scr.y + box + 18);
        }
      } else {
        this.drawEdgeArrow(ctx, w, h, scr, '#ffb84d', isSelected ? tgt.callsign : null);
      }
    }

    for (const a of (sim.mission.escortAssets ?? [])) {
      if (!a.alive || !a.mesh) continue;
      const aPos = a.mesh.position;
      const distM = aPos.distanceTo(sim.physics.position);
      const scr = this.projectToScreen(new THREE.Vector3(aPos.x, aPos.y + 8, aPos.z), sim.camera);
      if (scr.inFront && scr.x > 0 && scr.x < w && scr.y > 0 && scr.y < h) {
        const box = 20;
        ctx.strokeStyle = '#2dff8a';
        ctx.lineWidth = 2.0;
        ctx.strokeRect(scr.x - box, scr.y - box, box * 2, box * 2);
        const hpRatio = THREE.MathUtils.clamp((a.hp ?? 0) / Math.max(1, a.maxHp ?? 180), 0, 1);
        ctx.fillStyle = 'rgba(10,16,24,0.75)';
        ctx.fillRect(scr.x - box, scr.y + box + 3, box * 2, 4);
        ctx.fillStyle = hpRatio > 0.45 ? '#2dff8a' : '#ff4757';
        ctx.fillRect(scr.x - box, scr.y + box + 3, box * 2 * hpRatio, 4);
        ctx.font = 'bold 10px Consolas, monospace';
        ctx.fillStyle = '#2dff8a';
        ctx.textAlign = 'center';
        ctx.fillText(`${a.callsign} ${(distM / 1000).toFixed(1)}KM`, scr.x, scr.y - box - 6);
      } else {
        this.drawEdgeArrow(ctx, w, h, scr, '#2dff8a', `${a.callsign} ${(distM / 1000).toFixed(1)}KM`);
      }
    }

    for (const z of (sim.mission.reconZones ?? [])) {
      if (z.done) continue;
      const zPos = new THREE.Vector3(z.x, z.y + 12, z.z);
      const distM = zPos.distanceTo(sim.physics.position);
      const scr = this.projectToScreen(zPos, sim.camera);
      const pct = THREE.MathUtils.clamp(z.progress / Math.max(0.1, z.holdSec), 0, 1);
      if (scr.inFront && scr.x > 0 && scr.x < w && scr.y > 0 && scr.y < h) {
        ctx.font = 'bold 10px Consolas, monospace';
        ctx.fillStyle = pct > 0 ? '#2dff8a' : '#5effc8';
        ctx.textAlign = 'center';
        ctx.fillText(`${z.id} ${Math.round(pct * 100)}% · ${(distM / 1000).toFixed(1)}KM`, scr.x, scr.y - 12);
        const bw = 46;
        ctx.fillStyle = 'rgba(6,16,24,0.78)';
        ctx.fillRect(scr.x - bw / 2, scr.y - 6, bw, 5);
        ctx.fillStyle = pct > 0 ? '#2dff8a' : '#5effc8';
        ctx.fillRect(scr.x - bw / 2, scr.y - 6, bw * pct, 5);
      } else if (sim.mission.reconZones.find((r) => !r.done) === z) {
        this.drawEdgeArrow(ctx, w, h, scr, '#5effc8', `${z.id} ${(distM / 1000).toFixed(1)}KM`);
      }
    }
  }

  drawRearMirrorBezel(ctx, w, h, layout, sim) {
    const rect = getRearMirrorRect(w, h, layout.touchActive);
    const p = sim.physics;
    const fwd = p.getForwardVector(new THREE.Vector3());
    let banditBehind = false;
    for (const enemy of sim.mission.enemies) {
      if (!enemy.alive) continue;
      const toE = enemy.mesh.root.position.clone().sub(p.position);
      const dist = toE.length();
      if (dist > 10 && dist < 3500) {
        const dotRear = toE.multiplyScalar(1 / dist).dot(fwd) * -1;
        if (dotRear > 0.35) {
          banditBehind = true;
          break;
        }
      }
    }

    ctx.save();
    ctx.strokeStyle = banditBehind ? '#ff4757' : 'rgba(94, 255, 200, 0.78)';
    ctx.lineWidth = banditBehind ? 2.4 : 1.6;
    ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

    // Subtle optical top/bottom vignette bars & center bearing tick.
    ctx.fillStyle = 'rgba(5, 14, 22, 0.68)';
    ctx.fillRect(rect.x, rect.y, rect.w, 13);
    ctx.font = 'bold 9px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = banditBehind ? '#ff6b78' : '#5effc8';
    ctx.fillText(banditBehind ? "BANDIT 6H" : "DAS 6-O'CLOCK", rect.x + 5, rect.y + 10);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9eead6';
    ctx.fillText('REAR', rect.x + rect.w - 5, rect.y + 10);

    // Center tick line.
    const mx = rect.x + rect.w * 0.5;
    ctx.strokeStyle = banditBehind ? 'rgba(255,71,87,0.75)' : 'rgba(94,255,200,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mx, rect.y + 15);
    ctx.lineTo(mx, rect.y + 21);
    ctx.moveTo(mx, rect.y + rect.h - 6);
    ctx.lineTo(mx, rect.y + rect.h);
    ctx.stroke();
    ctx.restore();
  }

  drawTakeoffCue(ctx, w, h, layout, sim) {
    const rolling = sim.state === 'CATAPULT_ROLL';
    const graceClimb = sim.state === 'FLYING' && sim.landing.launchGraceTimer > 2.5;
    if (!rolling && !graceClimb) return;

    const p = sim.physics;
    const rotated = Boolean(sim.landing.rotationAchieved) && (p.position.y >= 56 || (p.pitchDeg >= 8.5 && p.vsiFpm > 600));
    const text = rotated ? (layout.touchActive ? 'CLIMB OK · TAP GEAR' : 'CLIMB OK — LEVEL & GEAR UP (G)') : (layout.touchActive ? 'PULL STICK DOWN · +10°' : 'PITCH +10° ROTATE (HOLD S)');
    const color = rotated ? '#5effc8' : '#ffb84d';
    const y = layout.isPortrait ? Math.round(h * 0.56) : layout.isShort ? Math.round(h * 0.62) : Math.round(h * 0.66);

    ctx.save();
    ctx.font = `bold ${layout.isPortrait ? 11 : 13}px Consolas, monospace`;
    ctx.textAlign = 'center';
    const tw = ctx.measureText(text).width + 20;
    ctx.fillStyle = 'rgba(7, 16, 24, 0.82)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.fillRect(w / 2 - tw / 2, y - 13, tw, 22);
    ctx.strokeRect(w / 2 - tw / 2, y - 13, tw, 22);
    ctx.fillStyle = color;
    ctx.fillText(text, w / 2, y + 2);
    ctx.restore();
  }

  drawLandingGuidance(ctx, w, h, layout, sim) {
    const app = sim.landing.getActiveApproachData?.(sim.physics, sim.mission);
    if (!app) return;

    const p = sim.physics;
    const hdgStr = String(app.targetHeadingDeg).padStart(3, '0');

    // 1. 3D Runway centerline & deck-elevation horizon marker.
    const tdScr = this.projectToScreen(new THREE.Vector3(app.x, app.surfaceY, app.touchdownZ), sim.camera);
    const farScr = this.projectToScreen(new THREE.Vector3(app.x, app.surfaceY, app.touchdownZ + app.dirZ * 260), sim.camera);
    if (tdScr.inFront && farScr.inFront && tdScr.x > -100 && tdScr.x < w + 100) {
      ctx.save();
      ctx.strokeStyle = app.wrongSide ? 'rgba(255, 184, 77, 0.75)' : 'rgba(94, 255, 200, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(tdScr.x, tdScr.y);
      ctx.lineTo(farScr.x, farScr.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Horizontal deck-level bar across touchdown point.
      const barHalf = layout.isPortrait ? 34 : 52;
      ctx.strokeStyle = app.wrongSide ? '#ffb84d' : '#5effc8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(tdScr.x - barHalf, tdScr.y);
      ctx.lineTo(tdScr.x + barHalf, tdScr.y);
      ctx.stroke();
      ctx.font = 'bold 9px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = app.wrongSide ? '#ffb84d' : '#5effc8';
      ctx.fillText(`DECK ${app.deckAltFt} FT · HDG ${hdgStr}°`, tdScr.x, tdScr.y + 13);
      ctx.restore();
    }

    // 2. Wrong-side South IP waypoint or F/A-18-style ICLS Localizer + Glideslope needles.
    if (app.wrongSide) {
      const ipPos = new THREE.Vector3(app.ipWorld.x, app.ipWorld.y, app.ipWorld.z);
      const ipScr = this.projectToScreen(ipPos, sim.camera);
      if (ipScr.inFront && ipScr.x > 24 && ipScr.x < w - 24 && ipScr.y > 44 && ipScr.y < h - 44) {
        ctx.save();
        ctx.strokeStyle = '#ffb84d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ipScr.x, ipScr.y - 11);
        ctx.lineTo(ipScr.x + 11, ipScr.y);
        ctx.lineTo(ipScr.x, ipScr.y + 11);
        ctx.lineTo(ipScr.x - 11, ipScr.y);
        ctx.closePath();
        ctx.stroke();
        ctx.font = 'bold 10px Consolas, monospace';
        ctx.fillStyle = '#ffb84d';
        ctx.textAlign = 'center';
        ctx.fillText('SOUTH IP — TURN HDG 000°', ipScr.x, ipScr.y - 16);
        ctx.restore();
      } else {
        this.drawEdgeArrow(ctx, w, h, ipScr, '#ffb84d', 'SOUTH IP 000°');
      }
    } else if (app.distKm < 4.8 && app.distKm > 0.25) {
      const fwd = p.getForwardVector(new THREE.Vector3());
      const boreScr = this.projectToScreen(p.position.clone().addScaledVector(fwd, 2000), sim.camera);
      const cx = boreScr.inFront ? THREE.MathUtils.clamp(boreScr.x, 70, w - 70) : w / 2;
      const cy = boreScr.inFront ? THREE.MathUtils.clamp(boreScr.y, 70, h - 70) : h * 0.46;
      const locX = cx + app.locNorm * 66;
      const gsY = cy - app.gsNorm * 50;
      const locCol = Math.abs(app.locNorm) < 0.25 ? '#5effc8' : '#ffb84d';
      const gsCol = Math.abs(app.gsNorm) < 0.25 ? '#5effc8' : '#ffb84d';

      ctx.save();
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      // Localizer vertical needle.
      ctx.strokeStyle = locCol;
      ctx.beginPath();
      ctx.moveTo(locX, cy - 38);
      ctx.lineTo(locX, cy + 38);
      ctx.stroke();
      // Glideslope horizontal needle.
      ctx.strokeStyle = gsCol;
      ctx.beginPath();
      ctx.moveTo(cx - 48, gsY);
      ctx.lineTo(cx + 48, gsY);
      ctx.stroke();
      ctx.setLineDash([]);

      if (!layout.isShort && app.distKm > 0.55) {
        const locTxt = Math.abs(app.locNorm) < 0.25 ? 'ON LINE' : (app.locNorm < 0 ? 'FLY LEFT' : 'FLY RIGHT');
        const gsTxt = Math.abs(app.gsNorm) < 0.25 ? 'ON GLIDE' : (app.gsNorm < 0 ? 'HIGH' : 'LOW');
        ctx.font = 'bold 9px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = Math.abs(app.locNorm) < 0.25 && Math.abs(app.gsNorm) < 0.25 ? '#5effc8' : '#ffb84d';
        ctx.fillText(`${locTxt} / ${gsTxt}`, cx, cy + 50);
      }
      ctx.restore();
    }

    // 3. Compact live landing requirements card (desktop top-left / portrait & landscape compact strip).
    const alignStr = app.wrongSide
      ? 'FROM SOUTH'
      : Math.abs(app.lateralOffsetM) > 17.5
        ? (app.lateralOffsetM > 0 ? 'L ' : 'R ') + Math.round(Math.abs(app.lateralOffsetM)) + 'M'
      : Math.abs(app.headingErrDeg) <= 10
        ? 'ON LINE'
        : `${app.headingErrDeg >= 0 ? 'R' : 'L'} ${Math.abs(Math.round(app.headingErrDeg))}°`;
    const cfgOk = app.gearOk && app.flapsOk;
    const sinkBankOk = app.sinkOk && app.bankOk;

    const xwRaw = sim.physics.crosswindX || 0;
    const xwAbs = Math.abs(xwRaw);
    const xwKts = Math.round(xwAbs * 1.943844);
    // Flip L/R relative to aircraft nose when approaching southbound (dirZ === 1).
    const xwRel = app.dirZ === 1 ? -xwRaw : xwRaw;
    const xwDir = xwRel > 0 ? 'R' : 'L';
    const xwTagDesk = xwAbs >= 2.0 ? ` · XW ${xwDir}${xwKts}KT` : '';
    const xwTagMob = xwAbs >= 2.0 ? ` XW${xwDir}${xwKts}` : '';

    if (w >= 900 && h >= 500) {
      const px = 16;
      const py = 44;
      const pw = 250;
      const ph = 104;
      ctx.save();
      ctx.fillStyle = 'rgba(6, 15, 24, 0.84)';
      ctx.strokeStyle = app.wrongSide ? 'rgba(255,184,77,0.72)' : 'rgba(94,255,200,0.58)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeRect(px, py, pw, ph);

      ctx.textAlign = 'left';
      ctx.font = 'bold 10px Consolas, monospace';
      ctx.fillStyle = '#ffb84d';
      ctx.fillText(`${app.label} · HDG ${hdgStr}° (${app.distKm.toFixed(1)}KM)`, px + 8, py + 15);
      ctx.fillStyle = '#9eead6';
      ctx.font = 'bold 9px Consolas, monospace';
      ctx.fillText(`DECK ${app.deckAltFt} FT · AGL ${app.relAltFt >= 0 ? '+' : ''}${app.relAltFt} FT${xwTagDesk}`, px + 8, py + 29);

      const rows = [
        { ok: app.alignOk, lbl: 'ALIGN', val: `${alignStr} (±28°)` },
        { ok: cfgOk, lbl: 'CONFIG', val: `${app.gearOk ? 'GEAR DN' : 'GEAR UP'} · ${app.flapsOk ? 'FLAP DN' : 'FLAP UP'}` },
        { ok: app.speedOk, lbl: 'SPEED', val: `${Math.round(p.iasKts)} KTS (<=200)` },
        { ok: sinkBankOk, lbl: 'SINK/BNK', val: `${p.sinkRateMs.toFixed(1)}m/s · ${Math.abs(p.rollDeg).toFixed(1)}°` },
      ];
      rows.forEach((r, i) => {
        const ry = py + 47 + i * 16;
        ctx.fillStyle = r.ok ? '#2dff8a' : '#ff5263';
        ctx.beginPath();
        ctx.arc(px + 13, ry - 3, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#9cb8ce';
        ctx.fillText(r.lbl, px + 22, ry);
        ctx.textAlign = 'right';
        ctx.fillStyle = r.ok ? '#d7f7ee' : '#ffb84d';
        ctx.fillText(r.val, px + pw - 8, ry);
        ctx.textAlign = 'left';
      });
      ctx.restore();
      return;
    }

    // Compact 2-row mobile strip (portrait sits cleanly in open sky below DAS mirror & clear of MFDs).
    let px;
    let py;
    let pw;
    const ph = layout.isPortrait ? 38 : 40;
    if (layout.isPortrait) {
      pw = Math.min(224, w - 166);
      px = Math.round((w - pw) / 2);
      py = sim.shouldRenderRearMirror?.() ? 224 : 174;
    } else {
      const leftBound = 126;
      const rightBound = w - 230;
      const availW = Math.max(196, rightBound - leftBound);
      pw = Math.min(320, availW);
      px = leftBound + (availW - pw) / 2;
      py = h - 94;
    }

    ctx.save();
    ctx.fillStyle = 'rgba(6, 15, 24, 0.84)';
    ctx.strokeStyle = app.wrongSide ? 'rgba(255,184,77,0.72)' : 'rgba(94,255,200,0.55)';
    ctx.lineWidth = 1.4;
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeRect(px, py, pw, ph);

    ctx.font = `bold ${layout.isPortrait ? 8.5 : 9}px Consolas, monospace`;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffb84d';
    ctx.fillText(layout.isPortrait ? `${app.label.replace(' BOREALIS', '')} ${hdgStr}° · ${app.deckAltFt}FT${xwTagMob}` : `${app.label} ${hdgStr}° · DECK ${app.deckAltFt}FT${xwTagMob}`, px + 6, py + 13);
    ctx.textAlign = 'right';
    ctx.fillStyle = app.alignOk ? '#2dff8a' : '#ffb84d';
    ctx.fillText(`${alignStr} ${app.distKm.toFixed(1)}K`, px + pw - 6, py + 13);

    ctx.textAlign = 'left';
    ctx.fillStyle = app.gearOk ? '#2dff8a' : '#ff5263';
    ctx.fillText(app.gearOk ? 'G:DN' : 'G:UP', px + 6, py + 29);
    ctx.fillStyle = app.flapsOk ? '#2dff8a' : '#ff5263';
    ctx.fillText(app.flapsOk ? 'F:DN' : 'F:UP', px + (layout.isPortrait ? 38 : 44), py + 29);
    ctx.fillStyle = app.speedOk ? '#5effc8' : '#ffb84d';
    ctx.fillText(`${Math.round(p.iasKts)}KT`, px + (layout.isPortrait ? 72 : 84), py + 29);
    ctx.textAlign = 'right';
    ctx.fillStyle = sinkBankOk ? '#5effc8' : '#ff5263';
    ctx.fillText(layout.isPortrait ? `VS${p.sinkRateMs.toFixed(1)} B${Math.abs(Math.round(p.rollDeg))}°` : `VS ${p.sinkRateMs.toFixed(1)} · BNK ${Math.abs(Math.round(p.rollDeg))}°`, px + pw - 6, py + 29);
    ctx.restore();
  }

  drawWarnings(ctx, w, h, layout, sim) {
    const warnings = [];
    const pos = sim.physics.position;
    const nearEdge =
      pos.x < WORLD_BOUNDS.minX + 450 ||
      pos.x > WORLD_BOUNDS.maxX - 450 ||
      pos.z < WORLD_BOUNDS.minZ + 450 ||
      pos.z > WORLD_BOUNDS.maxZ - 450;

    if (sim.warnings.missileInbound) warnings.push({ text: 'MISSILE INBOUND — FLARE (X)', color: '#ff3b4d' });
    if (sim.warnings.stall) warnings.push({ text: 'STALL — NOSE DOWN / THROTTLE UP', color: '#ff4757' });
    if (sim.warnings.redCeiling) warnings.push({ text: `RED CEILING ${sim.mission.radarCeilingFt ?? 900} FT EXCEEDED — DESCEND`, color: '#ff4757' });
    if (sim.systems.subsystems?.engine < 40) warnings.push({ text: 'ENGINE DMG — AB INOP', color: '#ff4757' });
    if (sim.systems.fuelLeakRate > 0.05) warnings.push({ text: 'FUEL LEAK — DIVERT / RTB', color: '#ff4757' });
    if (nearEdge) warnings.push({ text: 'BOUNDARY — RETURN TO COMBAT AREA', color: '#ffb84d' });
    if (sim.systems.overG) warnings.push({ text: `OVER-G (${sim.physics.gLoad.toFixed(1)}G)`, color: '#ffb84d' });
    if (sim.warnings.lowAlt) warnings.push({ text: 'LOW ALT — PULL UP', color: '#ffb84d' });
    if (sim.systems.bingoFuel) warnings.push({ text: 'BINGO FUEL', color: '#ffb84d' });

    if (warnings.length === 0) return;

    const top = layout.isPortrait
      ? (sim.shouldRenderRearMirror?.() ? 228 : 178)
      : layout.isShort
        ? layout.topY + 72
        : layout.topY + 92;
    ctx.textAlign = 'center';
    ctx.font = `bold ${layout.isPortrait ? 12 : 15}px Consolas, monospace`;
    warnings.slice(0, 2).forEach((item, idx) => {
      const y = top + idx * 26;
      const tw = ctx.measureText(item.text).width + 18;
      ctx.fillStyle = 'rgba(20, 6, 10, 0.80)';
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2;
      ctx.fillRect(w / 2 - tw / 2, y - 15, tw, 22);
      ctx.strokeRect(w / 2 - tw / 2, y - 15, tw, 22);
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, w / 2, y + 1);
    });
  }

  drawChaseAvionicsConsole(ctx, w, h, layout, sim) {
    const p = sim.physics;
    const s = sim.systems;

    // Compact responsive console for narrow portrait OR touch devices (zero collisions!).
    if (layout.isPortrait || (layout.touchActive && w < 900)) {
      const panelH = 44;
      let panelW;
      let px;
      let py;
      if (layout.isPortrait) {
        panelW = Math.min(368, w - 20);
        px = (w - panelW) / 2;
        py = Math.round(layout.topY + 74);
      } else if (layout.touchActive && layout.isShort) {
        const leftBound = 126;
        const rightBound = w - 230;
        const availW = Math.max(196, rightBound - leftBound);
        panelW = Math.min(320, availW);
        px = leftBound + (availW - panelW) / 2;
        py = h - panelH - 6;
      } else {
        panelW = Math.min(340, w - (layout.touchActive ? 74 : 20));
        px = layout.touchActive ? (w - 64 - panelW) / 2 : (w - panelW) / 2;
        py = h - panelH - 6;
      }

      ctx.fillStyle = 'rgba(6, 14, 22, 0.82)';
      ctx.strokeStyle = 'rgba(94, 255, 200, 0.50)';
      ctx.lineWidth = 1.4;
      ctx.fillRect(px, py, panelW, panelH);
      ctx.strokeRect(px, py, panelW, panelH);

      const midX = px + Math.round(panelW * 0.34);
      const fd = s.getFuelDecision?.(p, sim.mission.getCurrentPhase()?.requiredSite ?? null);
      ctx.textAlign = 'left';
      ctx.font = 'bold 10px Consolas, monospace';
      ctx.fillStyle = s.bingoFuel || fd?.level === 'crit' ? '#ff4757' : fd?.level === 'warn' ? '#ffb84d' : '#5effc8';
      ctx.fillText(fd ? `FUEL ${Math.round(s.fuelPct)}% ${fd.siteLabel}` : `FUEL ${Math.round(s.fuelPct)}%`, px + 8, py + 16);
      ctx.fillStyle = s.hullPct < 45 ? '#ff4757' : '#4db8ff';
      ctx.fillText(fd ? `${fd.statusText}` : `HULL ${Math.round(s.hullPct)}%`, px + 8, py + 33);

      ctx.fillStyle = p.gearDown ? '#2dff8a' : '#587085';
      ctx.fillText(p.gearDown ? 'GEAR 3G' : 'GEAR UP', midX, py + 16);
      ctx.fillStyle = p.flapsDown ? '#ffb84d' : '#587085';
      ctx.fillText(p.flapsDown ? 'FLAP DN' : 'FLAP UP', midX, py + 33);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#eaf6ff';
      ctx.fillText(`G${String(s.ammoGun).padStart(3, '0')} M${s.ammoMissile} F${s.ammoFlare}`, px + panelW - 8, py + 16);
      const subs = s.subsystems ?? { engine: 100, control: 100, fuelSys: 100, radar: 100 };
      const worstVal = Math.min(subs.engine, subs.control, subs.fuelSys, subs.radar);
      if (worstVal < 70) {
        ctx.fillStyle = worstVal < 40 ? '#ff4757' : '#ffb84d';
        ctx.fillText(`SYS WARN ${Math.round(worstVal)}%`, px + panelW - 8, py + 33);
      } else {
        ctx.fillStyle = sim.physicsMode === 'PRO' ? '#ffb84d' : '#5effc8';
        ctx.fillText(`${sim.physicsMode} · GT${sim.mission.ringsCleared} K${sim.mission.kills}`, px + panelW - 8, py + 33);
      }
      return;
    }

    // Full desktop wide lit avionics console (panelW = 608, comfortably clear with 4 subsystem dots).
    const panelW = Math.min(608, w - 32);
    const panelH = 66;
    const px = (w - panelW) / 2;
    const py = h - panelH - 10;

    ctx.fillStyle = 'rgba(6, 14, 22, 0.84)';
    ctx.strokeStyle = 'rgba(94, 255, 200, 0.55)';
    ctx.lineWidth = 1.8;
    ctx.fillRect(px, py, panelW, panelH);
    ctx.strokeRect(px, py, panelW, panelH);

    // Mini illuminated attitude ball.
    const bx = px + 36;
    const by = py + panelH / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, 23, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(bx, by);
    ctx.rotate(THREE.MathUtils.degToRad(p.rollDeg));
    const pOff = THREE.MathUtils.clamp(p.pitchDeg, -30, 30) * 0.7;
    ctx.fillStyle = '#1462ad';
    ctx.fillRect(-30, -30 + pOff, 60, 30);
    ctx.fillStyle = '#6c431f';
    ctx.fillRect(-30, pOff, 60, 30);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-24, pOff); ctx.lineTo(24, pOff);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#5effc8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(bx, by, 23, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffb84d';
    ctx.beginPath();
    ctx.moveTo(bx - 10, by); ctx.lineTo(bx + 10, by);
    ctx.stroke();

    const bx1 = px + 74;
    const fd = s.getFuelDecision?.(p, sim.mission.getCurrentPhase()?.requiredSite ?? null);
    ctx.textAlign = 'left';
    ctx.font = 'bold 10px Consolas, monospace';
    ctx.fillStyle = s.bingoFuel || fd?.level === 'crit' ? '#ff4757' : fd?.level === 'warn' ? '#ffb84d' : '#5effc8';
    ctx.fillText(`FUEL ${Math.round(s.fuelPct)}% · ${fd ? `${fd.siteLabel} ${fd.distKm.toFixed(1)}K` : ''}`, bx1, py + 18);
    ctx.strokeStyle = 'rgba(94,255,200,0.45)';
    ctx.strokeRect(bx1, py + 23, 110, 8);
    ctx.fillRect(bx1 + 1, py + 24, 108 * (s.fuelPct / 100), 6);

    ctx.font = 'bold 9px Consolas, monospace';
    ctx.fillStyle = fd?.level === 'crit' ? '#ff6b78' : fd?.level === 'warn' ? '#ffb84d' : '#9eead6';
    ctx.fillText(fd ? fd.statusText : '', bx1, py + 41);

    ctx.font = 'bold 10px Consolas, monospace';
    ctx.fillStyle = s.hullPct < 45 ? '#ff4757' : '#4db8ff';
    ctx.fillText(`HULL ${Math.round(s.hullPct)}%`, bx1, py + 53);
    ctx.strokeStyle = 'rgba(77,184,255,0.45)';
    ctx.strokeRect(bx1, py + 56, 110, 6);
    ctx.fillRect(bx1 + 1, py + 57, 108 * (s.hullPct / 100), 4);

    const lx = px + 198;
    ctx.font = 'bold 10px Consolas, monospace';
    ctx.fillStyle = '#9db7cc';
    ctx.fillText('GEAR', lx, py + 21);
    ['L', 'N', 'R'].forEach((lbl, i) => {
      const gx = lx + 12 + i * 24;
      const gy = py + 39;
      ctx.fillStyle = p.gearDown ? '#2dff8a' : '#253545';
      ctx.beginPath();
      ctx.arc(gx, gy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.gearDown ? '#03170b' : '#6c859c';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, gx, gy + 3.5);
    });

    const fx = lx + 78;
    const drawLamp = (label, active, activeCol, xOff, yOff) => {
      ctx.fillStyle = active ? activeCol : 'rgba(22,36,48,0.85)';
      ctx.fillRect(fx + xOff, py + yOff, 44, 17);
      ctx.fillStyle = active ? '#07121a' : '#587085';
      ctx.font = 'bold 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, fx + xOff + 22, py + yOff + 12);
    };
    drawLamp('FLAP', p.flapsDown, '#ffb84d', 0, 12);
    drawLamp('HOOK', p.hookDown, '#ffb84d', 50, 12);
    drawLamp('BRK', p.airbrake, '#ff6b6b', 0, 35);
    drawLamp('AB', p.afterburner, '#5effc8', 50, 35);

    // Compact 4-subsystem status dot column (ENG / CTL / TNK / RDR).
    const sx = fx + 108;
    const subs = s.subsystems ?? { engine: 100, control: 100, fuelSys: 100, radar: 100 };
    const subRows = [
      ['ENG', subs.engine],
      ['CTL', subs.control],
      ['TNK', subs.fuelSys],
      ['RDR', subs.radar],
    ];
    ctx.textAlign = 'left';
    ctx.font = 'bold 9px Consolas, monospace';
    subRows.forEach(([lbl, val], i) => {
      const sy = py + 16 + i * 13;
      const col = val >= 70 ? '#2dff8a' : val >= 40 ? '#ffb84d' : '#ff4757';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(sx + 4, sy - 3, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = val >= 70 ? '#a8c6dc' : col;
      ctx.fillText(lbl, sx + 12, sy);
    });

    const wx = sx + 54;
    ctx.textAlign = 'left';
    ctx.font = 'bold 11px Consolas, monospace';
    ctx.fillStyle = '#eaf6ff';
    ctx.fillText(`GUN  ${String(s.ammoGun).padStart(3, '0')}`, wx, py + 22);
    ctx.fillStyle = '#5effc8';
    ctx.fillText(`MSL  ${s.ammoMissile}`, wx, py + 39);
    ctx.fillStyle = '#ffb84d';
    ctx.fillText(`FLR  ${s.ammoFlare}`, wx, py + 56);

    ctx.textAlign = 'right';
    ctx.fillStyle = sim.physicsMode === 'PRO' ? '#ffb84d' : '#5effc8';
    ctx.font = 'bold 12px Consolas, monospace';
    ctx.fillText(sim.physicsMode, px + panelW - 12, py + 22);
    ctx.fillStyle = '#8eaac2';
    ctx.font = 'bold 10px Consolas, monospace';
    ctx.fillText(`GATE ${sim.mission.ringsCleared}`, px + panelW - 12, py + 39);
    ctx.fillText(`KILL ${sim.mission.kills}`, px + panelW - 12, py + 56);
  }
}
