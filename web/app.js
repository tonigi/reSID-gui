import {VoiceDisplay} from './display.js';
const $ = id => document.getElementById(id);
const letters = 'AWSEDFTGYHUJK';
const hex = n => n.toString(16).toUpperCase().padStart(2, '0');
const add = (parent, tag, html='', cls='') => {
  const el = document.createElement(tag);
  el.innerHTML = html;
  el.className = cls;
  parent.append(el);
  return el;
};

function slider(panel, name, max, initial, min=0) {
  const row = add(panel, 'label', name, 'row');
  const input = add(row, 'input');
  Object.assign(input, {type:'range', min, max, value:initial});
  const display = add(row, 'output', initial);
  input.oninput = () => display.value = input.value;
  return () => input.valueAsNumber;
}

const voices = [1,2,3].map(i => {
  const panel = add($('voices'), 'article');
  const top = add(panel, 'div', '<label><input type="checkbox" checked> Voice 0'+i+'</label>');
  const enabled = top.querySelector('input');
  const wave = add(top, 'select');
  wave.ariaLabel = 'Voice '+i+' waveform';
  for (const w of ['Triangle','Saw','Pulse','Noise']) add(wave,'option',w);
  wave.selectedIndex = 1;
  const pitch = slider(panel,'Semitones',24,0,-24);
  const width = slider(panel,'Pulse width',4095,2048);
  const adsr = ['Attack','Decay','Sustain','Release'].map((n,j)=>slider(panel,n,15,[2,6,10,5][j]));
  const routing = add(panel,"div","","routing");
  const route = add(routing,'label','<input type="checkbox"> Send to filter').firstChild;
  const octave = add(routing,'select');
  octave.ariaLabel = 'Voice '+i+' octave';
  for (let n=1;n<=6;n++) add(octave,'option','Octave '+n);
  octave.selectedIndex = 3;
  const display = new VoiceDisplay(panel,i);
  const piano = add(panel,'section','','keys');
  piano.ariaLabel = 'Voice '+i+' piano';
  return {enabled, wave, pitch, width, adsr, route, octave, display, piano, buttons:[], note:60, key:null, strikes:0};
});
const cutoff = slider($('mix'),'Cutoff',2047,1200);
const resonance = slider($('mix'),'Resonance',15,3);
const volume = slider($('mix'),'Volume',15,10);

const overrides = new Map(), fields = [], reads = [];
for (let i=0; i<4; i++) {
  const group = add($('bytes'),'article');
  const names = i<3 ? ['Freq lo','Freq hi','Pulse lo','Pulse hi','Control','Atk/Dec','Sus/Rel']
    : ['Cut lo','Cut hi','Res/route','Mode/vol','POTX','POTY','OSC3','ENV3'];
  names.forEach((name,j)=>{
    const addr = i*7+j;
    const label = add(group,'label');
    if (addr<25) {
      const check = add(label,'input');
      check.type = 'checkbox';
      label.append('$'+hex(0xd400+addr)+' '+name);
      const field = add(label,'input');
      Object.assign(field,{type:'text', maxLength:2, disabled:true});
      field.ariaLabel = name+' '+hex(0xd400+addr);
      fields.push(field);
      check.onchange = () => {
        field.disabled = !check.checked;
        if (check.checked) overrides.set(addr, parseInt(field.value,16));
        else overrides.delete(addr);
        update();
      };
      field.onchange = () => {
        if (/^[0-9a-f]{1,2}$/i.test(field.value)) overrides.set(addr,parseInt(field.value,16));
        field.value = hex(overrides.get(addr));
        update();
      };
      field.onkeydown = e => { if (e.key==='Enter') field.blur(); };
    } else {
      label.append('$'+hex(0xd400+addr)+' '+name);
      reads.push(add(label,'output','–'));
    }
  });
}
$('toggle').onclick = () => $('editor').hidden = !$('editor').hidden;
function clearOverrides() {
  overrides.clear();
  for (const field of fields) {
    field.disabled = true;
    field.parentElement.firstChild.checked = false;
  }
  update();
}
$('clear').onclick = clearOverrides;

let node, context, starting;
function update() {
  const regs = [];
  let routes = 0;
  voices.forEach((v,i)=>{
    const hz = 440 * 2 ** ((v.note + v.pitch() - 69)/12);
    const freq = Math.min(65535,Math.round(hz * 2**24 / 985248));
    const [a,d,s,r] = v.adsr.map(get=>get());
    regs.push(freq&255,freq>>8,v.width()&255,v.width()>>8,
      (16<<v.wave.selectedIndex) | Number(v.key!==null && v.enabled.checked),a*16+d,s*16+r);
    if (v.route.checked) routes |= 1<<i;
  });
  regs.push(cutoff()&7, cutoff()>>3, resonance()*16+routes, (16<<$('filter').selectedIndex)+volume());
  fields.forEach((field,i)=>{
    if (overrides.has(i)) regs[i] = overrides.get(i);
    else field.value = hex(regs[i]);
  });
  $('toggle').textContent = 'Registers'+(overrides.size?' ('+overrides.size+')':'');
  node?.port.postMessage({regs, model:$('model').selectedIndex, keys:voices.map(v=>v.strikes)});
}
document.oninput = e => { if (e.target.type!=='text') update(); };
const canvas = document.querySelector('canvas'), pen = canvas.getContext('2d');
function plot(samples) {
  pen.clearRect(0,0,540,100);
  pen.strokeStyle='#8ee3bf';
  pen.lineWidth=2;
  pen.beginPath();
  samples.forEach((s,i)=>pen.lineTo(i*540/(samples.length-1),50-s*250));
  pen.stroke();
}
plot([0,0]);

async function start() {
  context ??= new AudioContext({sampleRate:48000, latencyHint:'interactive'});
  await context.resume();
  if (node) {
    $("power").textContent="Audio on";
    $("power").className="on";
    return;
  }
  const [module] = await Promise.all([
    WebAssembly.compileStreaming(fetch('sid.wasm')),
    context.audioWorklet.addModule('processor.js')
  ]);
  node = new AudioWorkletNode(context,'resid',{processorOptions:module,outputChannelCount:[1]});
  node.port.onmessage = ({data})=>{
    if (data.error) return showError(data.error);
    data.values.forEach((v,i)=>reads[i].value=hex(v));
    plot(data.samples);
    voices.forEach((v,i)=>v.display.push(data.block.subarray(i*1024,(i+1)*1024),data.starts[i]));
  };
  node.onprocessorerror = ()=>showError('Audio processor failed. Reload to restart.');
  update();
  node.connect(context.destination);
  $('power').textContent='Audio on';
  $('power').className='on';
}
function showError(message) { $('error').textContent=message; }
function enable() {
  if (!starting) starting = start().catch(e=>showError(e.message)).finally(()=>starting=null);
}
$('power').onclick = ()=>{
  if (context?.state==='running' && node) {
    silence();
    context.suspend();
    $('power').textContent='Enable audio';
    $('power').className='';
  } else {
    enable();
    if (node) {
      $('power').textContent='Audio on';
      $('power').className='on';
    }
  }
};
function silence() {
  voices.forEach(v=>v.key=null);
  document.querySelectorAll('.active').forEach(el=>el.classList.remove('active'));
  update();
}
$('mode').onchange = silence;
$('stop').onclick = ()=>{ silence(); clearOverrides(); };
window.onblur = silence;

function setKey(voice, key, index) {
  voice.key = key;
  if (key !== null) {
    voice.index = index;
    voice.note = 24 + 12 * voice.octave.selectedIndex + index;
  }
  voice.buttons.forEach((button,i)=>button.classList.toggle('active',key !== null && i === index));
}

function release(key) {
  for (const voice of voices) {
    if (voice.key === key) setKey(voice,null);
  }
  update();
}

voices.forEach(voice=>{
  let whites = 0;
  'C C# D D# E F F# G G# A A# B C'.split(' ').forEach((note,i)=>{
    const button = add(voice.piano,'button',note+'<code>'+letters[i]+'</code>');
    voice.buttons.push(button);
    if (note.endsWith('#')) {
      button.className = 'black';
      button.style.left = whites*12.5+'%';
    } else whites++;
    button.onpointerdown = e=>{
      if (e.button !== 0 || !voice.enabled.checked) return;
      button.setPointerCapture(e.pointerId);
      enable();
      voice.strikes++;
      setKey(voice,e.pointerId,i);
      update();
    };
    button.onlostpointercapture = e=>release(e.pointerId);
  });
  voice.enabled.onchange = ()=>{
    setKey(voice,null);
    voice.buttons.forEach(button=>button.disabled=!voice.enabled.checked);
    update();
  };
  voice.octave.onchange = ()=>{
    if (voice.key !== null) setKey(voice,voice.key,voice.index);
    update();
  };
});

document.onkeydown = e=>{
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.type==='text') return;
  const i = letters.indexOf(e.key.toUpperCase());
  if (i<0) return;
  e.preventDefault();
  enable();
  const mode = $('mode').selectedIndex;
  let targets = voices.filter(v=>v.enabled.checked);
  if (mode===0) targets = targets.filter(v=>v.key===null).slice(0,1);
  if (mode>=2) targets = targets.filter(v=>v===voices[mode-2]);
  for (const voice of targets) {
    voice.strikes++;
    setKey(voice,e.code,i);
  }
  update();
};
document.onkeyup = e=>{
  if (voices.some(v=>v.key===e.code)) release(e.code);
};
update();
