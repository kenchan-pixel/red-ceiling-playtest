// Slider input, the saved value and its readout share one unit conversion.
const sliders = [
  ['pitch-sens','pitchSensitivity'], ['roll-sens','rollSensitivity'], ['yaw-sens','yawSensitivity'],
  ['deadzone','deadzone'], ['fov','fov',1,'°'], ['volume','volume',100,'%']
];
const switches = [
  ['invert-y','invertY'], ['mouse-assist','mouseAssist'], ['auto-lock','autoLock'],
  ['rear-mirror','rearMirror'], ['takeoff-guide','takeoffGuide'], ['landing-guide','landingGuide']
];
const selectors = [['flight-mode','flightMode'], ['touch-mode','touchMode']];
const control = name => document.getElementById('set-'+name);

export function fillControls(settings) {
  for(const [name,key] of selectors)control(name).value=settings[key];
  for(const [name,key] of switches)control(name).checked=Boolean(settings[key]);
  for(const [name,key,scale=1,unit=''] of sliders) {
    const value=settings[key]*scale;
    control(name).value=value;
    document.getElementById('val-'+name).textContent=value.toFixed(unit?0:2)+unit;
  }
}

function readControls(){
  const values={};
  for(const [name,key] of selectors)values[key]=control(name).value;
  for(const [name,key] of switches)values[key]=control(name).checked;
  for(const [name,key,scale=1] of sliders)values[key]=Number(control(name).value)/scale;
  return values;
}

export function wireControls(app){
  function apply(reset=false){
    const sim=app.game;
    if(reset)sim.controls.resetSettings();
    else sim.controls.updateSettings(readControls());
    sim.applySettings();
    app.updateChecklistVisibility(sim.state,sim);
  }
  for(const [name] of sliders)control(name).addEventListener('input',()=>apply());
  for(const [name] of [...selectors,...switches])control(name).addEventListener('change',()=>apply());
  document.getElementById('btn-settings-close').onclick=()=>app.closeSettings();
  document.getElementById('btn-settings-reset').onclick=()=>apply(true);
  document.getElementById('btn-settings-apply').onclick=()=>{
    apply();
    app.closeSettings();
  };
}
