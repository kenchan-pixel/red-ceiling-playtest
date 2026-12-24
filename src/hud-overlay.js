// Responsive tactical 2D HUD overlay:
// - Exact 3D-projected gun boresight & FOV-calibrated pitch ladder
// - Rear-view DAS 6-o'clock optical mirror bezel with bandit warning
// - Takeoff rotation cue and instrument carrier landing guidance
// - Touch-aware & viewport-adaptive safe zones (1200x750, 1920x1080, 844x390, 667x375, 390x844, 360x780).

import * as THREE from '../vendor/three.module.min.js';
import { WIRE_WORLD_Z, WORLD_BOUNDS } from './terrain-generator.js';
import { drawGateRun, flightDeck, incomingTrack } from './flight-displays.js';
import { targetTags } from './target-tags.js';
import { missionCue, specialSight } from './special-instruments.js';
import { predictCarrierTouchdown } from './runway-landing.js';
import { drawDirector } from './approach-director.js';

function aceCue(ace, p) {
  return 'FLEET SAFE · LAND OR CHASE ACE ' + (ace.mesh.root.position.distanceTo(p.position) / 1000).toFixed(1) + ' KM';
}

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
    if (isEnded) return;
    this.showingReserve=false;
    this.deckForecast = sim.controls.settings.landingGuide && sim.state==='FLYING' &&
      sim.landing.getActiveApproachData(sim.physics,sim.mission)?.site==='carrier'
      ? predictCarrierTouchdown(sim.physics,sim.terrain,Boolean(sim.landing.rollout)) : null;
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
      drawGateRun(ctx,sim,w,h,layout);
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

    const boxW = layout.isShort ? 96 : 134;
    const boxH = layout.isShort ? 24 : 32;
    ctx.fillStyle = 'rgba(5, 16, 24, 0.88)';
    ctx.strokeStyle = '#5effc8';
    ctx.lineWidth = 2;
    ctx.fillRect(cx - boxW / 2, topY + 16, boxW, boxH);
    ctx.strokeRect(cx - boxW / 2, topY + 16, boxW, boxH);

    ctx.fillStyle = '#5effc8';
    ctx.font = `bold ${layout.isShort ? 16 : 24}px Consolas, monospace`;
    ctx.fillText(`HDG ${String(Math.round(hdg) % 360).padStart(3, '0')}°`, cx, topY + (layout.isShort ? 34 : 40));

    const phase = sim.mission.getCurrentPhase();
    if (phase && sim.state !== 'LANDED' && sim.state !== 'CRASHED' && this.height >= 280) {
      const p = sim.physics;
      const app = sim.controls.settings.landingGuide && sim.landing.getActiveApproachData(p, sim.mission);
      const ace = phase.type === 'RUNWAY_RECOVERY' ? sim.mission.getOptionalAce?.() : null;
      let cue = sim.practiceFinal ? 'PRACTICE / TRAP ON CV-14' : phase.label;
      if (sim.currentSortie.id === 'sortie-02' && phase.type === 'AIR_INTERCEPT' && sim.elapsedSec < 100)
        cue = 'INTERCEPT '+sim.mission.kills+'/5 · BONUS '+Math.ceil(100-sim.elapsedSec)+'s';
      if (sim.currentSortie.id === 'sortie-03' && phase.type === 'STRIKE_TARGET' && !sim.mission.kills) cue = 'RADAR FIRST · DELAY SAM 20s';
      if (sim.state === 'DECK_READY' && sim.controls.settings.takeoffGuide) cue = p.throttle >= 0.85 || p.afterburner ? '02  /  LAUNCH READY' : '01  /  THROTTLE 85%+';
      else if (sim.state === 'FLYING' && sim.controls.settings.flightMode === 'EASY' && (['AIR_INTERCEPT','STRIKE_TARGET'].includes(phase.type) || (ace && !(p.gearDown && app?.site === 'carrier' && app.distKm < 2.5)))) {
        const fire = layout.touchActive ? 'TAP MSL' : 'PRESS R';
        if (sim.mission.missileInbound) cue = layout.touchActive ? 'MISSILE · TAP FLARE + TURN' : 'MISSILE · X + TURN';
        else if (sim.mission.selectedTarget?.evading>0 && sim.systems.ammoGun>0 && sim.mission.selectedTarget.mesh.root.position.distanceTo(p.position)<760) cue = layout.touchActive?'AIM AT LEAD · HOLD FIRE':'AIM AT LEAD · HOLD SPACE';
        else if (sim.mission.seekerLocked && sim.systems.ammoMissile > 0) cue = 'LOCKED · ' + fire;
        else if (sim.mission.lockProgress > 0 && sim.mission.lockProgress < 1) cue = 'TRACK TARGET · ' + Math.floor(sim.mission.lockProgress * 100) + '%';
        else if (ace) cue = aceCue(ace, p);
      }
      else if (app && app.distKm < 2.5 && app.site === 'carrier' && (!ace || p.gearDown)) {
        const offset = Math.round(Math.abs(app.lateralOffsetM));
        const shortFinal=app.alongDist<520 ? this.deckForecast : null;
        cue = sim.landing.rollout ? 'HOOK DOWN  /  POWER UP'
          : app.wrongSide ? 'FLY SOUTH OF CV-14 · TURN NORTH'
          : !app.gearOk ? 'LOWER GEAR + HOOK' + (layout.touchActive ? '' : '  [G]')
          : !app.flapsOk ? 'LOWER FLAPS' + (layout.touchActive ? '' : '  [F]')
          : !app.sinkOk ? 'PULL UP · SINK TOO FAST'
          : !app.bankOk ? 'LEVEL WINGS'
          : offset > 15 ? 'MOVE ' + (app.lateralOffsetM > 0 ? 'LEFT ' : 'RIGHT ') + offset + ' M'
          : p.iasKts > 180 ? 'SLOW TO 150 KT'
          : p.iasKts < 120 ? 'ADD POWER · 150 KT'
          : shortFinal?.issue==='SHORT' ? 'SHORT OF DECK · ADD POWER'
          : shortFinal?.issue==='LONG' && app.alongDist<140 ? 'LONG · POWER UP TO GO AROUND'
          : shortFinal?.issue==='LONG' ? 'LONG · START DESCENT'
          : shortFinal?.issue==='OFF LINE' ? (shortFinal.x>0?'CORRECT LEFT':'CORRECT RIGHT')+' · LINE UP'
          : app.alongDist < 75 ? 'HOLD CENTER · POWER UP'
          : app.altErrM > 6 ? 'HIGH · LOWER NOSE'
          : app.altErrM < -6 ? 'LOW · RAISE NOSE'
          : 'ON GLIDE · HOLD 140–160 KT';
      }
      else if (ace && sim.state === 'FLYING') cue = aceCue(ace, p);
      if (sim.state === 'FLYING') {
        const m=sim.mission;
        cue=missionCue(sim,layout.touchActive)||cue;
        if (sim.currentSortie.id==='endless') cue='WAVE '+m.wave+'  /  '+m.kills+' KILLS  ·  '+cue;
        if(phase.maxKts&&phase.type==='RECON_HOLD'){
          const zone=m.reconZones.find(z=>!z.done);
          const percent=zone?Math.round(zone.progress/zone.holdSec*100):100;
          cue=(p.iasKts>phase.maxKts?'BRAKE TO '+phase.maxKts+' KT':p.altitudeFt>m.radarCeilingFt?'DESCEND BELOW '+m.radarCeilingFt+' FT':'CAMERA READY')+'  /  SCAN '+percent+'%';
        }
        if(phase.type==='ESCORT_ASSET'){
          const health=m.escortAssets.map(a=>a.callsign+' '+Math.round(a.hp/a.maxHp*100)+'%').join(' · ');
          cue=health+' / '+m.enemies.filter(e=>e.alive).length+' THREATS';
        }
        if(phase.stepFt)cue='GATE '+(m.nextRingIndex+1)+'/'+m.rings.length+'  /  BELOW '+m.radarCeilingFt+' FT';
        if(sim.currentSortie.gusts)cue='WIND → '+Math.round(p.crosswindX*1.944)+' KT · '+cue;
        if(sim.currentSortie.navOut&&phase.rings)cue='RADAR OFFLINE  /  VISUAL '+(m.nextRingIndex+1)+' OF '+m.rings.length;
        if (phase.type==='AIR_INTERCEPT' && m.enemies.some(e=>e.inbound || e.bomber)) {
          const range=Math.min(...m.enemies.filter(e=>e.alive && (e.inbound || e.bomber)).map(e=>e.mesh.root.position.distanceTo({x:0,y:100,z:700})));
          if (Number.isFinite(range)) cue='CV-14 '+(range/1000).toFixed(1)+' KM  /  '+cue;
        }
        const units = phase.type==='AIR_INTERCEPT' ? m.enemies.filter(e=>!e.optional) : phase.type==='STRIKE_TARGET' ? m.strikeTargets : [];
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
    const bandTop = cy - (sim.spec.cornerSpeedKts + 30 - p.iasKts) * pxPerKts;
    const bandBot = cy - (sim.spec.cornerSpeedKts - 30 - p.iasKts) * pxPerKts;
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

    const boxW = layout.isPortrait ? 70 : layout.isShort ? 88 : 106;
    const boxH = layout.isShort ? 40 : 62;
    ctx.fillStyle = 'rgba(5, 16, 24, 0.90)';
    ctx.strokeStyle = p.stalling ? '#ff4757' : '#5effc8';
    ctx.lineWidth = 2.2;
    ctx.fillRect(x - 4, cy - boxH / 2, boxW, boxH);
    ctx.strokeRect(x - 4, cy - boxH / 2, boxW, boxH);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#8beed0';
    ctx.font = layout.isShort ? 'bold 10px Consolas, monospace' : 'bold 16px Consolas, monospace';
    ctx.fillText('SPD KTS', x + 4, cy - (layout.isShort ? 7 : 10));
    ctx.fillStyle = p.stalling ? '#ff4757' : '#5effc8';
    ctx.font = `bold ${layout.isShort || layout.isPortrait ? 22 : 34}px Consolas, monospace`;
    ctx.fillText(String(Math.round(p.iasKts)).padStart(3, '0'), x + 3, cy + (layout.isShort ? 14 : 21));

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
    const boxW = layout.isPortrait ? 74 : layout.isShort ? 88 : 106;
    const boxH = layout.isShort ? 40 : 62;
    const boxX = x + tapeW - boxW + 4;
    ctx.fillStyle = 'rgba(5, 16, 24, 0.90)';
    ctx.strokeStyle = aboveCeil ? '#ff4757' : '#5effc8';
    ctx.lineWidth = 2.2;
    ctx.fillRect(boxX, cy - boxH / 2, boxW, boxH);
    ctx.strokeRect(boxX, cy - boxH / 2, boxW, boxH);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#8beed0';
    ctx.font = layout.isShort ? 'bold 10px Consolas, monospace' : 'bold 16px Consolas, monospace';
    ctx.fillText('ALT FT', boxX + 7, cy - (layout.isShort ? 7 : 10));
    ctx.fillStyle = aboveCeil ? '#ff4757' : '#5effc8';
    ctx.font = `bold ${layout.isShort || layout.isPortrait ? 21 : 34}px Consolas, monospace`;
    ctx.fillText(String(Math.round(p.altitudeFt)).padStart(4, '0'), boxX + 6, cy + (layout.isShort ? 14 : 21),boxW-12);

    if ((!layout.isShort || !layout.touchActive) && !(layout.isPortrait && sim.cameraRig.mode === 'cockpit')) {
      ctx.font = 'bold 11px Consolas, monospace';
      ctx.fillStyle = '#eaf6ff';
      ctx.fillText(`RALT ${Math.round(p.radarAltFt)} FT`, boxX + 2, cy + tapeH / 2 + 16);
      const vsiSign = p.vsiFpm >= 0 ? '+' : '';
      ctx.fillStyle = p.sinkRateMs >= 6.8 ? '#ff4757' : '#9eead6';
      ctx.fillText(`VSI ${vsiSign}${Math.round(p.vsiFpm)}`, boxX + 2, cy + tapeH / 2 + 32);
      if (ceilFt && !layout.isShort) {
        const m=sim.mission, y=cy+tapeH/2+41;
        const color=m.radarMasked?'#6be4ff':m.radarAlert>45?'#ff5569':m.radarAlert>2?'#ffc25b':'#67ffdb';
        ctx.fillStyle='#03111de0';ctx.fillRect(boxX,y,boxW,32);
        ctx.fillStyle=color;ctx.font='bold 12px Consolas,monospace';
        const site=m.activeRelay?.id || 'RWR';
        ctx.fillText(site+'  '+(m.radarMasked?'MASKED':m.radarAlert>1?'TRACK '+Math.round(m.radarAlert)+'%':'LOW OBS'),boxX+5,y+14,boxW-10);
        for(let n=0;n<12;n++){
          ctx.fillStyle=n<Math.round(m.radarAlert*.12)?color:'#344c5a';
          ctx.fillRect(boxX+5+(boxW-9)*n/12,y+20,(boxW-9)/12-1.4,5);
        }
      } else if (sim.mission.radarAlert > 1) {
        ctx.fillStyle='#ff6670';
        ctx.fillText('RDR '+Math.round(sim.mission.radarAlert)+'%',boxX+2,cy+tapeH/2+48);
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
    const tags=targetTags(ctx,w,h,layout.isShort);
    if(phase?.timeTrial || sim.mission.rescue || sim.mission.rendezvous){
      ctx.save();
      specialSight(this,ctx,w,h,layout,sim);
      ctx.restore();
    }
    const wing=sim.mission.wingman;
    if (wing?.active) {
      const q=wing.root.position, s=this.projectToScreen(q,sim.camera);
      if(s.inFront && s.x>64 && s.x<w-64 && s.y>130 && s.y<h-76){
        ctx.save();ctx.translate(s.x,s.y-20);
        ctx.strokeStyle=ctx.fillStyle='#81dfff';ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(-9,-4);ctx.lineTo(0,0);ctx.lineTo(9,-4);ctx.stroke();
        ctx.font='bold 12px Consolas, monospace';ctx.textAlign='center';
        ctx.fillText('KITE-2 '+Math.round(q.distanceTo(sim.physics.position))+' M',0,-9);
        ctx.restore();
      }
    }
    const wp = phase && phase.type !== 'AIR_INTERCEPT' && phase.type !== 'STRIKE_TARGET' && phase.type !== 'ESCORT_ASSET' && (phase.type !== 'RECON_HOLD'||phase.maxKts) && !(sim.currentSortie.navOut&&phase.rings)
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
        // Offset the readout beyond the projected rim and let it peel away on crossing.
        const ring=sim.mission.rings[sim.mission.nextRingIndex];
        const radius=(ring?.radius??46)*h/(2000*distKmVal*Math.tan(sim.camera.fov*Math.PI/360));
        const label=wp.label+'   '+(distKmVal<1?Math.round(distKmVal*1000)+' M':distKm+' KM');
        const y=scr.y-Math.max(35,radius+24);
        const size=layout.isShort?10:14;
        ctx.font='bold '+size+'px Consolas,monospace';
        const width=ctx.measureText(label).width+17;
        ctx.textAlign = 'center';
        if(y>layout.topY+(layout.isShort?90:110)){
          ctx.fillStyle='#04151ee8';ctx.fillRect(scr.x-width/2,y-size-2,width,size+7);
          ctx.fillStyle=wp.color;ctx.fillText(label,scr.x,y);
        }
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
      if (!enemy.alive || enemy.disengaged) continue;
      const ePos = enemy.mesh.root.position;
      const distM = ePos.distanceTo(sim.physics.position);
      const scr = this.projectToScreen(ePos, sim.camera);
      const isSelected = sim.mission.selectedTarget === enemy;

      if (scr.inFront && scr.x > 0 && scr.x < w && scr.y > 0 && scr.y < h) {
        const locked = isSelected && sim.mission.seekerLocked;
        const pixelSize = h * 4.8 / (Math.max(distM,1) * Math.tan(sim.camera.fov * Math.PI / 360));
        const box = Math.min(h * .14, Math.max(isSelected ? 22 : 14, pixelSize));
        const color = locked ? '#ff5360' : enemy.optional ? '#c99bff' : isSelected ? '#ffc55a' : '#ff7682';
        const sz=layout.isShort?10:13;
        ctx.save();
        ctx.lineJoin='round';
        ctx.beginPath();
        for(const sx of [-1,1]) for(const sy of [-1,1]){
          const x=scr.x+sx*box,y=scr.y+sy*box;
          ctx.moveTo(x-sx*box*.41,y);ctx.lineTo(x,y);ctx.lineTo(x,y-sy*box*.41);
        }
        ctx.lineWidth=isSelected ? 5 : 3;ctx.strokeStyle='#180b16bd';ctx.stroke();
        ctx.lineWidth=isSelected ? 2.7:1.8;ctx.strokeStyle=color;ctx.stroke();
        ctx.font='bold '+sz+'px Consolas, monospace';
        ctx.textAlign='center';
        const range = distM < 1000 ? Math.round(distM)+' M' : (distM/1000).toFixed(1)+' KM';
        const breaking=enemy.evading>0 && sim.systems.ammoGun>0 && distM<760;
        const info=locked?(breaking?'FLARES · GUN':'IR LOCK'):'ACQ '+Math.round(sim.mission.lockProgress*100)+'%';
        const label=enemy.bomber?'BOMBER':enemy.inbound?'MISSILE':enemy.optional?'OPTIONAL ACE':enemy.callsign;
        tags.mark(scr.x,scr.y,box,label+'   '+range,color,isSelected,
          sim.mission.lockProgress>.2?info:'',breaking?'#ffd386':color);
        ctx.restore();
        ctx.font='bold '+sz+'px Consolas, monospace';
        ctx.textAlign='center';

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
        this.drawEdgeArrow(ctx, w, h, scr, enemy.optional ? '#c99bff' : '#ff4757', enemy.optional ? 'ACE' : null);
      }
    }

    for (const tgt of sim.mission.strikeTargets) {
      if (!tgt.alive) continue;
      const tPos = tgt.mesh.position;
      const distM = tPos.distanceTo(sim.physics.position);
      const scr = this.projectToScreen(new THREE.Vector3(tPos.x, tPos.y + 14, tPos.z), sim.camera);
      const isSelected = sim.mission.selectedTarget === tgt;

      if (scr.inFront && scr.x > 0 && scr.x < w && scr.y > 0 && scr.y < h) {
        const box = isSelected ? (layout.isShort?14:22) : (layout.isShort?5:8);
        const locked = isSelected && sim.mission.seekerLocked;
        ctx.strokeStyle = locked ? '#ff4757' : '#ffb84d';
        ctx.lineWidth = isSelected ? 2.4 : 1.7;
        if(isSelected){
          ctx.strokeRect(scr.x - box, scr.y - box, box * 2, box * 2);
        } else {
          ctx.beginPath();ctx.moveTo(scr.x,scr.y-box);ctx.lineTo(scr.x+box,scr.y);
          ctx.lineTo(scr.x,scr.y+box);ctx.lineTo(scr.x-box,scr.y);ctx.closePath();
          ctx.stroke();
        }

        // Ground target HP bar.
        const hpRatio = THREE.MathUtils.clamp((tgt.hp ?? 0) / Math.max(1, tgt.maxHp ?? 100), 0, 1);
        ctx.fillStyle = 'rgba(10,16,24,0.75)';
        ctx.fillRect(scr.x - box, scr.y + box + 3, box * 2, 4);
        ctx.fillStyle = hpRatio > 0.45 ? '#ffb84d' : '#ff4757';
        ctx.fillRect(scr.x - box, scr.y + box + 3, box * 2 * hpRatio, 4);

        const title=tgt.callsign+'  '+(distM>=1000 ? (distM/1000).toFixed(1)+' KM' : Math.round(distM)+' M');
        const volley=Math.ceil(tgt.hp/(sim.spec.strikeDamage||100));
        const caption=sim.mission.lockProgress<=.2?'':!locked?'ACQ '+Math.round(sim.mission.lockProgress*100)+'%':
          sim.systems.ammoMissile<volley?'GUNS':'LOCK  /  '+volley+' IR';
        tags.mark(scr.x,scr.y,box,title,locked?'#ff5966':'#ffd166',isSelected,caption);
      } else {
        this.drawEdgeArrow(ctx, w, h, scr, '#ffb84d', isSelected ? tgt.callsign : null);
      }
    }

    tags.flush();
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
      if (!enemy.alive || enemy.disengaged) continue;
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
    const splash=sim.hasKillCamera();
    ctx.fillText(splash?'SPLASH  '+sim.mission.lastSplash.name:banditBehind ? "BANDIT 6H" : "DAS 6-O'CLOCK", rect.x + 5, rect.y + 10);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9eead6';
    ctx.fillText(splash?'V  SKIP':'REAR', rect.x + rect.w - 5, rect.y + 10);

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
    // After rotation ask only for what is still down.
    if (rotated && !p.gearDown && !p.flapsDown) return;
    const text = !rotated ? (layout.touchActive ? 'PULL STICK DOWN · +10°' : 'PITCH +10° ROTATE (HOLD S)')
      : p.gearDown ? (layout.touchActive ? 'CLIMB OK · TAP GEAR' : 'CLIMB OK — LEVEL & GEAR UP (G)')
      : (layout.touchActive ? 'CLIMB OK · TAP FLAP' : 'CLIMB OK — FLAPS UP (F)');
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
      const wire=this.deckForecast?.wire;
      if(wire&&app.site==='carrier'&&app.distKm<.55&&!app.wrongSide){
        // Project the physical cable into the pilot's view. The open diamond
        // marks the predicted lateral crossing instead of the aircraft nose.
        const z=WIRE_WORLD_Z[wire-1],y=sim.terrain.getLiveDeckY(z)+.24;
        const project=x=>this.projectToScreen(new THREE.Vector3(x,y,z),sim.camera);
        const l=project(app.x-17.5),r=project(app.x+17.5),pip=project(this.deckForecast.catchX);
        if(l.inFront&&r.inFront&&pip.inFront){
          ctx.strokeStyle='#091924';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(l.x,l.y);ctx.lineTo(r.x,r.y);ctx.stroke();
          ctx.strokeStyle='#7bffca';ctx.lineWidth=2.5;ctx.stroke();
          ctx.save();ctx.translate(pip.x,pip.y);ctx.rotate(Math.PI/4);
          ctx.fillStyle='#072923';ctx.fillRect(-5,-5,10,10);ctx.strokeRect(-5,-5,10,10);ctx.restore();
          const large=w>=1000&&!layout.touchActive;
          ctx.font='bold '+(large?16:12)+'px Consolas,monospace';ctx.textAlign='left';
          ctx.fillStyle='#051a21ef';ctx.fillRect(r.x+4,r.y-(large?12:9),large?68:49,large?23:17);
          ctx.fillStyle='#7bffca';ctx.fillText('WIRE '+wire,r.x+(large?10:7),r.y+(large?5:4));
        }
      }else{
        const barHalf=layout.isPortrait?34:52;
        ctx.strokeStyle=app.wrongSide?'#ffb84d':'#5effc8';
        ctx.lineWidth=1.6;
        ctx.beginPath();ctx.moveTo(tdScr.x-barHalf,tdScr.y);ctx.lineTo(tdScr.x+barHalf,tdScr.y);ctx.stroke();
        ctx.font='bold 9px Consolas, monospace';ctx.textAlign='center';ctx.fillStyle=ctx.strokeStyle;
        ctx.fillText('DECK '+app.deckAltFt+' FT · HDG '+hdgStr+'°',tdScr.x,tdScr.y+13);
      }
      ctx.restore();
    }

    // 2. South entry waypoint or ICLS localizer and glide slope.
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
    const wind=xwAbs>=2 ? 'XW '+xwDir+' '+xwKts+' KT' : '';
    const forecast=this.deckForecast;
    const xwTagMob = wind ? ' '+wind : '';
    if (w >= 900 && h >= 500 && !layout.touchActive) {
      this.showingReserve=drawDirector(ctx,sim,app,w,h,forecast,alignStr,wind);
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
    const aim=forecast ? (forecast.issue||'~W'+forecast.wire)+' '+forecast.seconds.toFixed(1)+'s' : alignStr+' '+app.distKm.toFixed(1)+'K';
    ctx.fillStyle=app.alignOk&&!forecast?.issue?'#2dff8a':'#ffb84d';
    ctx.fillText(aim, px + pw - 6, py + 13, Math.min(96,pw*.34));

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
    const velocity=sim.physics.groundVelocity??sim.physics.velocity;
    const nearEdge =
      (pos.x < WORLD_BOUNDS.minX + 450 && velocity.x < 0) ||
      (pos.x > WORLD_BOUNDS.maxX - 450 && velocity.x > 0) ||
      (pos.z < WORLD_BOUNDS.minZ + 450 && velocity.z < 0) ||
      (pos.z > WORLD_BOUNDS.maxZ - 450 && velocity.z > 0);

    if (sim.warnings.missileInbound) {
      const track=incomingTrack(sim.physics,sim.mission.missiles);
      const action=layout.touchActive?'FLARE':'X FLARE';
      const vector=track?track.clock+" O'CLOCK · "+Math.round(track.range)+' M'+
        (track.eta<60?' · ~'+track.eta.toFixed(1)+'s':''):'INBOUND';
      warnings.push({text:'MSL '+vector+' · '+action,color:'#ff6558'});
      if(track){
        const radius=Math.min(w*.25,h*.22);
        ctx.save();ctx.translate(w/2,h/2);ctx.rotate(track.bearing);
        ctx.strokeStyle='#ff4739';ctx.lineWidth=4;
        ctx.beginPath();ctx.arc(0,0,radius,-1.82,-1.32);ctx.stroke();
        ctx.fillStyle='#ff7666';ctx.beginPath();ctx.moveTo(0,-radius-15);
        ctx.lineTo(-8,-radius-4);ctx.lineTo(8,-radius-4);ctx.fill();
        ctx.restore();
      }
    }
    if (sim.warnings.stall) warnings.push({ text: 'STALL — NOSE DOWN / THROTTLE UP', color: '#ff4757' });
    if (sim.warnings.redCeiling) warnings.push({ text: `RED CEILING ${sim.mission.radarCeilingFt ?? 900} FT EXCEEDED — DESCEND`, color: '#ff4757' });
    if (sim.systems.subsystems?.engine < 40) warnings.push({ text: 'ENGINE DMG — AB INOP', color: '#ff4757' });
    if (sim.systems.fuelLeakRate > 0.05) warnings.push({ text: 'FUEL LEAK  /  ISOLATE OR DIVERT', color: '#ff4757' });
    if (nearEdge) warnings.push({ text: 'BOUNDARY — RETURN TO COMBAT AREA', color: '#ffb84d' });
    if (sim.systems.overG) warnings.push({ text: `OVER-G (${sim.physics.gLoad.toFixed(1)}G)`, color: '#ffb84d' });
    if (sim.warnings.lowAlt) warnings.push({ text: 'LOW ALT — PULL UP', color: '#ffb84d' });
    if (sim.systems.bingoFuel && !this.showingReserve) warnings.push({ text: 'BINGO FUEL', color: '#ffb84d' });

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
    if (layout.isPortrait || layout.touchActive) {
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
      ctx.fillText(fd && panelW >= 260 ? `FUEL ${Math.round(s.fuelPct)}% ${fd.siteLabel}` : `FUEL ${Math.round(s.fuelPct)}%`, px + 8, py + 16);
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

    flightDeck(ctx,w,h,sim);
  }
}
