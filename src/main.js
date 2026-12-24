// WIRE THREE application shell: wires DOM overlays, sortie cards, modal pause on Settings,
// missionSuccess vs early-RTB debrief gating, checklist & touch visibility.

import { campaignAwards } from './campaigns.js';
import { FlightGameLoop } from './game-loop.js';
import { ORDERS, AIRCRAFT_SPECS, CAMPAIGN_SORTIES } from './missions-data.js';
import { displayRefits, performanceBars, planform } from './aircraft-selection.js';
import { plotOperations } from './operations-chart.js';
import { storeSortie, showSortieLog } from './sortie-log.js';
import { drawFlightReport } from './flight-report.js';
import { changeRefit, fleetLedger, nextAssignment, nextCampaignMission, outfittedJet, prerequisite } from './pilot-career.js';
import { fillControls, wireControls } from './control-settings.js';
import { touchText } from './touch-text.js';

class RedCeilingApp {
  constructor() {
    this.glCanvas = document.getElementById('gl-canvas');
    this.hudCanvas = document.getElementById('hud-canvas');
    this.sessionGrades={};
    this.selectedSortieId = nextAssignment(this.loadBestGrades()).id;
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
      onCommands: (sim) => this.syncFlightCommands(sim),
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
    if (shot && ['1', '2', '3', '4', '5', '6'].includes(shot)) {
      this.game.stageScreenshot(shot);
    } else if (params.get('practice') === 'carrier') {
      this.game.startFinalPractice();
      this.game.togglePause();
    } else if (params.has('try')) {
      this.startTrial(params.get('try'));
    }

    if ((params.get('brief')||params.get('mission')) && !shot && this.game.state === 'MENU') {
      const key=params.get('brief');
      const id=params.has('mission')?CAMPAIGN_SORTIES.find(s=>s.code===params.get('mission').padStart(2,'0'))?.id:
        key==='endless'||key==='free-flight'?key:'sortie-'+key;
      if (ORDERS[id] || id==='endless'||id==='free-flight') {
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
    document.querySelector('.sortie-card.selected')?.scrollIntoView({block:'nearest'});
    this.game.start();
  }

  // ?try=N opens one sortie, unlocked, for testing. Nothing it does is saved.
  startTrial(code) {
    const sortie = CAMPAIGN_SORTIES.find(s => s.campaign && s.code === code.padStart(2, '0'));
    if (!sortie) return;
    this.selectedSortieId = sortie.id;
    this.renderSortieCards();
    this.fitAircraft(ORDERS[sortie.id][0]);
    this.syncAircraftUI(this.game.spec);
    this.game.loadSortie(sortie.id, true);
    this.game.trial = true;
    this.game.togglePause();
  }

  renderSortieCards() {
    const grid = document.getElementById('sortie-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const selected = CAMPAIGN_SORTIES.find(s => s.id === this.selectedSortieId);
    const grades=this.loadBestGrades();
    document.getElementById('brief-name').textContent = selected.code + '  /  ' + selected.title;
    const required=prerequisite(selected,grades);
    document.getElementById('brief-task').textContent = required?'LOCKED   /   Clear '+required.code+' '+required.title:selected.subtitle;
    document.getElementById('menu-btn-launch').textContent=required?'VIEW ROUTE':grades[selected.id]?'REPLAY BRIEF':'MISSION BRIEF';
    document.getElementById('flight-map-link').textContent = '6 CAMPAIGNS  /  30 MISSIONS  /  ∞  ↗';

    const campaign = CAMPAIGN_SORTIES.filter(v=>v.id.startsWith('sortie'));
    document.getElementById('progress').innerHTML=campaign.map(v=>'<i class="'+(grades[v.id]?'done':v===selected?'here':'')+'"></i>').join('');
    const open=nextAssignment(grades);
    for (const s of [...campaign,...CAMPAIGN_SORTIES.filter(v=>!campaign.includes(v))]) {
      const prior=prerequisite(s,grades);
      const card = document.createElement('button');
      card.type = 'button';
      card.className='sortie-card'+(prior?' locked':'')+(s.id===this.selectedSortieId?' selected':'');
      card.disabled=Boolean(prior);
      card.title=prior?'Complete '+prior.code+' '+prior.title+' to unlock':s.subtitle;
      card.setAttribute('aria-pressed', String(s.id === this.selectedSortieId));

      const bestGrade = grades[s.id];
      const gradeClass = bestGrade === 'A' ? 'grade-a' : (bestGrade === 'B' || bestGrade === 'C') ? 'grade-b' : '';
      const gradeHtml = bestGrade ? `<span class="grade-badge ${gradeClass}">${bestGrade}</span>` : '';
      const status=prior?'CLEAR '+prior.code:s.startMode==='AIRBORNE'?'AIRBORNE START':'CARRIER LAUNCH';
      card.innerHTML = `
        <div class="sortie-card-top" data-code="${s.code}"><span>${s.act} // ${s.code}</span><span>${status}</span></div>
        <div class="sortie-card-title">${s.title}</div>
        ${gradeHtml||(prior?'<span class="lock-mark">AFTER '+prior.code+'</span>':s===open?'<span class="up-next">NEXT</span>':'')}
      `;
      if (!prior) {
        card.addEventListener('click', () => {
          this.selectedSortieId = s.id;
          this.renderSortieCards();
          document.querySelector('.sortie-card.selected')?.focus({preventScroll:true});
          document.querySelector('.sortie-card.selected').scrollIntoView({block:'nearest'});
        });
      }
      if(s.index===0){
        const name=document.createElement('strong');
        name.className='sector-name';
        name.textContent='0'+(s.arc+1)+'   /   '+s.campaign.name;
        name.style.color=s.campaign.colour;
        grid.appendChild(name);
      }
      grid.appendChild(card);
    }
    this.revealAssignment();
  }

  hangar() {
    return fleetLedger(this.loadBestGrades(),this.sessionBuilds);
  }

  fitAircraft(id,slot=-1) {
    let fleet=this.hangar();
    if(slot!==-1){
      this.sessionBuilds=changeRefit(fleet,id,slot)??this.sessionBuilds;
      fleet=this.hangar();
    }
    this.game.setAircraft(id,outfittedJet(id,fleet));
    return fleet.builds[id];
  }

  briefing(id = this.game.spec.id, slot = -1) {
    const s = CAMPAIGN_SORTIES.find(v => v.id === this.selectedSortieId);
    const order = ORDERS[s.id];
    this.fitAircraft(id,slot);
    const spec = this.game.spec;
    const grades=this.loadBestGrades();
    const fleet=this.hangar();
    displayRefits(spec,grades,fleet,()=>this.inspect(true),part=>this.briefing(id,part));
    const prior=prerequisite(s,grades);
    const launch=document.getElementById('ops-go');
    launch.disabled=Boolean(prior);
    launch.textContent=prior?'CLEAR '+prior.code+' FIRST':'FLY SORTIE';
    const lock=document.getElementById('ops-locked');
    lock.hidden=!prior;
    if(prior){
      const next=nextAssignment(grades);
      lock.textContent='LOCKED   /   Clear '+prior.code+'   ·   Fly '+next.code+' instead  ↗';
      lock.onclick=()=>{this.selectedSortieId=next.id;this.renderSortieCards();this.briefing(id)};
    }

    const el = key => document.getElementById('ops-'+key);
    const cap=s.phases[0].radarCeilingFt??s.radarCeilingFt;
    el('meta').innerHTML = '<b>'+(s.campaign?.region.toUpperCase()??s.weather.replaceAll('_',' '))+'</b><b>'+(cap?cap+' FT':s.startMode.replace('_',' '))+'</b><b>FUEL '+(s.fuelStart ?? 100)+'%</b>';
    el('title').textContent = s.title;
    el('title').classList.toggle('long-title',s.title.length>15);
    if(s.reconOnly)el('meta').firstElementChild.textContent='UNARMED · PHOTO';
    if(s.navOut)el('meta').firstElementChild.textContent='RADAR OUT';
    if(s.gusts)el('meta').firstElementChild.textContent='WIND GUSTS';
    plotOperations(s,grades,next=>{
      this.selectedSortieId=next;
      this.renderSortieCards();
      this.briefing(this.game.spec.id);
      document.querySelector('#ops-sorties [aria-pressed="true"]')?.focus({preventScroll:true});
    });
    showSortieLog(s,grades);
    performanceBars(spec);
    el('bonus').textContent = order ? 'S  ·  92 PTS + BONUS  /  +10  '+order[2] : s.id==='endless' ? 'Every wave · Full rearm and +22% fuel' : 'Practice freely. No campaign points.';
    if (s.id==='sortie-09') el('bonus').textContent += ' · One leaker sinks CV-14';
    if (s.damaged) el('meta').lastElementChild.textContent+=' / 61% HULL';
    el('fit').textContent = order ? 'Recommended  /  '+AIRCRAFT_SPECS[order[0]].code+' · '+order[1] : 'Choose an aircraft';
    el('fleet').replaceChildren(...Object.values(AIRCRAFT_SPECS).map(a=>{
      const b = document.createElement('button');
      b.setAttribute('aria-pressed',a.id===id);
      a=outfittedJet(a.id,fleet);
      b.innerHTML = planform(a.id)+'<div><b>'+a.code+'</b> <em>'+a.name+'</em><br>'+a.ammoMissile+' IR · '+a.abMaxKts+' KT<span><br>'+a.ammoGun+' GUN · '+a.ammoFlare+' FLR</span></div>';
      b.onclick = ()=>this.briefing(a.id);
      b.onpointerenter=b.onfocus=()=>performanceBars(spec,a);
      b.onpointerleave=b.onblur=()=>performanceBars(spec);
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
    for(const id of ['pause-keys','keys-help']){
      document.getElementById(id).append(document.getElementById('pilot-keys').content.cloneNode(true));
    }
    const flight=document.getElementById('orders-in-flight');
    const toggle=document.getElementById('wing-open');
    const actions=document.getElementById('wing-actions');
    flight.addEventListener('mousedown',event=>event.stopPropagation());
    flight.addEventListener('pointerdown',event=>event.stopPropagation());
    toggle.onclick=()=>{
      actions.hidden=!actions.hidden;
      toggle.setAttribute('aria-expanded',String(!actions.hidden));
      toggle.blur();
    };
    for(const b of actions.querySelectorAll('button')){
      b.onclick=()=>{
        this.game.controls.queueAction('wing'+b.dataset.wing);
        actions.hidden=true;toggle.setAttribute('aria-expanded','false');b.blur();
      };
    }
    document.getElementById('feed-cut').onclick=event=>{
      this.game.controls.queueAction('isolate');event.currentTarget.blur();
    };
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
      const sortie=CAMPAIGN_SORTIES.find(v=>v.id===this.selectedSortieId);
      if(!sortie || prerequisite(sortie,this.loadBestGrades()))return;
      document.getElementById('orders').close();
      this.game.audio.unlock();
      this.game.loadSortie(this.selectedSortieId,true);
    };
    document.getElementById('practice-final').onclick = () => {
      this.game.audio.unlock();
      this.game.startFinalPractice();
    };
    document.getElementById('flight-map-link').onclick=()=>this.briefing();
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

    document.getElementById('btn-resume')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.togglePause();
    });
    const retry=()=>{
      this.closeSettings();
      if (this.game.practiceFinal) return this.game.startFinalPractice();
      if (this.game.trial) return this.game.loadSortie(this.game.currentSortie.id,true);
      if (prerequisite(this.game.currentSortie,this.loadBestGrades())) {
        this.selectedSortieId=nextAssignment(this.loadBestGrades()).id;
        this.game.loadSortie(this.selectedSortieId,false);
        this.renderSortieCards();
        return this.briefing();
      }
      this.game.loadSortie(this.game.currentSortie.id,true);
    };
    document.getElementById('btn-restart-paused')?.addEventListener('click',retry);
    document.getElementById('btn-pause-settings')?.addEventListener('click', () => this.openSettings());
    document.getElementById('btn-pause-menu')?.addEventListener('click', () => {
      this.closeSettings();
      this.game.loadSortie(this.game.currentSortie.id, false);
    });

    document.getElementById('claim-refit').addEventListener('click',()=>{
      const id = this.game.currentSortie.id;
      this.selectedSortieId = nextCampaignMission(id) ?? id;
      this.game.loadSortie(this.selectedSortieId,false);
      this.renderSortieCards();
      this.briefing();
      this.inspect(true);
    });
    document.getElementById('btn-debrief-retry')?.addEventListener('click',retry);
    document.getElementById('btn-debrief-menu')?.addEventListener('click', () => {
      if(this.game.lastOutcome?.missionSuccess&&!this.game.practiceFinal&&!this.game.isStagedShot&&this.game.currentSortie.campaign){
        this.selectedSortieId=nextAssignment(this.loadBestGrades()).id;
      }
      this.game.loadSortie(this.selectedSortieId, false);
      this.renderSortieCards();
      document.querySelector('.sortie-card.selected')?.scrollIntoView({block:'nearest'});
    });
    document.getElementById('btn-debrief-next')?.addEventListener('click', () => {
      if(!this.game.lastOutcome?.missionSuccess||this.game.practiceFinal||this.game.isStagedShot||this.game.trial)return;
      const next = nextCampaignMission(this.game.currentSortie.id);
      if(!next||prerequisite(CAMPAIGN_SORTIES.find(v=>v.id===next),this.loadBestGrades()))return;
      this.selectedSortieId = next;
      this.game.loadSortie(next, false);
      this.renderSortieCards();
      this.briefing();
    });

    wireControls(this);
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

  syncSettingsUI(s) {
    fillControls(s);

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
    this.revealAssignment();
  }

  revealAssignment(){
    const grid=document.getElementById('sortie-grid');
    if(!grid?.clientHeight)return;
    const card=grid.querySelector('.selected');
    if(!card)return;
    const delta=card.getBoundingClientRect().top-grid.getBoundingClientRect().top;
    if(delta<0 || delta+card.offsetHeight>grid.clientHeight*.94)
      grid.scrollTop+=delta-grid.clientHeight*.32;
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

  syncFlightCommands(sim) {
    const w=sim.mission.wingman, s=sim.systems;
    const show=sim.state==='FLYING' && !sim.stagedFrozen;
    const available=show&&w?.active;
    const onApproach=sim.mission.getCurrentPhase()?.type==='RUNWAY_RECOVERY';
    const emergency=show&&(s.canIsolate||(s.engineIsolated&&!onApproach));
    const delay=Math.ceil(w?.cooldown||0), timer=Math.ceil(w?.remaining||0);
    const onFinal=(available||emergency)&&onApproach;
    const danger=show && (Object.values(sim.warnings).some(Boolean)||s.overG||s.subsystems.engine<40||s.bingoFuel||s.fuelLeakRate>.05);
    const key=[show,available,emergency,s.engineIsolated,w?.order,delay,timer,w?.stores,w?.coverPacks,onFinal,danger].join('|');
    if(key===this.commandKey)return;
    this.commandKey=key;
    document.body.classList.toggle('flight-warning',danger);
    document.getElementById('orders-in-flight').classList.toggle('on-final',onFinal);
    document.getElementById('orders-in-flight').hidden=!available&&!emergency;
    document.getElementById('wing-flight').hidden=!available;
    const actions=document.getElementById('wing-actions');
    const toggle=document.getElementById('wing-open');
    if(!available){
      actions.hidden=true;toggle.setAttribute('aria-expanded','false');
    }else{
      const order=timer?w.order+' '+timer+'s':delay?'RESET '+delay+'s':'ORDERS';
      toggle.innerHTML='<b>⌁ KITE-2</b> '+order+' <span>▾</span><small>'+w.stores+' STORES &nbsp; '+w.coverPacks+' DECOYS</small>';
      for(const b of actions.querySelectorAll('button')){
        const i=Number(b.dataset.wing);
        b.disabled=i!==4&&(delay>0||!(i===1?w.coverPacks:w.stores));
      }
    }
    const cut=document.getElementById('feed-cut');
    cut.hidden=!emergency;
    if(emergency){
      cut.disabled=s.engineIsolated;
      cut.innerHTML=s.engineIsolated
        ? 'R ENGINE OFF <small>LEAK SEALED · NO AB</small>'
        : (sim.controls.shouldShowTouchUI()?'':'H &nbsp; ')+'CUT R ENGINE <small>STOP LEAK · LOSE AB</small>';
    }
  }

  syncTouchButtons(sim) {
    const p = sim.physics;
    const missile=document.getElementById('tbtn-msl'),label=missile.querySelector('span');
    const action=sim.mission.getCurrentPhase()?.type==='RESCUE_DROP'?'DROP':'MSL';
    if(label.textContent!==action)label.textContent=action;
    missile.classList.toggle('locked', Boolean(sim.mission.seekerLocked) && sim.systems.ammoMissile>0);
    document.getElementById('tbtn-flare').classList.toggle('alert', Boolean(sim.mission.missileInbound) && sim.systems.ammoFlare>0);
    this.syncAmmoRim('fire', sim.systems.ammoGun, sim.systems.spec.ammoGun);
    this.syncAmmoRim('msl', sim.systems.ammoMissile, sim.systems.spec.ammoMissile, true);
    this.syncAmmoRim('flare', sim.systems.ammoFlare, sim.systems.spec.ammoFlare);
    document.getElementById('tbtn-gear')?.classList.toggle('active', p.gearDown);
    document.getElementById('tbtn-flap')?.classList.toggle('active', p.flapsDown);
    document.getElementById('tbtn-brk')?.classList.toggle('active', Boolean(p.airbrake || sim.controls.touch.brkHold));
    const burner=document.getElementById('tbtn-ab');
    if(burner){
      burner.disabled=!sim.systems.getPerformanceFactors().abAllowed;
      burner.classList.toggle('active',!burner.disabled && Boolean(p.afterburner || sim.controls.afterburner));
    }
    this.syncTacticalCluster(sim);
  }

  // The rim of a weapon button empties with its ammunition.
  syncAmmoRim(name, left, full, pips=false) {
    const key=left+'/'+full, button=document.getElementById('tbtn-'+name);
    if(button.dataset.ammo===key)return;
    button.dataset.ammo=key;
    button.style.setProperty('--ammo', String(full>0 ? Math.min(1, left/full) : 0));
    if(pips){
      button.style.setProperty('--n', String(Math.max(1, full)));
      button.style.setProperty('--gap', full>1 ? '12deg' : '0deg');
    }
    button.classList.toggle('tbtn-empty', left<=0);
  }

  // Show only what the flight phase needs. Hidden buttons keep their space so
  // the others never move, and let go of anything they were holding.
  syncTacticalCluster(sim) {
    const p = sim.physics, flying = sim.state === 'FLYING';
    const yaw = flying && (p.gearDown || Boolean(sim.currentSortie.gusts) || Boolean(sim.systems.engineIsolated));
    const show = {
      'yaw-l': yaw, 'yaw-r': yaw,
      lock: flying && !sim.controls.settings.autoLock,
      gear: flying, flare: flying, msl: flying, fire: flying,
      flap: flying && (p.gearDown || p.flapsDown),
    };
    const touch = sim.controls.touch;
    const release = {
      fire: () => { touch.fireHold = false; },
      'yaw-l': () => { if (touch.yaw > 0) touch.yaw = 0; },
      'yaw-r': () => { if (touch.yaw < 0) touch.yaw = 0; },
    };
    for (const [name, visible] of Object.entries(show)) {
      const button = document.getElementById('tbtn-' + name);
      if (!button || button.classList.contains('tbtn-off') === !visible) continue;
      button.classList.toggle('tbtn-off', !visible);
      if (!visible) {
        button.classList.remove('active');
        release[name]?.();
      }
    }
  }

  updateChecklistProgress(sim) {
    const p = sim.physics;
    const pwr = sim.controls.getEffectivePower();
    document.getElementById('chk-gear')?.classList.toggle('done', p.gearDown && p.flapsDown);
    const ready = pwr.rawThrottle >= 0.85 || pwr.afterburner;
    document.getElementById('chk-thr')?.classList.toggle('done', ready);
    const launch = document.getElementById('btn-catapult-launch');
    if (launch) {
      const label = ready ? 'CATAPULT LAUNCH' : 'THROTTLE TO 85%';
      if (launch.textContent !== label) launch.textContent = label;
      launch.classList.toggle('dimmed', !ready);
    }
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
      this.updateChecklistProgress(sim);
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
    this.syncFlightCommands(sim);
    document.body.classList.toggle('hangar',state==='MENU');
    const sortieLabel = document.getElementById('hud-sortie-label');
    if (sortieLabel) sortieLabel.textContent = sim.practiceFinal ? 'CV-14 // PRACTICE' : `${sim.currentSortie.code} // ${sim.currentSortie.title}`;
    if (state === 'MENU') document.getElementById('radio-banner').classList.add('hidden');

    document.getElementById('menu-overlay')?.classList.toggle('hidden', state !== 'MENU');
    if(state==='MENU')this.revealAssignment();
    document.getElementById('pause-overlay')?.classList.toggle('hidden', state !== 'PAUSED');
    document.getElementById('debrief-overlay')?.classList.toggle('hidden', state !== 'LANDED' && state !== 'CRASHED');

    if (state === 'PAUSED') {
      document.querySelector('#pause-overlay .modal-card').scrollTop=0;
      const info = sim.practiceFinal
        ? 'CV-14 / 1.2 KM FINAL / Gear and flaps down. Hold 140-160 KT, follow the green gates and aim for two red and two white lights.'
        : sim.currentSortie.title + ' / ' + (sim.mission.getCurrentPhase()?.label ?? 'Return to base')+
        (sim.prevStateBeforePause==='DECK_READY'?
          (sim.controls.shouldShowTouchUI()?'  ·  85% → CATAPULT → pull stick ↓ → GEAR + FLAP':'  ·  Hold Shift → Space → pull S → G + F'):'');
      document.getElementById('pause-sortie-info').textContent = sim.controls.shouldShowTouchUI() ? touchText(info) : info;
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
      if(!data || typeof data!=='object' || Array.isArray(data))return {...this.sessionGrades};
      // Earlier saves are keyed by stable sortie IDs, never by the new map number.
      return {...Object.fromEntries(Object.entries(data).filter(([id,v])=>
        (Object.hasOwn(ORDERS,id)||id==='free-flight')&&typeof v==='string'&&Object.hasOwn(GRADE_RANK,v))),...this.sessionGrades};
    } catch {
      return {...this.sessionGrades};
    }
  }

  saveBestGrade(sortieId, grade) {
    if (!Object.hasOwn(GRADE_RANK,grade)||!Object.hasOwn(ORDERS,sortieId)) return;
    const grades = this.loadBestGrades();
    const curRank = GRADE_RANK[grades[sortieId]] ?? 0;
    if (GRADE_RANK[grade] > curRank) {
      grades[sortieId] = grade;
      try {
        globalThis.localStorage.setItem(GRADES_KEY, JSON.stringify(grades));
        this.sessionGrades={};
      } catch {
        this.sessionGrades=grades;
      }
      this.renderSortieCards();
    }
  }

  saveHonour(sortieId, key) {
    try {
      const data = JSON.parse(globalThis.localStorage.getItem(HONOURS_KEY));
      const book = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
      book[sortieId] = { ...book[sortieId], [key]: true };
      globalThis.localStorage.setItem(HONOURS_KEY, JSON.stringify(book));
    } catch {}
  }

  renderDebrief(report) {
    if (!report) return;
    const isMissionSuccess = Boolean(report.missionSuccess && report.outcome==='LANDED');
    const before = this.hangar().points;
    const next=CAMPAIGN_SORTIES.find(v=>v.id===nextCampaignMission(this.game.currentSortie.id));
    const wasLocked=prerequisite(next,this.loadBestGrades());
    const awardsBefore=campaignAwards(this.loadBestGrades());
    if (isMissionSuccess && report.grade && !this.game.isStagedShot && !this.game.practiceFinal && !this.game.trial) {
      if (report.aceKiller === 'player') this.saveHonour(this.game.currentSortie.id, 'ace');
      this.saveBestGrade(this.game.currentSortie.id, report.grade);
      storeSortie(this.game,report,this.hangar().points-before);
      const elapsed=this.game.mission.trialTime;
      if(elapsed!==null){
        try{
          const best=Number(localStorage.getItem('rc_razor_pb_v1'));
          if(!best||elapsed<best)localStorage.setItem('rc_razor_pb_v1',String(elapsed));
          report.challenge+='  ·  '+(!best||elapsed<best?'NEW BEST':'BEST '+best.toFixed(2)+' s');
        }catch{}
      }
    }
    let waveBest = null;
    if (this.game.currentSortie.id === 'endless') {
      waveBest = this.game.mission.kills;
      try {
        waveBest=Math.max(waveBest,Number(localStorage.getItem('rc_wave_best'))||0);
        if (!this.game.isStagedShot && !this.game.trial) localStorage.setItem('rc_wave_best',waveBest);
      } catch {}
    }
    const patch=campaignAwards(this.loadBestGrades()).find(c=>!awardsBefore.includes(c));
    if(patch){
      report.challenge=patch.crest+' PATCH · +2 FLARES PER FLIGHT  ·  '+(report.challenge||'');
      this.fitAircraft(this.game.spec.id);
    }
    drawFlightReport(this.game, report, this.hangar().points - before, waveBest);

    // Only unlock NEXT SORTIE when the sortie's mission objectives were actually completed!
    const go=document.getElementById('btn-debrief-next');
    go.classList.toggle('hidden',!isMissionSuccess||this.game.practiceFinal||this.game.isStagedShot||this.game.trial||!next);
    if(next)go.textContent=(wasLocked?'UNLOCKED ':'NEXT ')+next.code+'  ›';
  }

  showRadio(callsign, text) {
    const banner = document.getElementById('radio-banner');
    const cs = document.getElementById('radio-callsign');
    const txt = document.getElementById('radio-text');
    if (!banner || !cs || !txt) return;
    if (this.game.state === 'LANDED' || this.game.state === 'CRASHED') return;

    cs.textContent = callsign;
    txt.textContent = this.game.controls.shouldShowTouchUI() ? touchText(text) : text;
    banner.classList.remove('hidden');
    clearTimeout(this.radioTimeout);
    this.radioTimeout = setTimeout(() => banner.classList.add('hidden'), 6500);
  }
}

export { RedCeilingApp, nextCampaignMission };
export const APP_VERSION = 'v3.5-a2';
const GRADES_KEY = 'red_ceiling_grades_v1';
const HONOURS_KEY = 'rc_honours_v1';
const GRADE_RANK = { S: 4, A: 3, B: 2, C: 1 };

new RedCeilingApp();
