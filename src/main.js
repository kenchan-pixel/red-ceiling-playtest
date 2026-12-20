// RED CEILING application shell: wires DOM overlays, sortie cards, modal pause on Settings,
// missionSuccess vs early-RTB debrief gating, checklist & touch visibility.

import { FlightGameLoop } from './game-loop.js';
import { ORDERS, AIRCRAFT_SPECS, CAMPAIGN_SORTIES } from './missions-data.js';

export const APP_VERSION = 'v2.0';
const GRADES_KEY = 'red_ceiling_grades_v1';
const GRADE_RANK = { S: 4, A: 3, B: 2, C: 1 };
const SORTIE_NEXT_MAP = {
  'sortie-01': 'sortie-02',
  'sortie-02': 'sortie-03',
  'sortie-03': 'sortie-04',
  'sortie-04': 'sortie-05',
  'sortie-05': 'sortie-06',
  'sortie-06': 'sortie-07',
  'sortie-07': 'sortie-08',
  'sortie-08':'sortie-09','sortie-09':'sortie-10','sortie-10':'sortie-11','sortie-11':'sortie-12',
};

export class RedCeilingApp {
  constructor() {
    this.glCanvas = document.getElementById('gl-canvas');
    this.hudCanvas = document.getElementById('hud-canvas');
    this.selectedSortieId = 'sortie-01';
    this.radioTimeout = null;
    this.settingsOpen = false;

    const appVer = document.getElementById('app-version');
    if (appVer) appVer.textContent = APP_VERSION;
    const setVer = document.getElementById('settings-version');
    if (setVer) setVer.textContent = APP_VERSION;

    this.game = new FlightGameLoop(this.glCanvas, this.hudCanvas, {
      onStateChange: (state, sim) => this.handleStateChange(state, sim),
      onRadio: (callsign, text) => this.showRadio(callsign, text),
      onCameraChange: (mode) => this.updateCameraChip(mode),
      onAircraftChange: (spec) => this.syncAircraftUI(spec),
      onSettingsApplied: (settings) => this.syncSettingsUI(settings),
      onChecklistTick: (sim) => this.updateChecklistProgress(sim),
      onToggleSettings: () => this.toggleSettings(),
      onResize: () => this.handleResize(),
      onTouchStatusTick: (sim) => this.syncTouchButtons(sim),
    });

    globalThis.__RED_CEILING__ = this;

    this.renderSortieCards();
    this.syncAircraftUI(this.game.spec);
    this.bindUI();
    this.fitAircraft(this.game.spec.id);
    if (new URLSearchParams(location.search).has('shot')) this.game.setAircraft(this.game.spec.id, AIRCRAFT_SPECS[this.game.spec.id]);
    this.handleResize();
    this.updateTouchVisibility();

    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    if (shot && ['1', '2', '3', '4'].includes(shot)) {
      this.game.stageScreenshot(shot);
    } else if (params.get('practice') === 'carrier') {
      this.game.startFinalPractice();
      this.game.togglePause();
    }

    if (params.get('brief') && !shot && this.game.state === 'MENU') {
      const id = params.get('brief')==='endless' ? 'endless' : 'sortie-'+params.get('brief');
      if (ORDERS[id] || id==='endless') {
        this.selectedSortieId = id;
        this.renderSortieCards();
        this.briefing();
        document.querySelector('.sortie-card.selected')?.scrollIntoView({block:'nearest'});
      }
    }
    if(params.has('hangar') && !shot) {
      this.briefing(AIRCRAFT_SPECS[params.get('hangar')]?.id ?? 'vx-17');
      this.inspect(true);
    }
    const rotation = matchMedia('(orientation: portrait) and (pointer: coarse), (orientation: portrait) and (max-width: 650px)');
    const orient = () => {
      this.game.rotationBlocked = rotation.matches;
      document.body.classList.toggle('rotate',rotation.matches);
      if (rotation.matches) {
        if (['FLYING','DECK_READY','CATAPULT_ROLL'].includes(this.game.state)) this.game.togglePause();
        this.game.controls.clearActions();
        this.game.audio.silenceAlerts();
      }
    };
    rotation.addEventListener('change',orient);
    orient();
    this.game.start();
  }

  renderSortieCards() {
    const grid = document.getElementById('sortie-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const selected = CAMPAIGN_SORTIES.find(s => s.id === this.selectedSortieId);
    document.getElementById('brief-name').textContent = selected.code + '  /  ' + selected.title;
    document.getElementById('brief-task').textContent = selected.subtitle;

    const campaign = CAMPAIGN_SORTIES.filter(v=>v.id.startsWith('sortie'));
    document.getElementById('progress').innerHTML=campaign.map(v=>'<i class="'+(this.loadBestGrades()[v.id]?'done':v===selected?'here':'')+'"></i>').join('');
    for (const s of [...campaign,...CAMPAIGN_SORTIES.filter(v=>!campaign.includes(v))]) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `sortie-card${s.locked ? ' locked' : ''}${s.id === this.selectedSortieId ? ' selected' : ''}`;
      card.disabled = Boolean(s.locked);
      card.setAttribute('aria-pressed', String(s.id === this.selectedSortieId));

      const bestGrade = this.loadBestGrades()[s.id];
      const gradeClass = bestGrade === 'A' ? 'grade-a' : (bestGrade === 'B' || bestGrade === 'C') ? 'grade-b' : '';
      const gradeHtml = bestGrade ? `<span class="grade-badge ${gradeClass}">${bestGrade}</span>` : '';
      const status = s.locked ? `LOCKED (${s.unlockVersion})` : s.startMode === 'AIRBORNE' ? 'AIRBORNE START' : 'CARRIER LAUNCH';
      card.innerHTML = `
        <div class="sortie-card-top" data-code="${s.code}"><span>${s.act} // ${s.code}</span><span>${status}</span></div>
        <div class="sortie-card-title">${s.title}</div>
        ${gradeHtml}
      `;
      if (!s.locked) {
        card.addEventListener('click', () => {
          this.selectedSortieId = s.id;
          this.renderSortieCards();
          document.querySelector('.sortie-card.selected')?.focus({preventScroll:true});
          document.querySelector('.sortie-card.selected').scrollIntoView({block:'nearest'});
        });
      }
      grid.appendChild(card);
    }
  }

  hangar() {
    const best = Object.entries(this.loadBestGrades()).filter(([id,grade]) => ORDERS[id] && GRADE_RANK[grade]);
    const points = best.length + best.filter(([,grade]) => grade === 'S').length;
    let builds;
    try { builds = JSON.parse(localStorage.getItem('rc_mods_v1')); } catch {}
    return { points, builds: builds && typeof builds === 'object' && !Array.isArray(builds) ? builds : {} };
  }

  fitAircraft(id, slot = -1) {
    const {points, builds} = this.hangar();
    const base = AIRCRAFT_SPECS[id];
    const levels = [0,1,2].map(i => [1,2].includes(builds[id]?.[i]) ? builds[id][i] : 0);
    const used = () => levels.reduce((a,b)=>a+b,0);
    if (used() > points) levels.fill(0);
    if (slot >= 0) {
      levels[slot] = levels[slot] === 2 || used() >= points ? 0 : levels[slot]+1;
      builds[id] = levels;
      try { localStorage.setItem('rc_mods_v1',JSON.stringify(builds)); } catch {}
    }
    this.game.setAircraft(id, {...base, acceleration: base.acceleration + levels[0]*0.08,
      armour: base.armour - levels[1]*0.06, tank: base.tank + levels[2]*10 });
    return levels;
  }

  briefing(id = this.game.spec.id, slot = -1) {
    const s = CAMPAIGN_SORTIES.find(v => v.id === this.selectedSortieId);
    const order = ORDERS[s.id];
    const levels = this.fitAircraft(id,slot);
    const spec = this.game.spec;
    document.getElementById('bay-id').innerHTML='<small>CV–14  /  AIR WING 14 &nbsp; ◢◢◢</small><strong>'+spec.code+'</strong><b>'+spec.name+'</b><em>'+spec.role+'</em>';
    const left = this.hangar().points - levels.reduce((a,b)=>a+b,0);
    const el = key => document.getElementById('ops-'+key);
    el('meta').textContent = 'OPS / '+s.code+'   ·   '+s.weather.replaceAll('_',' ')+'   ·   '+s.startMode.replace('_',' ')+'   ·   FUEL '+(s.fuelStart ?? 100)+'%';
    el('title').textContent = s.title;
    plotOrders(s,spec);

    el('route').innerHTML = s.phases.map(p=>'<li>'+p.label+'</li>').join('');
    el('bonus').textContent = order ? '+10  /  '+order[2] : s.id==='endless' ? 'Every wave · Full rearm and +22% fuel' : 'Practice freely. No campaign points.';
    if (s.id==='sortie-09') el('bonus').textContent += ' · One leaker sinks CV-14';
    if (s.id==='sortie-12') el('meta').textContent += ' · HULL 61%';
    el('fit').textContent = order ? 'Recommended  /  '+AIRCRAFT_SPECS[order[0]].code+' · '+order[1] : 'Choose an aircraft';
    el('fleet').replaceChildren(...Object.values(AIRCRAFT_SPECS).map(a=>{
      const b = document.createElement('button');
      b.setAttribute('aria-pressed',a.id===id);
      b.innerHTML = '<b>'+a.code+'</b> '+a.name+'<br>'+a.ammoMissile+' MSL · '+a.abMaxKts+' KT<span><br>'+a.ammoGun+' GUN · '+a.ammoFlare+' FLR</span>';
      b.onclick = ()=>this.briefing(a.id);
      return b;
    }));
    el('spec').textContent = spec.specialty+'  /  '+spec.missileSpeed+' m/s missile · '+Math.round(spec.maxRollRate*180/Math.PI)+'°/s roll';
    el('points').textContent = 'REFIT  /  '+left+' PT FREE  ·  Each jet gets +1 per first clear, +1 per first S. Tap to upgrade or reset.';
    el('mods').replaceChildren(...['Accel '+Math.round(spec.acceleration*100)+'%', 'Damage taken '+Math.round(spec.armour*100)+'%', 'Tank '+spec.tank+'%'].map((label,i)=>{
      const b = document.createElement('button');
      b.innerHTML = '<span>'+label+'</span><strong>'+['ENGINE','ARMOUR','FUEL'][i]+'</strong><i>'+('▰ '.repeat(levels[i])+'▱ '.repeat(2-levels[i]))+'</i> '+levels[i]+'/2';
      b.disabled = !left && !levels[i];
      b.onclick = ()=>this.briefing(id,i);
      return b;
    }));
    const modal = document.getElementById('orders');
    if (!modal.open) { modal.showModal(); modal.querySelector('.ops-body').scrollTop = 0; }
  }

  inspect(on) {
    this.game.inspecting=on;
    document.getElementById('orders').classList.toggle('inspection',on);
    document.getElementById('bay-switch').textContent=on?'BRIEFING':'HANGAR';
  }

  bindUI() {
    const dialog=document.getElementById('orders');
    document.getElementById('bay-open').onclick=()=>{this.briefing();this.inspect(true)};
    document.getElementById('bay-switch').onclick=()=>this.inspect(!this.game.inspecting);
    dialog.addEventListener('close',()=>this.inspect(false));
    let lastX=null;
    dialog.onpointerdown=e=>{
      if(this.game.inspecting && !e.target.closest('button') && e.clientX>innerWidth*.36) {
        lastX=e.clientX;dialog.setPointerCapture(e.pointerId);
      }
    };
    dialog.onpointermove=e=>{
      if(lastX===null || !this.game.bay)return;
      this.game.bay.angle+=(e.clientX-lastX)*.009;
      lastX=e.clientX;
    };
    dialog.onlostpointercapture=()=>{lastX=null};
    dialog.onpointerup=dialog.onpointercancel=()=>{lastX=null};
    document.getElementById('ops-back').onclick = ()=>document.getElementById('orders').close();
    document.getElementById('ops-go').onclick = ()=>{
      document.getElementById('orders').close();
      this.game.audio.unlock();
      this.game.loadSortie(this.selectedSortieId,true);
    };
    document.getElementById('practice-final').onclick = () => {
      this.game.audio.unlock();
      this.game.startFinalPractice();
    };
    document.getElementById('menu-btn-launch')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.closeSettings();
      this.briefing();
    });
    document.getElementById('menu-btn-settings')?.addEventListener('click', () => this.openSettings());
    document.getElementById('menu-mode-easy')?.addEventListener('click', () => this.setFlightMode('EASY'));
    document.getElementById('menu-mode-pro')?.addEventListener('click', () => this.setFlightMode('PRO'));
    document.querySelectorAll('#aircraft-grid [data-aircraft]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-aircraft');
        if (id && AIRCRAFT_SPECS[id]) {
          this.fitAircraft(id);
          this.syncAircraftUI(this.game.spec);
        }
      });
    });

    document.getElementById('btn-mode-toggle')?.addEventListener('click', () => this.game.toggleFlightMode());
    document.getElementById('btn-cam-toggle')?.addEventListener('click', () => this.game.toggleCamera());
    document.getElementById('btn-pause')?.addEventListener('click', () => this.game.togglePause());
    document.getElementById('btn-settings')?.addEventListener('click', () => this.openSettings());

    document.getElementById('btn-catapult-launch')?.addEventListener('click', () => this.game.triggerCatapultFromUI());

    document.getElementById('btn-resume')?.addEventListener('click', () => this.game.togglePause());
    document.getElementById('btn-restart-paused')?.addEventListener('click', () => {
      if (this.game.practiceFinal) return this.game.startFinalPractice();
      this.closeSettings();
      this.game.loadSortie(this.game.currentSortie.id, true);
    });
    document.getElementById('btn-pause-settings')?.addEventListener('click', () => this.openSettings());
    document.getElementById('btn-pause-menu')?.addEventListener('click', () => {
      this.closeSettings();
      this.game.loadSortie(this.game.currentSortie.id, false);
    });

    document.getElementById('btn-debrief-retry')?.addEventListener('click', () => {
      if (this.game.practiceFinal) return this.game.startFinalPractice();
      this.game.loadSortie(this.game.currentSortie.id, true);
    });
    document.getElementById('btn-debrief-menu')?.addEventListener('click', () => {
      this.game.loadSortie(this.game.currentSortie.id, false);
    });
    document.getElementById('btn-debrief-next')?.addEventListener('click', () => {
      const next = SORTIE_NEXT_MAP[this.game.currentSortie.id] ?? 'free-flight';
      this.selectedSortieId = next;
      this.game.loadSortie(next, false);
      this.renderSortieCards();
      this.briefing();
    });

    document.getElementById('btn-settings-close')?.addEventListener('click', () => this.closeSettings());
    document.getElementById('btn-settings-reset')?.addEventListener('click', () => {
      const s = this.game.controls.resetSettings();
      this.game.applySettings();
      this.syncSettingsUI(s);
    });
    document.getElementById('btn-settings-apply')?.addEventListener('click', () => {
      this.readAndSaveSettingsUI();
      this.closeSettings();
    });

    const liveIds = [
      'set-pitch-sens', 'set-roll-sens', 'set-yaw-sens', 'set-deadzone', 'set-fov', 'set-volume',
    ];
    for (const id of liveIds) {
      document.getElementById(id)?.addEventListener('input', () => this.readAndSaveSettingsUI());
    }
    const toggleIds = [
      'set-flight-mode', 'set-touch-mode', 'set-invert-y', 'set-mouse-assist',
      'set-auto-lock', 'set-rear-mirror', 'set-takeoff-guide', 'set-landing-guide',
    ];
    for (const id of toggleIds) {
      document.getElementById(id)?.addEventListener('change', () => this.readAndSaveSettingsUI());
    }
  }

  setFlightMode(mode) {
    this.game.controls.updateSettings({ flightMode: mode });
    this.game.applySettings();
  }

  syncAircraftUI(spec) {
    if (!spec) return;
    document.querySelectorAll('#aircraft-grid [data-aircraft]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-aircraft') === spec.id);
    });
    const code = document.getElementById('badge-code');
    if (code) code.textContent = spec.code;
    const name = document.getElementById('badge-name');
    if (name) name.textContent = spec.name;
    const role = document.getElementById('badge-spec');
    if (role) role.textContent = (spec.role || '').toUpperCase();
  }

  toggleSettings() {
    if (this.settingsOpen) this.closeSettings();
    else this.openSettings();
  }

  openSettings() {
    if (this.settingsOpen) return;
    this.settingsOpen = true;
    this.syncSettingsUI(this.game.controls.settings);
    document.getElementById('settings-overlay')?.classList.remove('hidden');
    this.game.setModalPaused(true);
  }

  closeSettings() {
    if (!this.settingsOpen) return;
    this.settingsOpen = false;
    document.getElementById('settings-overlay')?.classList.add('hidden');
    this.game.setModalPaused(false);
  }

  readAndSaveSettingsUI() {
    const val = (id) => document.getElementById(id);
    const updated = {
      flightMode: val('set-flight-mode')?.value ?? 'EASY',
      touchMode: val('set-touch-mode')?.value ?? 'auto',
      pitchSensitivity: Number(val('set-pitch-sens')?.value ?? 1.0),
      rollSensitivity: Number(val('set-roll-sens')?.value ?? 1.0),
      yawSensitivity: Number(val('set-yaw-sens')?.value ?? 1.0),
      deadzone: Number(val('set-deadzone')?.value ?? 0.08),
      fov: Number(val('set-fov')?.value ?? 68),
      volume: Number(val('set-volume')?.value ?? 65) / 100,
      invertY: Boolean(val('set-invert-y')?.checked),
      mouseAssist: Boolean(val('set-mouse-assist')?.checked),
      autoLock: Boolean(val('set-auto-lock')?.checked),
      rearMirror: Boolean(val('set-rear-mirror')?.checked),
      takeoffGuide: Boolean(val('set-takeoff-guide')?.checked),
      landingGuide: Boolean(val('set-landing-guide')?.checked),
    };
    this.game.controls.updateSettings(updated);
    this.game.applySettings();
    this.updateChecklistVisibility(this.game.state, this.game);
    this.updateTouchVisibility();
  }

  syncSettingsUI(s) {
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = String(v);
    };
    const setText = (id, t) => {
      const el = document.getElementById(id);
      if (el) el.textContent = t;
    };

    setVal('set-flight-mode', s.flightMode);
    setVal('set-touch-mode', s.touchMode);
    setVal('set-pitch-sens', s.pitchSensitivity);
    setVal('set-roll-sens', s.rollSensitivity);
    setVal('set-yaw-sens', s.yawSensitivity);
    setVal('set-deadzone', s.deadzone);
    setVal('set-fov', s.fov);
    setVal('set-volume', Math.round(s.volume * 100));
    const inv = document.getElementById('set-invert-y');
    if (inv) inv.checked = Boolean(s.invertY);
    const ma = document.getElementById('set-mouse-assist');
    if (ma) ma.checked = Boolean(s.mouseAssist);
    const al = document.getElementById('set-auto-lock');
    if (al) al.checked = Boolean(s.autoLock);
    const rm = document.getElementById('set-rear-mirror');
    if (rm) rm.checked = Boolean(s.rearMirror);
    const tg = document.getElementById('set-takeoff-guide');
    if (tg) tg.checked = Boolean(s.takeoffGuide);
    const lg = document.getElementById('set-landing-guide');
    if (lg) lg.checked = Boolean(s.landingGuide);

    setText('val-pitch-sens', s.pitchSensitivity.toFixed(2));
    setText('val-roll-sens', s.rollSensitivity.toFixed(2));
    setText('val-yaw-sens', s.yawSensitivity.toFixed(2));
    setText('val-deadzone', s.deadzone.toFixed(2));
    setText('val-fov', `${s.fov}°`);
    setText('val-volume', `${Math.round(s.volume * 100)}%`);

    this.syncTopBarChips();
    document.getElementById('menu-mode-easy')?.classList.toggle('active', s.flightMode === 'EASY');
    const proSeg = document.getElementById('menu-mode-pro');
    if (proSeg) {
      proSeg.classList.toggle('active', s.flightMode === 'PRO');
      proSeg.classList.toggle('pro', s.flightMode === 'PRO');
    }
    this.updateTouchVisibility();
  }

  isCompactTopBar() {
    return (window.innerWidth || 1200) <= 440;
  }

  handleResize() {
    this.syncTopBarChips();
  }

  syncTopBarChips() {
    if (!this.game) return;
    const compact = this.isCompactTopBar();
    const mode = this.game.controls.settings.flightMode;
    const modeBtn = document.getElementById('btn-mode-toggle');
    if (modeBtn) {
      modeBtn.textContent = compact ? mode : `MODE: ${mode}`;
      modeBtn.classList.toggle('pro-active', mode === 'PRO');
    }
    this.updateCameraChip(this.game.cameraRig.mode);
    const pauseBtn = document.getElementById('btn-pause');
    if (pauseBtn) pauseBtn.textContent = compact ? 'II' : 'PAUSE';
  }

  updateTouchVisibility() {
    const touchEl = document.getElementById('touch-controls');
    if (!this.game) return;
    const touchEnabled = this.game.controls.shouldShowTouchUI();
    document.body.classList.toggle('touch-ui', touchEnabled);
    if (touchEl) touchEl.classList.toggle('hidden', !this.game.isTouchVisible());
    document.getElementById('tbtn-lock')?.classList.toggle('hidden', Boolean(this.game.controls.settings.autoLock));
  }

  updateCameraChip(mode) {
    const btn = document.getElementById('btn-cam-toggle');
    if (!btn) return;
    if (this.isCompactTopBar()) {
      btn.textContent = mode === 'cockpit' ? 'CKPT' : mode === 'padlock' ? 'LOCK' : 'CHASE';
    } else {
      btn.textContent = `CAM: ${mode.toUpperCase()}`;
    }
  }

  syncTouchButtons(sim) {
    const p = sim.physics;
    document.getElementById('tbtn-gear')?.classList.toggle('active', p.gearDown);
    document.getElementById('tbtn-flap')?.classList.toggle('active', p.flapsDown);
    document.getElementById('tbtn-brk')?.classList.toggle('active', Boolean(p.airbrake || sim.controls.touch.brkHold));
    document.getElementById('tbtn-ab')?.classList.toggle('active', Boolean(p.afterburner || sim.controls.afterburner));
  }

  updateChecklistProgress(sim) {
    const p = sim.physics;
    const pwr = sim.controls.getEffectivePower();
    document.getElementById('chk-gear')?.classList.toggle('done', p.gearDown && p.flapsDown);
    document.getElementById('chk-thr')?.classList.toggle('done', pwr.rawThrottle >= 0.85 || pwr.afterburner);
  }

  updateChecklistVisibility(state, sim) {
    const chk = document.getElementById('deck-checklist');
    const chkFull = document.getElementById('deck-checklist-full');
    const chkStrip = document.getElementById('deck-checklist-strip');
    if (!chk || !chkFull || !chkStrip) return;
    const enabled = Boolean(sim?.controls?.settings?.takeoffGuide);
    chk.classList.toggle('rolling', state === 'CATAPULT_ROLL');
    if (enabled && state === 'DECK_READY') {
      const touch = sim.controls.shouldShowTouchUI();
      const row = (id, msg) => { document.getElementById(id).lastChild.textContent = msg; };
      row('chk-thr', touch ? 'SLIDE RIGHT THROTTLE TO 85%+' : 'THROTTLE 85%+  [SHIFT]');
      row('chk-cat', touch ? 'TAP CATAPULT LAUNCH' : 'FIRE CATAPULT  [SPACE]');
      row('chk-rot', touch ? 'PULL LEFT STICK DOWN TO CLIMB' : 'HOLD S TO CLIMB TO 10°');
      chkStrip.textContent = touch ? 'PULL LEFT STICK DOWN · CLIMB 10°' : 'HOLD S · CLIMB 10°';
      chk.classList.remove('hidden');
      chkFull.classList.remove('hidden');
      chkStrip.classList.add('hidden');
    } else if (enabled && state === 'CATAPULT_ROLL') {
      chk.classList.remove('hidden');
      chkFull.classList.add('hidden');
      chkStrip.classList.remove('hidden');
    } else {
      chk.classList.add('hidden');
      chkFull.classList.add('hidden');
      chkStrip.classList.add('hidden');
    }
  }

  handleStateChange(state, sim) {
    document.body.classList.toggle('hangar',state==='MENU');
    const sortieLabel = document.getElementById('hud-sortie-label');
    if (sortieLabel) sortieLabel.textContent = sim.practiceFinal ? 'CV-14 // PRACTICE' : `${sim.currentSortie.code} // ${sim.currentSortie.title}`;
    if (state === 'MENU') document.getElementById('radio-banner').classList.add('hidden');

    document.getElementById('menu-overlay')?.classList.toggle('hidden', state !== 'MENU');
    document.getElementById('pause-overlay')?.classList.toggle('hidden', state !== 'PAUSED');
    document.getElementById('debrief-overlay')?.classList.toggle('hidden', state !== 'LANDED' && state !== 'CRASHED');

    if (state === 'PAUSED') {
      document.getElementById('pause-sortie-info').textContent = sim.practiceFinal
        ? 'CV-14 / 1.2 KM FINAL / Gear and flaps down. Hold 140-160 KT, follow the green gates and aim for two red and two white lights.'
        : sim.currentSortie.title + ' / ' + (sim.mission.getCurrentPhase()?.label ?? 'Return to base');
    }
    this.updateChecklistVisibility(state, sim);

    if (state === 'LANDED' || state === 'CRASHED') {
      document.getElementById('radio-banner')?.classList.add('hidden');
      this.renderDebrief(sim.lastOutcome);
    }

    this.updateCameraChip(sim.cameraRig.mode);
    this.updateTouchVisibility();
  }

  loadBestGrades() {
    try {
      const raw = globalThis.localStorage?.getItem(GRADES_KEY);
      const data = raw && JSON.parse(raw);
      return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    } catch {
      return {};
    }
  }

  saveBestGrade(sortieId, grade) {
    if (!GRADE_RANK[grade]) return;
    const grades = this.loadBestGrades();
    const curRank = GRADE_RANK[grades[sortieId]] ?? 0;
    if (GRADE_RANK[grade] > curRank) {
      grades[sortieId] = grade;
      try {
        globalThis.localStorage?.setItem(GRADES_KEY, JSON.stringify(grades));
      } catch {
        // Ignore storage errors in sandboxed contexts.
      }
      this.renderSortieCards();
    }
  }

  renderDebrief(report) {
    if (!report) return;
    const card = document.querySelector('.debrief-card');
    const isCrash = report.outcome === 'CRASHED';
    const isMissionSuccess = Boolean(report.missionSuccess && !isCrash);
    const before = this.hangar().points;
    if (isMissionSuccess && report.grade && !this.game.isStagedShot && !this.game.practiceFinal) {
      this.saveBestGrade(this.game.currentSortie.id, report.grade);
    }
    card?.classList.toggle('crashed', isCrash || !isMissionSuccess);

    const heroWire = document.getElementById('debrief-hero-wire');
    if (heroWire) {
      heroWire.textContent = isCrash
        ? 'CRASHED'
        : !isMissionSuccess
          ? (report.wire === null ? 'NO WIRE' : 'ABORTED')
          : report.wire
            ? `${report.wire}-WIRE`
            : 'SAFE LAND';
    }
    const heroGrade = document.getElementById('debrief-hero-grade');
    if (heroGrade) heroGrade.textContent = report.grade ?? '-';

    const kicker = document.getElementById('debrief-kicker');
    if (kicker) {
      kicker.textContent = isCrash
        ? 'BLACK-BOX CRASH ANALYSIS'
        : isMissionSuccess
          ? `${report.surface} RECOVERY TELEMETRY`
          : report.title.includes('EARLY RTB') ? 'OBJECTIVES INCOMPLETE' : 'RECOVERY INCOMPLETE';
    }
    const title = document.getElementById('debrief-title');
    if (title) title.textContent = report.title;
    const detail = document.getElementById('debrief-detail');
    if (detail) detail.textContent = report.detail;
    const coach = document.getElementById('debrief-coach');
    if (coach) {
      if (report.coachTip) {
        coach.textContent = `COACH: ${report.coachTip}`;
        coach.classList.remove('hidden');
      } else {
        coach.classList.add('hidden');
      }
    }

    const lines = document.getElementById('score-lines');
    lines.textContent = isMissionSuccess
      ? report.score+' PTS  /  '+Object.entries(report.points).map(([k,v])=>k+' '+(v>=0?'+':'')+v).join(' · ')
        +'\nS ≥92   A ≥82   B ≥70   C <70'+(report.challenge ? '\n'+(report.points.Bonus ? '✓ ' : '○ ')+report.challenge : '')
      : isCrash ? 'MIA  /  Aircraft lost. Recover safely to earn a grade.' : 'INC  /  Complete all objectives and required recovery to earn a grade.';
    const meter = document.getElementById('grade-meter');
    meter.hidden = !isMissionSuccess;
    if (isMissionSuccess) {
      const next = [70,82,92].find(n=>n>report.score);
      meter.style.setProperty('--score',Math.min(100,report.score)+'%');
      meter.textContent = next ? (next-report.score)+' PTS TO '+({70:'B',82:'A',92:'S'})[next] : 'S  /  TOP GRADE';
    }
    if (this.game.currentSortie.id === 'endless') {
      let best = this.game.mission.kills;
      try {best=Math.max(best,Number(localStorage.getItem('rc_wave_best'))||0);localStorage.setItem('rc_wave_best',best)} catch {}
      lines.textContent='WAVE '+this.game.mission.wave+'    /    '+this.game.mission.kills+' KILLS    /    BEST '+best;
    }
    const earned = this.hangar().points - before;
    if (earned > 0) lines.textContent += '\n+'+earned+' REFIT PT PER JET · Spend in Mission Brief';
    const stats = document.getElementById('debrief-stats');
    if (stats) {
      const cells = [
        ['IAS SPEED', `${report.iasKts} KTS`],
        ['SINK RATE', `${report.sinkRateMs} m/s`],
        ['BANK ANGLE', `${Math.abs(report.rollDeg)}°`],
        ['GEAR STATE', report.gearDown ? 'DOWN (3G)' : 'RETRACTED'],
        ['FUEL / HULL', `${report.fuelPct}% / ${report.hullPct}%`],
        ['GATES / KILLS', `${report.ringsCleared} / ${report.kills}`],
        ['GRADE', report.grade ?? '-'],
        ['TIME', `${report.timeSec}s`],
      ];
      stats.innerHTML = cells
        .map(([k, v]) => `<div class="stat-box"><div class="stat-label">${k}</div><div class="stat-value">${v}</div></div>`)
        .join('');
    }

    // Only unlock NEXT SORTIE when the sortie's mission objectives were actually completed!
    document.getElementById('btn-debrief-next')?.classList.toggle('hidden', !isMissionSuccess || this.game.practiceFinal || !SORTIE_NEXT_MAP[this.game.currentSortie.id]);
  }

  showRadio(callsign, text) {
    const banner = document.getElementById('radio-banner');
    const cs = document.getElementById('radio-callsign');
    const txt = document.getElementById('radio-text');
    if (!banner || !cs || !txt) return;
    if (this.game.state === 'LANDED' || this.game.state === 'CRASHED') return;

    cs.textContent = callsign;
    txt.textContent = this.game.controls.shouldShowTouchUI() ? text.replace('hit SPACE', 'tap CATAPULT') : text;
    banner.classList.remove('hidden');
    clearTimeout(this.radioTimeout);
    this.radioTimeout = setTimeout(() => banner.classList.add('hidden'), 6500);
  }
}

new RedCeilingApp();

function plotOrders(s,a) {
  const ctx=document.getElementById('chart').getContext('2d');
  ctx.fillStyle='#071923';ctx.fillRect(0,0,700,180);
  ctx.strokeStyle='#244356';ctx.lineWidth=1;
  for(let i=0;i<700;i+=35){ctx.strokeRect(i,0,35,180);if(i<180)ctx.strokeRect(0,i,700,35)}
  const x=z=>52+(780-z)*0.055, y=v=>87+v*.04;
  const markers=s.phases.flatMap(p=>(p.rings||p.targets||p.zones||p.enemies||[]).map(v=>({...v,hostile:!!(p.targets||p.enemies)})));
  const start=s.startState||{z:780,x:0};
  ctx.beginPath();ctx.moveTo(x(start.z),y(start.x));
  for(const p of markers)ctx.lineTo(x(p.z),y(p.x));
  const home=s.phases.at(-1).requiredSite==='carrier';
  if(s.id!=='endless')ctx.lineTo(x(home?780:-9800),87);
  ctx.strokeStyle='#85e9dc';ctx.lineWidth=3;ctx.setLineDash([8,6]);ctx.stroke();ctx.setLineDash([]);
  for(const p of markers){
    ctx.fillStyle=p.hostile?'#ff6058':'#76ffe2';
    ctx.beginPath();ctx.arc(x(p.z),y(p.x),8,0,7);ctx.fill();
    if(p.hostile){ctx.strokeStyle='#ff615858';ctx.beginPath();ctx.arc(x(p.z),y(p.x),24,0,7);ctx.stroke()}
  }
  if (markers.length) {
    const first=markers[0], dir=first.z<start.z?1:-1;
    const ax=x(start.z)+dir*18, ay=y(start.x);
    ctx.fillStyle='#ffca60';ctx.beginPath();ctx.moveTo(ax+dir*7,ay);ctx.lineTo(ax-dir*6,ay-7);ctx.lineTo(ax-dir*6,ay+7);ctx.fill();
  }
  ctx.fillStyle='#ffca60';ctx.fillRect(x(start.z)-7,y(start.x)-7,14,14);
  ctx.font='bold 22px monospace';ctx.fillText('■ START',16,26);ctx.fillStyle='#ff766c';ctx.fillText('● HOSTILE',155,26);
  ctx.fillStyle='#bdedff';ctx.fillText('NORTH →',575,26);ctx.fillText('CV-14',16,165);ctx.fillText('BOREAL',586,165);if(home){ctx.fillStyle='#70ffd2';ctx.fillText('◀ TRAP',120,165)}
  const base=AIRCRAFT_SPECS[a.id];
  const factory=[base.abMaxKts,Math.round(base.maxRollRate*180/Math.PI),base.ammoMissile,base.tank,Math.round(base.acceleration*100),Math.round(100/base.armour)];
  document.getElementById('bars').innerHTML=[['SPEED',a.abMaxKts,710],['ROLL',Math.round(a.maxRollRate*180/Math.PI),192],['MISSILES',a.ammoMissile,8],['TANK',a.tank,145],['THRUST',Math.round(a.acceleration*100),140],['ARMOUR',Math.round(100/a.armour),138]].map(([k,v,m],i)=>'<label>'+k+'<span style="--factory:'+factory[i]*100/m+'%"><meter min="0" max="'+m+'" value="'+v+'"></meter></span>'+v+'</label>').join('');
}
